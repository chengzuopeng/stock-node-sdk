import { expect, it } from 'vitest';
import { StockNodeSDK, MemoryCacheStore, SdkError } from '../../src';
import { dispatchMessage, NODE_MCP_TOOLS } from '../../src/mcp';
import { toQualityToolResult, toolErrorResult, type ToolResult } from '../../src/mcp/result';

const adapter = { id: 'test', provider: 'test', priority: 1,
  capability: 'quotes.cn', supports: () => true, providedFields: new Set(['price']) };
const row = (code: string) => ({ code, price: 10, source: 'test', timestamp: 1000, market: 'CN' });
const codes = ['600519','000001'];

async function call(sdk: StockNodeSDK, name: string, quality = false) {
  const tools = NODE_MCP_TOOLS;
  const r = await dispatchMessage({ jsonrpc:'2.0', id:1, method:'tools/call',
    params: { name, arguments: { codes } } }, {
    quality, sdk, tools, toolMap: new Map(tools.map(t => [t.name, t])), prompts: [], promptMap: new Map(),
  });
  return r!.result as ToolResult;
}

it('makes one missing quote visible to the model and preserves first legacy block', async () => {
  const sdk = new StockNodeSDK({ routing: { forcedSource: 'test' } });
  sdk.registerAdapter({ ...adapter, fetch: async () => [row('600519')] });
  const r = await call(sdk, 'get_a_share_quotes');
  expect(JSON.parse(r.content[0].text)).toEqual([row('600519')]);
  expect(JSON.parse(r.content[1].text).meta).toMatchObject({
    requested: 2, returned: 1, partial: true, missingSymbols: ['000001'], truncated: false,
    sources: ['test'], cacheHit: false, asOf: { latest: new Date(1000).toISOString() },
  });
  const opt = await call(sdk, 'get_a_share_quotes', true);
  expect(JSON.parse(opt.content[0].text).meta.partial).toBe(true);
  const unified = await call(sdk, 'get_quotes');
  expect(JSON.parse(unified.content[0].text).meta.missingSymbols).toEqual(['CN:000001']);
  await sdk.close();
});

it('distinguishes successful fallback, missing data and output limits in concurrent calls', async () => {
  const sdk = new StockNodeSDK();
  sdk.registerAdapter({ ...adapter, fetch: async () => [row('600519')] });
  sdk.registerAdapter({ ...adapter, id: 'supplement', provider: 'supplement',
    fetch: async () => [row('000001')] });
  const [a, b] = await Promise.all([
    sdk.withQuality(() => sdk.quotes.cn(codes, { source: ['test', 'supplement'] })),
    sdk.withQuality(() => sdk.quotes.cn(codes, { source: 'test' })),
  ]);
  expect(a.meta).toMatchObject({ partial: false, degraded: true, sources: ['test','supplement'] });
  expect(b.meta.partial).toBe(true);
  expect(b.meta.routes).toHaveLength(1);
  const long = await sdk.withQuality(async () => Array.from({length: 230}, (_,i) => i));
  const limited = toQualityToolResult(long, true);
  expect(JSON.parse(limited.content[0].text).meta).toMatchObject({
    returned:200, partial:false, truncated:true, cacheHit:null, asOf:null,
  });
  await sdk.close();
});

it('reports actual cached routes without inventing a quote timestamp', async () => {
  const sdk = new StockNodeSDK({ cache: { store: new MemoryCacheStore() } });
  sdk.registerAdapter({ ...adapter, capability: 'financial.indicators', id: 'test-fin',
    priority: -1, fetch: async () => [{source:'test', code:'600519'}] });
  const fn = () => sdk.financial.indicators('600519', {}, {source:'test'});
  expect((await sdk.withQuality(fn)).meta.cacheHit).toBe(false);
  expect((await sdk.withQuality(fn)).meta).toMatchObject({cacheHit:true, asOf:null});
  await sdk.close();
});

it('keeps failures as errors and removes sensitive request details from MCP output', async () => {
  const error = new SdkError({code:'HTTP_ERROR',status:403,message:'HTTP https://host/?token=private',
    url:'https://host/?token=private', details:{secret:'private'}});
  expect(JSON.stringify(toolErrorResult(error))).not.toContain('private');
  const sdk = new StockNodeSDK({routing:{forcedSource:'test'}});
  sdk.registerAdapter({...adapter,fetch:async () => { throw error; }});
  const result = await call(sdk, 'get_quotes');
  expect(result.isError).toBe(true);
  expect(result._meta?.code).toBe('HTTP_ERROR');
  expect(JSON.stringify(result)).not.toContain('private');
  await sdk.close();
});

it('retains per-stock coverage when a structured MCP board result is sampled', async () => {
  const sdk = new StockNodeSDK({ routing: { forcedSource: 'test' } });
  const rows = Array.from({ length: 201 }, () => ({ code: codes[0] }));
  rows.push({ code: codes[1] });
  sdk.registerAdapter({ ...adapter, capability: 'board.byStock', fetch: async () => rows });
  try {
    const result = await call(sdk, 'get_stock_boards', true);
    const body = JSON.parse(result.content[0].text);
    expect(body.meta).toMatchObject({ truncated: true, returned: 200, sources: ['test'] });
    expect(body.data).toHaveLength(body.meta.returned);
    expect(body.data.slice(0, 2)).toEqual([{ code: codes[0] }, { code: codes[1] }]);
    expect(body.coverage).toEqual({
      '600519': { total: 201, returned: 199 }, '000001': { total: 1, returned: 1 },
    });
    expect(body.omittedStocks).toBe(0);
  } finally {
    await sdk.close();
  }
});
