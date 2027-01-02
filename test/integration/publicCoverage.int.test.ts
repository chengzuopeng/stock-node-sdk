import { afterAll, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { addDays, MARKET_TZ, todayInTz } from '../../src/core';
import { getPublishedSession } from '../../src/adapters/exchangeSchedules';
import { retryLiveRead } from './retryLiveRead';

// Pin each feed. A successful fallback must not count as a successful probe.
const sdk = new StockNodeSDK({ timeout: 15000, retry: { maxRetries: 0 } });
afterAll(async () => sdk.close());

function onOrBefore(market: 'US' | 'HK', day: string) {
  for (let i = 0; i < 10; i++) {
    const d = addDays(day, -i);
    const session = getPublishedSession(market, d);
    if (session ? session.kind !== 'closed' : ![0, 6].includes(new Date(d).getUTCDay())) return d;
  }
  throw Error('No trading session in the selected window');
}

it.each(['AAPL', 'AMD', 'GOOGL'])(
  'Nasdaq %s • expiry, OCC strike, side and market fields',
  async (symbol) => {
    const now = new Date(todayInTz(MARKET_TZ.US));
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const expiration = onOrBefore(
      'US',
      addDays(first.toISOString().slice(0, 10), 14 + ((12 - first.getUTCDay()) % 7))
    );
    const rows = await retryLiveRead(() =>
      sdk.options.usChain(symbol, { expiration }, { source: 'nasdaq' })
    );
    console.info('Nasdaq', symbol, expiration, 'contracts', rows.length);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.side))).toEqual(new Set(['call', 'put']));
    expect(rows.some((r) => r.bid !== null && r.ask !== null && r.openInterest !== null)).toBe(
      true
    );
    for (const r of rows) {
      const occ =
        symbol +
        expiration.replaceAll('-', '').slice(2) +
        (r.side === 'call' ? 'C' : 'P') +
        String(Math.round(r.strike * 1000)).padStart(8, '0');
      expect(r).toMatchObject({
        source: 'nasdaq',
        impliedVolatility: null,
        delta: null,
        gamma: null,
        theta: null,
        vega: null,
        rho: null,
        timestamp: null,
        expiration,
        symbol,
        currency: 'USD',
        contract: occ,
        feedStatus: 'delayed',
      });
      expect(r.strike).toBeGreaterThan(0);
      for (const n of [r.openInterest, r.volume])
        if (n !== null) expect(Number.isInteger(n) && n >= 0).toBe(true);
    }
  },
  60000
);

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
