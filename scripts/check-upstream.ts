// Explicit, local, read-only comparison. The default test suite needs no sibling checkout.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { METHOD_SPECS as methods } from '../src/spec/methods';
import { TOOLS as tools } from '../src/mcp/tools/index';
import { local, observe, contract, stockSdkSource } from '../test/contract/stockSdkCases';

const root = process.argv[2];
assert(root, 'Usage: pnpm test:parity /path/to/trusted/stock-sdk');
const source = stockSdkSource(root);
const core = (file: string) => import(pathToFileURL(resolve(source, file + '.ts')).href);
const { METHOD_SPECS: upstream } = await core('spec/methods');
const { TOOLS: upstreamTools } = await core('mcp/tools/index');

// Compare both directions, without requiring the sibling to declare Node-only features.
const paths = new Map(methods.map((s) => [s.path.join('.'), s]));
const byName = new Map(tools.map((t) => [t.name, t]));
assert.equal(upstream.length, paths.size, 'Review changes to the shared method list');
assert.equal(upstreamTools.length, byName.size, 'Review changes to the shared MCP tools');
for (const spec of upstream) {
  const path = spec.path.join('.');
  const here = paths.get(path);
  assert(here, 'Missing or duplicate SDK method ' + path);
  assert.deepStrictEqual(
    contract(here),
    contract(spec),
    'Method parameters or CLI options differ: ' + path
  );
  paths.delete(path);
}
for (const tool of upstreamTools) {
  const here = byName.get(tool.name);
  assert(here, 'Missing or duplicate MCP tool ' + tool.name);
  assert.equal(here.tier, tool.tier, tool.name);
  assert.deepStrictEqual(
    contract(here.inputSchema),
    contract(tool.inputSchema),
    'MCP input differs: ' + tool.name
  );
  byName.delete(tool.name);
}
const reference = await observe({
  SDK: (await core('sdk')).StockSDK,
  indicators: await core('indicators/index'),
  calcSignals: (await core('signals/index')).calcSignals,
  symbols: await core('symbols/index'),
  RequestClient: (await core('core/request')).RequestClient,
  fetchEastmoneyF10: (await core('providers/eastmoney/f10')).fetchEastmoneyF10,
});
assert.deepStrictEqual(await observe(local), reference);
console.log(
  'Parity passed:',
  upstream.length,
  'methods,',
  upstreamTools.length,
  'tools,',
  Object.keys(reference).length,
  'behavior samples'
);
