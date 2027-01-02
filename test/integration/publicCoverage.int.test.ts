import { afterAll, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { addDays, MARKET_TZ, todayInTz } from '../../src/core';

const sdk = new StockNodeSDK({ timeout: 15000, retry: { maxRetries: 0 } });
afterAll(async () => sdk.close());

it.each(['600519', '00700', 'AAPL'])(
  'TickFlow %s public unadjusted daily series',
  async (code) => {
    const [row] = await sdk.kline.history(
      { symbol: code, startDate: '2025-01-02', endDate: '2025-01-02', adjust: '' },
      { source: 'tickflow' }
    );
    expect(row).toMatchObject({ code, date: '2025-01-02' });
    expect(row.close).toBeGreaterThan(0);
  },
  30000
);

it('Cboe public delayed quote', async () => {
  const [row] = await sdk.quotes.us(['AAPL'], { source: 'cboe' });
  expect(row).toMatchObject({ code: 'AAPL', feedStatus: 'delayed' });
  expect(row.price).toBeGreaterThan(0);
}, 30000);

it.each(['cboe', 'nasdaq'] as const)(
  '%s public standard options',
  async (source) => {
    const day = new Date(todayInTz(MARKET_TZ.US));
    const first = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1));
    const expiration = addDays(
      first.toISOString().slice(0, 10),
      14 + ((12 - first.getUTCDay()) % 7)
    );
    const rows = await sdk.options.usChain('AAPL', { expiration }, { source });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toMatchObject({ source, expiration, symbol: 'AAPL' });
  },
  30000
);

it.each([
  ['AAPL', 'sec'],
  ['600519', 'cninfo'],
  ['00700', 'hkexnews'],
])(
  '%s public filings',
  async (symbol, source) => {
    const rows = await sdk.company.disclosures(symbol, {
      startDate: '2024-10-01',
      endDate: '2024-12-31',
    });
    expect(rows[0]).toMatchObject({ code: symbol, source });
    expect(rows[0].url).toMatch(/^https:\/\//);
  },
  60000
);

it('HKEX CCASS participant holdings', async () => {
  const date = addDays(todayInTz(MARKET_TZ.HK), -7);
  const rows = await sdk.holdings.ccass('00700', { date });
  expect(rows[0]).toMatchObject({ code: '00700', date, source: 'hkexnews' });
  expect(rows[0].shares).toBeGreaterThan(0);
}, 60000);

// Full history is a large download. Opt in independently of the lightweight upstream checks.
it.runIf(process.env.RUN_TDX_ARCHIVE === '1')(
  'TDX daily archive',
  async () => {
    const history = new StockNodeSDK();
    try {
      const [row] = await history.batch.cnHistory({
        startDate: '2025-01-02',
        endDate: '2025-01-02',
        symbols: ['600519'],
      });
      expect(row).toMatchObject({ symbol: '600519.SH', tradeDate: '2025-01-02', source: 'tdx' });
    } finally {
      await history.close();
    }
  },
  240000
);
