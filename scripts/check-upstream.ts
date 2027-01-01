// Explicit, local, read-only comparison. The default test suite needs no sibling checkout.
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { METHOD_SPECS as methods } from '../src/spec/methods';
import { COMMANDS } from '../src/cli/manifest';
import { NODE_MCP_TOOLS } from '../src/mcp';
import { TOOLS as tools } from '../src/mcp/tools/index';
import { local, observe, contract, stockSdkSource } from '../test/contract/stockSdkCases';
import { observeMarkets } from '../test/contract/sharedMarketCases';

const root = process.argv[2];
assert(root, 'Usage: pnpm test:parity /path/to/trusted/stock-sdk');
const source = stockSdkSource(root);
const core = (file: string) => import(pathToFileURL(resolve(source, file + '.ts')).href);
const { METHOD_SPECS: upstream } = await core('spec/methods');
const { COMMANDS: upstreamCommands } = await core('cli/manifest');
const { TOOLS: upstreamTools } = await core('mcp/tools/index');

const report: string[] = [];
const differences: string[] = [];
function compare<T>(label: string, node: readonly T[], browser: readonly T[], key: (row: T) => string,
  value: (row: T) => unknown = contract) {
  const index = (rows: readonly T[], repo: string) => {
    const map = new Map<string, unknown>();
    for (const row of rows) {
      const name = key(row);
      if (map.has(name)) differences.push(label + ' duplicate in ' + repo + ' · ' + name);
      map.set(name, value(row));
    }
    return map;
  };
  const here = index(node, 'stock-node-sdk');
  const there = index(browser, 'stock-sdk');
  report.push(label + ' · ' + there.size);
  for (const [name, entry] of there) {
    if (!here.has(name)) differences.push(label + ' added in stock-sdk · ' + name);
    else if (!isDeepStrictEqual(here.get(name), entry)) {
      differences.push(label + ' changed · ' + name);
    }
  }
  for (const name of here.keys()) {
    if (!there.has(name)) differences.push(label + ' missing from stock-sdk · ' + name);
  }
}

compare('SDK', methods, upstream, s => s.path.join('.'));
compare('CLI', COMMANDS, upstreamCommands,
  c => c.alias?.length ? 'alias ' + c.alias.join('/') : c.path.join(' '));
// Use actual Node server schemas, excluding tools that only exist in the Node SDK.
const shared = new Set(tools.map(t => t.name));
const registered = NODE_MCP_TOOLS.filter(t => shared.has(t.name));
compare('MCP', registered, upstreamTools, t => t.name,
  t => contract({ tier: t.tier, inputSchema: t.inputSchema }));
for (const name of shared) {
  if (!registered.some(t => t.name === name)) differences.push('MCP unregistered · ' + name);
}

const sibling = {
  SDK: (await core('sdk')).StockSDK,
  indicators: await core('indicators/index'),
  calcSignals: (await core('signals/index')).calcSignals,
  symbols: await core('symbols/index'),
  RequestClient: (await core('core/request')).RequestClient,
  fetchEastmoneyF10: (await core('providers/eastmoney/f10')).fetchEastmoneyF10,
};
const samples = {
  'Research and indicators': observe,
  'Quotes, bars and calendars': (api: typeof local) => observeMarkets(api.SDK),
};
for (const [label, sample] of Object.entries(samples)) {
  try {
    compare(label, Object.entries(await sample(local)), Object.entries(await sample(sibling)),
      ([key]) => key, ([, result]) => result);
  } catch (error) {
    differences.push(label + ' failed · ' + (error instanceof Error ? error.message : String(error)));
  }
}

const summary = ['## stock-sdk parity', report.join(' / '),
  ...(differences.length ? differences.map(line => '- ' + line) : ['All shared contracts match.'])].join('\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
if (differences.length) process.exitCode = 1;
