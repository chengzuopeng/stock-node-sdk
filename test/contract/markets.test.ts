import { describe, expect, it } from 'vitest';
import { MarketRegistry, StockNodeSDK, type MarketDefinition } from '../../src';
import { NODE_MCP_TOOLS } from '../../src/mcp';

const jp: MarketDefinition = {
  id: 'JP', name: 'Japan (fixture)', defaultCurrency: 'JPY', timezone: 'Asia/Tokyo',
  exchanges: ['TSE'], capabilities: ['quotes', 'history'], calendar: () => undefined,
  normalizeSymbol: code => /^\d{4}$/.test(code) ? { code, exchange: 'TSE', assetType: 'stock' } : undefined,
};
const route = { source: 'test' };
const adapter = {
  priority: 1, provider: 'test', supports: () => true, providedFields: new Set(['price']),
};
const quote = (market: string, code: string) => ({
  market, code, name: code, price: 1, source: 'test', timestamp: 123, changePercent: 0,
});

describe('market registry', () => {
  it('scopes definitions per instance and disambiguates exchanges, assets and markets', () => {
    const markets = new MarketRegistry().register(jp);
    expect(() => markets.resolve('7203')).toThrow(/Ambiguous/);
    expect(markets.resolve({ code: '7203', exchange: 'TSE' }).market).toBe('JP');
    expect(new MarketRegistry().resolve('7203').code).toBe('07203');
    expect(markets.resolve('A:600519')).toMatchObject({ market: 'CN', exchange: 'SSE' });
    expect(markets.resolve('US:BRK-B').code).toEqual('BRK.B');
    expect(() => markets.resolve('US:sh600519')).toThrow();
    expect(() => markets.resolve({ code: 'HK:700', market: 'CN' })).toThrow();
    expect(() => markets.register(jp)).toThrow();
    expect(() => markets.resolve('SG:ABC')).toThrow();
  });

  it('carries published closures, partial sessions, unknown years and DST through the definitions', () => {
    const m = new MarketRegistry();
    expect(m.get('CN').calendar('2026-10-01')?.kind).toBe('closed');
    expect(m.get('HK').calendar('2026-12-24')?.periods.at(-1)?.close).toBe('12:00');
    const us = m.get('US');
    expect(us.calendar('2099-06-01')).toBeUndefined();
    expect(us.calendar('2026-11-27')?.kind).toBe('half_day');
    expect(us.calendar('2026-07-01')?.periods[0].openTimestamp).toBe(Date.parse('2026-07-01T13:30Z'));
    expect(us.calendar('2026-01-06')?.periods[0].openTimestamp).toBe(Date.parse('2026-01-06T14:30Z'));
  });

  it('handles a fourth market, reordered rows, aliases, duplicates, wrong symbols and missing items', async () => {
    const sdk = new StockNodeSDK();
    sdk.markets.register(jp);
    const fixtures = { JP: ['7203'], CN: ['600519'], US: ['BRK-B', 'AAPL'], HK: ['00700'] };
    for (const [id, codes] of Object.entries(fixtures)) {
      sdk.registerAdapter({ ...adapter, id, capability: 'quotes.' + id.toLowerCase(),
        fetch: async () => [...codes.map(c => quote(id,c)), quote('JP','0001'), quote(id,'TSLA')] });
    }
    const result = await sdk.quotes.get(['US:AAPL', { market:'JP', code:'7203' }, 'HK:700',
      'A:600519', 'US:MSFT', 'US:BRK.B', 'US:AAPL'], route);
    expect(result.quotes.map(q => q.code)).toEqual(['AAPL','7203','00700','600519','BRK.B','AAPL']);
    expect(result.quotes.map(q => q.currency)).toEqual(['USD','JPY','HKD','CNY','USD','USD']);
    expect(result.missing.map(q => q.code)).toEqual(['MSFT']);
    expect(result.quotes[0].price).toBe((await sdk.quotes.us(['AAPL'], route))[0].price);
    await sdk.close();
  });

  it('reuses legacy history strictness, support checks and output, including custom markets', async () => {
    const sdk = new StockNodeSDK();
    sdk.markets.register(jp);
    for (const id of ['us', 'jp']) sdk.registerAdapter({
      ...adapter, id, capability: 'kline.' + id + '.history',
      supports: ({ options }) => options.adjust !== 'hfq',
      fetch: async ({ symbol }, ctx) => [{ code: symbol, close: 1, strict: ctx.strictCapabilities }],
    });
    expect(await sdk.kline.history({market: 'US',symbol:'AAPL'}, route))
      .toEqual(await sdk.kline.us('AAPL', {}, route));
    expect(await sdk.kline.history({market:'JP',symbol:'7203'},route)).toMatchObject([{code:'7203',strict:true}]);
    await expect(sdk.kline.history({market:'JP',symbol:'7203',adjust:'hfq'},route)).rejects.toThrow();
    expect(NODE_MCP_TOOLS.filter(t => t.tier === 'core')).toHaveLength(37);
    await sdk.close();
  });
});
