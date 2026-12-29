import { expect, it, vi } from 'vitest';
import { StockNodeSDK } from '../../src';

const q = (code: string, changePercent: number) => ({
  market: 'CN',
  code,
  name: code,
  price: 10,
  changePercent,
  source: 'fixture',
  timestamp: Date.parse('2026-12-11T07:00Z'),
  assetType: 'stock',
});
it('reuses an immutable snapshot across pages even when the upstream ranking changes', async () => {
  const sdk = new StockNodeSDK({ routing: { forcedSource: 'fixture' } });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce([q('600519', 4), q('000001', 3)])
    .mockResolvedValue([q('000001', 5), q('600519', 2)]);
  sdk.registerAdapter({
    id: 'f',
    provider: 'fixture',
    priority: 1,
    capability: 'batch.cn',
    supports: () => true,
    providedFields: new Set(),
    fetch,
  });
  const first = await sdk.agent.screenStocks({ market: 'CN', page: 1, limit: 1 });
  const second = await sdk.withQuality(() =>
    sdk.agent.screenStocks({ snapshotId: first.snapshotId, page: 2, limit: 1 })
  );
  expect(second.data.items[0].code).toBe('000001');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(second.meta.asOf?.latest).toBe('2026-12-11T07:00:00.000Z');
  expect(second.meta.cacheHit).toBe(true);
  await sdk.close();
});

it('binds snapshots to the owning SDK, market and TTL and clears them on demand', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const sdk = new StockNodeSDK({ routing: { forcedSource: 'fixture' } });
  const other = new StockNodeSDK();
  const fetch = vi.fn(async () => [
    { ...q('600519', 2), marketCap: 1000, volume: 20 },
    { ...q('000001', 4), marketCap: 2000, volume: 10 },
    { ...q('000001', 4), marketCap: 2 },
    { ...q('600001', 2), price: 0 },
  ]);
  sdk.registerAdapter({
    id: 'f',
    provider: 'fixture',
    priority: 1,
    capability: 'batch.cn',
    supports: () => true,
    providedFields: new Set(),
    fetch,
  });
  try {
    const snapshot = await sdk.market.snapshot({ market: 'CN', ttlMs: 1000 });
    expect(snapshot).toMatchObject({ market: 'CN', observed: 2, skipped: 2 });
    const query = {
      snapshotId: snapshot.id,
      fields: ['volume', 'marketCap'],
      sortBy: 'marketCap',
      limit: 1,
    } as const;
    const result = await sdk.screener.query(query);
    expect(result.items[0]).toEqual({
      market: 'CN',
      code: '000001',
      currency: 'CNY',
      marketCap: 2000,
      volume: 10,
    });
    result.items[0].marketCap = 1;
    expect((await sdk.agent.screenStocks(query)).items[0].marketCap).toBe(2000);
    expect((await sdk.agent.marketOverview(query)).advancing).toBe(2);
    await expect(other.screener.query(query)).rejects.toThrow(/expired/);
    await expect(sdk.screener.query({ ...query, market: 'US' })).rejects.toThrow(/another market/);
    vi.advanceTimersByTime(1000);
    await expect(sdk.screener.query(query)).rejects.toThrow(/expired/);
    expect(fetch).toHaveBeenCalledTimes(1);
    const second = await sdk.market.snapshot();
    sdk.clearCaches();
    await expect(sdk.screener.query({ snapshotId: second.id })).rejects.toThrow(/expired/);
    await expect(sdk.market.snapshot({ ttlMs: 0 })).rejects.toThrow();
  } finally {
    vi.useRealTimers();
    await Promise.all([sdk.close(), other.close()]);
  }
});

it('keeps HK snapshot scope in a second MCP query without defaulting to CN', async () => {
  const { NODE_MCP_TOOLS } = await import('../../src/mcp');
  const tools = new Map(NODE_MCP_TOOLS.map((t) => [t.name, t]));
  const sdk = new StockNodeSDK({ routing: { forcedSource: 'fixture' } });
  sdk.registerAdapter({
    id: 'hk',
    provider: 'fixture',
    priority: 1,
    capability: 'batch.hk',
    supports: () => true,
    providedFields: new Set(),
    fetch: async () => [{ ...q('00700', 1), market: 'HK' }],
  });
  const snapshot = (await tools.get('create_market_snapshot')!.invoke(sdk, { market: 'HK' })) as {
    id: string;
  };
  const result = await tools.get('query_screener')!.invoke(sdk, { snapshotId: snapshot.id });
  expect(result).toMatchObject({ market: 'HK', items: [{ code: '00700' }] });
  await sdk.close();
});
