import { afterAll, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { addDays, MARKET_TZ, parseMarketTime, todayInTz } from '../../src/core';
import { getPublishedSession } from '../../src/adapters/exchangeSchedules';
import type { UsOptionContract } from '../../src/dataTypes';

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

function onOrBefore(market: 'US' | 'HK', day: string) {
  for (let i = 0; i < 10; i++) {
    const d = addDays(day, -i);
    const session = getPublishedSession(market, d);
    if (session ? session.kind !== 'closed' : ![0, 6].includes(new Date(d).getUTCDay())) return d;
  }
  throw Error('No trading session in the selected window');
}

// Cache only this test run's responses so joint checks never redownload the archive
// or compare different snapshots of the same expiry.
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

it('Cboe AAPL • delayed price, prior close and change', async () => {
  const [row] = await sdk.quotes.us(['AAPL'], { source: 'cboe' });
  expect(row).toMatchObject({ code: 'AAPL', feedStatus: 'delayed', source: 'cboe' });
  expect(row.price).toBeGreaterThan(0);
  expect(row.prevClose).toBeGreaterThan(0);
  expect(Math.abs(row.price - row.prevClose - row.change)).toBeLessThan(0.011);
  expect(Math.abs(row.changePercent - (100 * row.change) / row.prevClose)).toBeLessThan(0.05);
}, 30000);

const now = new Date(todayInTz(MARKET_TZ.US));
const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
const expiration = onOrBefore(
  'US',
  addDays(first.toISOString().slice(0, 10), 14 + ((12 - first.getUTCDay()) % 7))
);
const chains = new Map<string, Promise<UsOptionContract[]>>();
function chain(source: 'cboe' | 'nasdaq') {
  if (!chains.has(source))
    chains.set(source, sdk.options.usChain('AAPL', { expiration }, { source }));
  return chains.get(source)!;
}

it.each(['cboe', 'nasdaq'] as const)(
  '%s AAPL • expiry, OCC strike, side and market fields',
  async (source) => {
    const rows = await chain(source);
    console.info(source, expiration, 'contracts', rows.length);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.side))).toEqual(new Set(['call', 'put']));
    expect(rows.some((r) => r.bid !== null && r.ask !== null && r.openInterest !== null)).toBe(
      true
    );
    if (source === 'cboe')
      expect(rows.some((r) => r.impliedVolatility !== null && r.delta !== null)).toBe(true);
    for (const r of rows) {
      const occ =
        'AAPL' +
        expiration.replaceAll('-', '').slice(2) +
        (r.side === 'call' ? 'C' : 'P') +
        String(Math.round(r.strike * 1000)).padStart(8, '0');
      expect(r).toMatchObject({
        source,
        expiration,
        symbol: 'AAPL',
        currency: 'USD',
        contract: occ,
        feedStatus: 'delayed',
      });
      expect(r.strike).toBeGreaterThan(0);
      for (const n of [r.openInterest, r.volume])
        if (n !== null) expect(Number.isInteger(n) && n >= 0).toBe(true);
    }
  },
  30000
);

it('Cboe ↔ Nasdaq • same AAPL contracts and strike terms', async (ctx) => {
  const [a, b] = await Promise.allSettled([chain('cboe'), chain('nasdaq')]);
  if (a.status === 'rejected' || b.status === 'rejected' || !a.value.length || !b.value.length)
    return ctx.skip('Both option feeds are required');
  const index = new Map(b.value.map((r) => [r.contract, r]));
  const common = a.value.filter((r) => index.has(r.contract));
  console.info('Overlapping AAPL contracts', common.length);
  expect(new Set(common.map((r) => r.side))).toEqual(new Set(['call', 'put']));
  for (const r of common) {
    const { symbol, expiration, side, strike, currency } = r;
    expect(index.get(r.contract)).toMatchObject({ symbol, expiration, side, strike, currency });
  }
}, 60000);

it.each([
  {
    symbol: 'AAPL',
    source: 'sec',
    day: '2024-11-01',
    file: /\/320193\/000032019324000123\/aapl-20240928\.htm$/i,
  },
  { symbol: '600519', source: 'cninfo', day: '2024-10-26', file: /\/1221523519\.pdf$/i },
  {
    symbol: '00700',
    source: 'hkexnews',
    day: '2024-11-13',
    file: /\/(?:2024111300327|2024111300328_c)\.pdf$/i,
  },
])(
  '$source $symbol • publication date and original filing',
  async ({ symbol, source, day, file }) => {
    const rows = await sdk.company.disclosures(
      symbol,
      { startDate: day, endDate: day, pageSize: 50 },
      { source }
    );
    const row = rows.find((r) => file.test(r.url ?? ''));
    console.info(source, day, 'filings', rows.length, 'matched', Boolean(row));
    expect(row).toMatchObject({ code: symbol, source, publishedDate: day });
    if (source === 'sec')
      expect(row).toMatchObject({ category: '10-K', id: '0000320193-24-000123' });
    if (source === 'hkexnews') expect(row?.timestamp).toBeGreaterThan(0);
    else expect(row?.timestamp).toBeNull();
  },
  60000
);

it('HKEX CCASS • participant ID, share counts and two-session changes', async () => {
  const date = onOrBefore('HK', addDays(todayInTz(MARKET_TZ.HK), -7));
  const compareDate = onOrBefore('HK', addDays(date, -1));
  const rows = await sdk.holdings.ccass('00700', { date, compareDate }, { source: 'hkexnews' });
  const matched = rows.filter(
    (r) => r.participantId && r.shares !== null && r.previousShares !== null
  );
  console.info('CCASS', compareDate, date, 'matched participants', matched.length);
  expect(matched.length).toBeGreaterThan(0);
  expect(
    matched.some((r) => r.shares! > 0 && r.percent !== null && r.percent > 0 && r.percent <= 100)
  ).toBe(true);
  expect(
    rows.every(
      (r) =>
        r.source === 'hkexnews' &&
        r.code === '00700' &&
        r.date === date &&
        r.compareDate === compareDate
    )
  ).toBe(true);
  expect(
    rows.every(
      (r) =>
        r.changeShares ===
        (r.previousShares === null || r.shares === null ? null : r.shares - r.previousShares)
    )
  ).toBe(true);
}, 90000);

async function readArchive() {
  const history = new StockNodeSDK();
  try {
    const [row] = await history.batch.cnHistory(
      { ...window, symbols: ['600519'] },
      { source: 'tdx' }
    );
    return row;
  } finally {
    await history.close();
  }
}
let tdx: ReturnType<typeof readArchive> | undefined;
const tdxDay = () => (tdx ??= readArchive());
it.runIf(archive)(
  'TDX 600519 • unadjusted CNY close, shares and turnover',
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
