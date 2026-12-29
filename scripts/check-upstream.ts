// Explicit, local, read-only comparison. The default test suite needs no sibling checkout.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ALL_NODE_METHOD_SPECS as methods } from '../src/spec/nodeMethods';
import { NODE_MCP_TOOLS as tools } from '../src/mcp';
import baseline from '../test/contract/beta3.json';
import { local, observe, contract, researchPaths } from '../test/contract/stockSdkCases';

const root = process.argv[2];
assert(root, 'Usage: pnpm test:parity /path/to/trusted/stock-sdk');
const load = (file: string) => import(pathToFileURL(resolve(root, 'packages', file)).href);
const core = (file: string) => load('core/src/' + file + '.ts');
const { ALL_NODE_METHOD_SPECS: upstream } = await core('spec/nodeMethods');
const upstreamTools = (await core('mcp/tools/index')).buildToolsFromSpecs(upstream);
// Detect removals as well as newly added or changed upstream calls. The standalone
// SDK can grow additional capabilities without affecting the shared surface.
const expectedPaths = new Set([...Object.keys(baseline.methods), ...researchPaths]);
assert.deepStrictEqual(
  new Set(upstream.map((s: (typeof methods)[number]) => s.path.join('.'))),
  expectedPaths,
  'Review changes to the shared method list'
);
assert.equal(upstreamTools.length, expectedPaths.size - 1, 'Only batch.raw is excluded from MCP');
const paths = new Map(methods.map((s) => [s.path.join('.'), s]));
const byName = new Map(tools.map((t) => [t.name, t]));
for (const spec of upstream) {
  const path = spec.path.join('.');
  const here = paths.get(path);
  assert(here, 'Missing SDK method ' + path);
  assert.deepStrictEqual(
    contract(here),
    contract(spec),
    'Method parameters or CLI options differ: ' + path
  );
}
for (const tool of upstreamTools) {
  const here = byName.get(tool.name);
  assert(here, 'Missing MCP tool ' + tool.name);
  assert.equal(here.tier, tool.tier, tool.name);
  assert.deepStrictEqual(
    contract(here.inputSchema),
    contract(tool.inputSchema),
    'MCP input differs: ' + tool.name
  );
}
const reference = await observe({
  SDK: (await core('sdk')).StockSDK,
  indicators: await core('indicators/index'),
  calcSignals: (await core('signals/index')).calcSignals,
  symbols: await core('symbols/index'),
  CookieJar: (await load('stock-node-sdk/src/transport/cookieJar.ts')).CookieJar,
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
