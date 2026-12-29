import { expect, it, vi } from 'vitest';
import { StockNodeSDK } from '../../src';
import { NODE_MCP_TOOLS } from '../../src/mcp';
import { METHOD_SPECS } from '../../src/spec/methods';
import { contract, fixture, local, observe, researchPaths } from './stockSdkCases';

it('preserves the shared stock-sdk behavior observed at 6b9d5c8 offline', async () => {
  expect(await observe(local)).toMatchSnapshot();
});

it('pins the seven shared SDK paths, CLI parameters, MCP tiers and inputs', () => {
  const specs = researchPaths.map((path) => {
    const spec = METHOD_SPECS.find((s) => s.path.join('.') === path);
    expect(spec, path).toBeDefined();
    const tool = NODE_MCP_TOOLS.find((t) => t.name === spec!.toolName);
    expect(tool?.tier, path).toBe(spec!.tier ?? 'full');
    return { method: contract(spec), input: contract(tool!.inputSchema) };
  });
  expect(specs).toMatchSnapshot();
});

it('resolves Eastmoney indices in the independent market registry', async () => {
  const sdk = new StockNodeSDK({ fetchImpl: fixture });
  try {
    const fetch = vi.fn(async () => []);
    sdk.registerAdapter({
      id: 'indices-test',
      provider: 'fixture',
      capability: 'kline.us.history',
      priority: 1,
      providedFields: new Set(),
      supports: () => true,
      fetch,
    });
    for (const [secid, code] of [
      ['100.DJIA', 'DJI'],
      ['100.SPX', 'INX'],
      ['100.NDX', 'IXIC'],
    ]) {
      const security = { market: 'US', assetType: 'index', code };
      expect(sdk.markets.resolve(secid)).toMatchObject(security);
      await sdk.kline.history({ symbol: secid }, { source: 'fixture' });
      expect(fetch).toHaveBeenLastCalledWith(
        expect.objectContaining({
          symbol: code,
          security: expect.objectContaining(security),
        }),
        expect.anything()
      );
    }
  } finally {
    await sdk.close();
  }
});

it('routes A-share concepts by classification even when a different provider is preferred', async () => {
  const sdk = new StockNodeSDK({
    fetchImpl: fixture,
    routing: { preferredSources: { 'board.concept.byStock': ['ths'] } },
  });
  try {
    for (const path of researchPaths) {
      expect(sdk.capabilities.describe(path), path).toMatchObject({
        market: 'CN',
        available: true,
      });
      expect(sdk.capabilities.check(path, { market: 'HK' }).available, path).toBe(false);
    }
    expect(
      sdk.capabilities.check('board.concept.byStock', { market: 'CN', source: 'ths' }).available
    ).toBe(true);
    const concepts = sdk.board.concept.byStock;
    const precise = await sdk.withQuality(() => concepts(['600519']));
    expect(precise.meta.sources).toEqual(['eastmoney']);
    const ths = await sdk.withQuality(() => concepts(['600519'], { conceptSource: 'ths' }));
    expect(ths.meta.sources).toEqual(['ths']);
    expect(ths.data[0]).toMatchObject({ code: '600519', source: 'ths' });
  } finally {
    await sdk.close();
  }
});

it('does not fall back to a different concept classification on an upstream error', async () => {
  const fetchImpl = vi.fn(async () => Response.json({ success: false, code: 9501, result: null }));
  const sdk = new StockNodeSDK({ fetchImpl, retry: { maxRetries: 0 } });
  try {
    await expect(sdk.board.concept.byStock(['600519'])).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  } finally {
    await sdk.close();
  }
});

it('respects disabled providers for both primary and supplemental requests', async () => {
  const fetchImpl = vi.fn(fixture);
  const sdk = new StockNodeSDK({
    fetchImpl,
    routing: { disabledProviders: ['linkdiary', 'tencent', 'ths'] },
  });
  try {
    expect(sdk.capabilities.check('board.concept.byStock', { source: 'ths' }).available).toBe(
      false
    );
    await expect(sdk.board.concept.byStock(['600519'], { conceptSource: 'ths' })).rejects.toThrow();
    await expect(sdk.reference.listingDates()).rejects.toThrow(/linkdiary/);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await sdk.reference.listingDates({ symbol: '600519' })).toHaveLength(1);
    const { data: rows, meta } = await sdk.withQuality(() => sdk.sentiment.popularity());
    expect(meta.sources).toEqual(['eastmoney']);
    expect(rows[0]).toMatchObject({ code: '600519', rank: 1, price: null, quoteSource: null });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  } finally {
    await sdk.close();
  }
});
