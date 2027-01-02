import { expect, it, vi } from 'vitest';
import { StockNodeSDK } from '../../src';
import { NODE_MCP_TOOLS, TOOL_PROFILES, profileTools, dispatchMessage } from '../../src/mcp';
import { resolveToolFilter } from '../../src/mcp/profiles';
import { listTools } from '../../src/mcp/tools';
import { listPrompts } from '../../src/mcp/prompts';

const q = (code: string, price: number, changePercent: number) => ({
  code,
  name: code,
  price,
  changePercent,
  source: 'fixture',
  market: 'CN',
  timestamp: 100,
  assetType: 'stock',
});
const rows = [q('000001', 10, 2.5), q('600519', 20, 5), q('600001', 30, -3), q('600519', 20, 5)];
function fixture() {
  const sdk = new StockNodeSDK({ routing: { forcedSource: 'fixture' } });
  const data = {
    'batch.cn': rows,
    'quotes.cn': rows.slice(0, 2),
    'quotes.us': [{ ...q('AAPL', 15, 1), market: 'US' }],
    'kline.cn.history': Array.from({ length: 22 }, (_, i) => ({ close: i, date: String(i + 1) })),
    'financial.indicators': [
      { code: '600519', reportingCurrency: 'EUR', tradingCurrency: 'USD', netProfit: 99 },
    ],
    'news.announcements': [
      { id: '1', title: 'earlier', publishedAt: '2025-01-02' },
      { id: '2', title: 'latest', publishedAt: '2025-01-03' },
      { id: '2', title: 'latest', publishedAt: '2025-01-03' },
    ],
  };
  for (const [capability, value] of Object.entries(data)) {
    sdk.registerAdapter({
      id: capability,
      capability,
      provider: 'fixture',
      priority: 1,
      supports: () => true,
      providedFields: new Set(),
      fetch: async () => value,
    });
  }
  return sdk;
}

it('exposes consistent named profiles, allows explicit names and hides incomplete prompts', async () => {
  expect(NODE_MCP_TOOLS.filter((t) => t.tier === 'core')).toHaveLength(37);
  expect(new Set(NODE_MCP_TOOLS.map((t) => t.name)).size).toBe(153);
  expect(resolveToolFilter(['search'])).toEqual(['search']);
  expect(profileTools('macro')).toContain('get_fx_reference_rates');
  expect(profileTools('macro')).toContain('get_annual_indicators');
  expect(profileTools('screening')).toContain('screen_stocks');
  const sdk = fixture();
  const prompts = listPrompts('full');
  for (const profile of TOOL_PROFILES) {
    const filter = resolveToolFilter(profile);
    const tools = listTools(filter, NODE_MCP_TOOLS);
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.length).toBeLessThan(50);
    const toolMap = new Map(tools.map((t) => [t.name, t]));
    const res = await dispatchMessage(
      { id: 1, jsonrpc: '2.0', method: 'prompts/list' },
      { sdk, tools, toolMap, prompts, promptMap: new Map(prompts.map((p) => [p.name, p])) }
    );
    const visible = (res!.result as { prompts: { name: string }[] }).prompts;
    expect(visible.map((p) => p.name)).toEqual(
      prompts.filter((p) => p.usesTools.every((n) => toolMap.has(n))).map((p) => p.name)
    );
  }
  await sdk.close();
});

it('screens in process, deduplicates, paginates and bounds the model response', async () => {
  const sdk = fixture();
  const tools = NODE_MCP_TOOLS;
  const r = await dispatchMessage(
    {
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'screen_stocks',
        arguments: { minChange: 2.1, fields: 'price', page: 2, limit: 1 },
      },
    },
    { sdk, tools, toolMap: new Map(tools.map((t) => [t.name, t])), prompts: [], promptMap: new Map() }
  );
  const body = JSON.parse((r!.result as { content: { text: string }[] }).content[0].text);
  expect(body.meta).toMatchObject({ truncated: true, returned: 1, partial: false });
  expect(body.data.coverage).toMatchObject({
    scope: 'observed',
    observed: 3,
    matched: 2,
    page: 2,
    hasNext: false,
  });
  expect(body.data.items).toEqual([{ market: 'CN', code: '000001', price: 10, currency: 'CNY' }]);
  expect(await sdk.agent.marketOverview({ limit: 1 })).toMatchObject({
    advancing: 2,
    declining: 1,
    skipped: 1,
    gainers: [{ code: '600519' }],
    losers: [{ code: '600001' }],
  });
  await expect(sdk.agent.screenStocks({ limit: 51 })).rejects.toThrow();
  await expect(sdk.agent.screenStocks({ fields: 'notAField' })).rejects.toThrow();
  await expect(sdk.agent.screenStocks({ minChange: 3, maxChange: 2 })).rejects.toThrow();
  await sdk.close();
});

it('preserves missing securities and units and computes comparable summaries', async () => {
  const sdk = fixture();
  const compare = await sdk.withQuality(() => sdk.agent.compareStocks(['CN:600519', 'CN:000002']));
  expect(compare.meta).toMatchObject({
    partial: true,
    missingSymbols: ['CN:000002'],
    requested: 2,
    returned: 1,
  });
  await expect(sdk.agent.compareStocks(['US:AAPL', 'CN:600519'], { sortBy: 'price' })).rejects.toThrow(
    /currencies/
  );
  expect((await sdk.agent.stockOverview('600519')).history).toMatchObject({
    count: 20,
    meanClose20: 11.5,
  });
  expect((await sdk.agent.financialSummary('600519')).items[0]).toMatchObject({
    reportingCurrency: 'EUR',
    tradingCurrency: 'USD',
  });
  expect((await sdk.agent.recentAnnouncements('600519')).items.map((i) => i.title)).toEqual([
    'latest',
    'earlier',
  ]);
  vi.spyOn(sdk.board.industry, 'list').mockResolvedValue([
    { code: 'BK001', changePercent: 1 },
    { code: 'BK002', changePercent: 3 },
  ] as Awaited<ReturnType<typeof sdk.board.industry.list>>);
  expect((await sdk.agent.sectorPerformance({ limit: 1 })).items[0].code).toBe('BK002');
  await sdk.close();
});
