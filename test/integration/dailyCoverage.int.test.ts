import { afterAll, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { MARKET_TZ, parseMarketTime } from '../../src/core';
import { retryLiveRead } from './retryLiveRead';

// Pin each feed. A successful fallback must not count as a successful probe.
const sdk = new StockNodeSDK({ timeout: 15000, retry: { maxRetries: 0 } });
afterAll(async () => sdk.close());
const date = '2025-01-02';
const window = { startDate: date, endDate: date };
const archive = process.env.RUN_TDX_ARCHIVE === '1';

// Unadjusted closes and approximate volumes on the same local trading day.
// https://wap.stockstar.com/detail/RB2025010300000013
// https://hk.stockstar.com/RB2025010200027056.shtml
// https://unimelb-cmce-10002.github.io/fba-book/advanced_analytics/data_variation.html
const references = [
  { code: '600519', market: 'CN', close: 1488, volume: 50000 },
  { code: '00700', market: 'HK', close: 416, volume: 20733000 },
  { code: 'AAPL', market: 'US', close: 243.85, volume: 55740700 },
] as const;

// Reuse the same daily records for the individual and cross-provider checks.
const daily = (code: string) =>
  sdk.kline.history({ symbol: code, ...window, adjust: '' }, { source: 'tickflow' });
let cn: ReturnType<typeof daily> | undefined;
const cnDay = () => (cn ??= daily('600519'));

it.each(references)(
  'TickFlow $code • raw close, volume unit and exchange date',
  async ({ code, market, close, volume }) => {
    const rows = await (market === 'CN' ? cnDay() : daily(code));
    expect(rows).toHaveLength(1);
    const [row] = rows;
    console.info('TickFlow', code, row.date, row.close, row.volume);
    expect(row).toMatchObject({
      code,
      date,
      tz: MARKET_TZ[market],
      timestamp: parseMarketTime(date + ' 00:00', MARKET_TZ[market]),
    });
    expect(row.close).toBeCloseTo(close, 2);
    // Rounded market reports and consolidated feeds can differ slightly.
    expect(Math.abs(row.volume! / volume - 1)).toBeLessThan(0.01);
    if (market === 'US') {
      expect(row.currency).toBe('USD');
      expect([row.open, row.high, row.low]).toEqual([248.93, 249.1, 241.82]);
    } else if (market === 'HK') expect(row.currency).toBe('HKD');
  },
  30000
);

it('TickFlow 600519 • forward and backward adjustments differ from raw prices', async () => {
  // Kweichow Moutai paid cash dividends both before and after this date.
  const [raw] = await cnDay();
  const adjusted = async (adjust: 'qfq' | 'hfq') => {
    const rows = await sdk.kline.history(
      { symbol: '600519', ...window, adjust },
      { source: 'tickflow' }
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe(date);
    return rows[0].close;
  };
  const forward = await adjusted('qfq');
  const backward = await adjusted('hfq');
  console.info('TickFlow', date, 'raw', raw.close, 'qfq', forward, 'hfq', backward);
  expect(forward).toBeLessThan(raw.close!);
  expect(backward).toBeGreaterThan(raw.close!);
}, 45000);

async function readArchive() {
  const history = new StockNodeSDK();
  try {
    const rows = await retryLiveRead(() => history.batch.cnHistory(window, { source: 'tdx' }));
    const exchanges = new Set(rows.map((r) => r.exchange));
    console.info('TDX', date, 'stocks', rows.length, 'exchanges', [...exchanges]);
    expect(exchanges).toEqual(new Set(['SSE', 'SZSE', 'BSE']));
    expect(rows.every((r) => r.tradeDate === date)).toBe(true);
    expect(new Set(rows.map((r) => r.symbol)).size).toBe(rows.length);
    const row = rows.find((r) => r.symbol === '600519.SH');
    if (!row) throw Error('TDX missing 600519.SH');
    return row;
  } finally {
    await history.close();
  }
}
let tdx: ReturnType<typeof readArchive> | undefined;
const tdxDay = () => (tdx ??= readArchive());
it.runIf(archive)(
  'TDX SSE, SZSE and BSE • daily snapshot and 600519 close, shares and turnover',
  async () => {
    const row = await tdxDay();
    expect(row).toMatchObject({
      symbol: '600519.SH',
      tradeDate: date,
      source: 'tdx',
      currency: 'CNY',
    });
    console.info('TDX', row.tradeDate, row.close, row.volume, row.amount);
    expect(row.close).toBe(1488);
    expect(Math.abs(row.volume / 5_000_000 - 1)).toBeLessThan(0.01);
    expect(Math.abs(row.amount / 7_491_000_000 - 1)).toBeLessThan(0.001);
  },
  240000
);

it.runIf(archive)(
  'TickFlow ↔ TDX • raw OHLC, lots to shares and CNY turnover',
  async (ctx) => {
    const [a, b] = await Promise.allSettled([cnDay(), tdxDay()]);
    if (a.status === 'rejected' || b.status === 'rejected' || !a.value.length || !b.value)
      return ctx.skip('Both historical feeds are required');
    const [x] = a.value,
      y = b.value;
    expect(x.date).toBe(y.tradeDate);
    for (const key of ['open', 'high', 'low', 'close'] as const)
      expect(x[key]).toBeCloseTo(y[key], 2);
    expect(Math.abs(x.volume! * 100 - y.volume)).toBeLessThanOrEqual(100);
    // TDX encodes amounts as float32.
    expect(Math.abs(x.amount! / y.amount - 1)).toBeLessThan(0.0001);
  },
  270000
);
