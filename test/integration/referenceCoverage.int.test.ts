import { afterAll, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { addDays, MARKET_TZ, parseMarketTime, todayInTz } from '../../src/core';
import type { ConstituentOptions } from '../../src/research/types';

const sdk = new StockNodeSDK({ timeout: 20000, retry: { maxRetries: 1 } });
afterAll(async () => sdk.close());
const date = '2025-01-02';
const range = { startDate: date, endDate: date };
const sp = 'US:SPDJI:SPX';

// Exhaust the cursor. The first page alone cannot prove a snapshot is complete.
async function members(id: string, source: string, options: ConstituentOptions) {
  const fetch = (pageToken?: string) =>
    sdk.indices.constituents(id, { ...options, pageSize: 200, pageToken }, { source });
  let page = await fetch();
  const rows = [...page.items];
  while (page.nextPageToken) {
    page = await fetch(page.nextPageToken);
    rows.push(...page.items);
  }
  expect(rows.length).toBe(page.coverage.observed);
  expect(new Set(rows.map((m) => m.nativeSecurityId)).size).toBe(rows.length);
  expect(page.evidence[0].provider).toBe(source);
  return rows;
}

it.each([
  { code: '000510', size: 500, sample: '600519.SH' },
  { code: '000688', size: 50, sample: '688981.SH' },
])(
  'CSI $code • constituent list, security IDs, dated weights and total',
  async ({ code, size, sample }) => {
    const id = 'CN:CSI:' + code;
    const list = await members(id, 'csindex', { weights: 'omit' });
    const weighted = await members(id, 'csindex', { weights: 'required' });
    const endDate = todayInTz(MARKET_TZ.CN);
    const weights = await sdk.reference.indexWeights(
      code + '.SH',
      { startDate: addDays(endDate, -90), endDate },
      { source: 'csindex' }
    );
    for (const set of [list, weighted]) {
      expect(set).toHaveLength(size);
      expect(set.some((m) => m.nativeSecurityId === sample)).toBe(true);
    }
    expect(list.every((m) => m.weightDate === null && m.weightPct === null)).toBe(true);
    expect(weights).toHaveLength(size);
    const byId = new Map(weights.map((r) => [r.symbol, r]));
    const sum = weights.reduce((n, r) => n + r.weight, 0);
    console.info('CSI', code, list[0].snapshotDate, weights[0].tradeDate, size, sum);
    expect(Math.abs(sum - 100)).toBeLessThanOrEqual(0.5);
    for (const row of weighted) {
      expect(row.snapshotDate).toBe(row.weightDate);
      expect(byId.get(row.nativeSecurityId)).toMatchObject({
        index: code + '.SH',
        tradeDate: row.snapshotDate,
        weight: row.weightPct,
        source: 'csindex',
      });
    }
    // The membership and month-end weight files can have different dates.
    if (list[0].snapshotDate === weighted[0].snapshotDate)
      expect(new Set(list.map((r) => r.nativeSecurityId))).toEqual(new Set(byId.keys()));
  },
  130000
);

it('S&P 500 • TSLA replaces AIV at the 2020-12-21 boundary', async () => {
  const before = await members(sp, 'sp500', { on: '2020-12-18', weights: 'omit' });
  const after = await members(sp, 'sp500', { on: '2020-12-21', weights: 'omit' });
  const ids = (rows: typeof after) => new Set(rows.map((m) => m.security?.code));
  expect(ids(before).has('AIV')).toBe(true);
  expect(ids(before).has('TSLA')).toBe(false);
  expect(ids(after).has('AIV')).toBe(false);
  expect(after.find((m) => m.security?.code === 'TSLA')).toMatchObject({
    includedOn: '2020-12-21',
    snapshotDate: '2020-12-21',
    weightPct: null,
  });
  const observed = await sdk.indices.changes(
    sp,
    {
      startDate: '2020-12-18',
      endDate: '2020-12-21',
      mode: 'observed',
    },
    { source: 'sp500' }
  );
  console.info(
    'S&P',
    before.length,
    after.length,
    observed.items[0]?.added,
    observed.items[0]?.removed
  );
  expect(observed.items).toMatchObject([
    { added: ['TSLA'], removed: ['AIV'], effectiveDate: null },
  ]);
}, 130000);

const nav = (source: string) =>
  sdk.fund.navHistory('110022', { source, requiredFields: ['code', 'date', 'timestamp', 'nav'] });
const histories = new Map<string, ReturnType<typeof nav>>();
function history(source: string) {
  if (!histories.has(source)) histories.set(source, nav(source));
  return histories.get(source)!;
}
it.each(['eastmoney', 'tencent'])(
  '%s • 110022 NAV, accumulated NAV and Shanghai date',
  async (source) => {
    const { code, items } = await history(source);
    expect(code).toBe('110022');
    const row = items.find((r) => r.date === date);
    console.info(
      'NAV',
      source,
      items.length,
      items[0]?.date,
      items.at(-1)?.date,
      date,
      row?.nav,
      row?.accNav
    );
    expect(row?.timestamp).toBe(parseMarketTime(date, MARKET_TZ.CN));
    expect(row?.nav).toBeGreaterThan(0);
    expect(row?.accNav).toBeGreaterThanOrEqual(row!.nav!);
  },
  50000
);

it('Eastmoney ↔ Tencent • 110022 daily unit and cumulative values for January 2025', async () => {
  const a = (await history('eastmoney')).items.filter((r) => r.date.startsWith('2025-01'));
  const b = (await history('tencent')).items.filter((r) => r.date.startsWith('2025-01'));
  expect(a.length).toBeGreaterThan(10);
  expect(a.map((r) => r.date)).toEqual(b.map((r) => r.date));
  for (const [i, row] of a.entries()) {
    expect(b[i].nav).toBeCloseTo(row.nav!, 4);
    expect(b[i].accNav).toBeCloseTo(row.accNav!, 4);
  }
  console.info('NAV common trading dates', a.length);
}, 90000);

it('Eastmoney ↔ Tencent • 110022 coverage across the full history', async () => {
  const a = new Map((await history('eastmoney')).items.map((r) => [r.date, r]));
  const b = new Map((await history('tencent')).items.map((r) => [r.date, r]));
  const missing = [...a.keys()].filter((d) => !b.has(d));
  const extra = [...b.keys()].filter((d) => !a.has(d));
  const common = [...a.keys()].filter((d) => b.has(d));
  const mismatch = common.filter((d) => {
    const x = a.get(d)!;
    const y = b.get(d)!;
    return x.nav !== y.nav || x.accNav !== y.accNav;
  });
  // Keep provider-specific dates. A missing day must never be filled from a
  // different feed or inferred by carrying forward the previous observation.
  console.info('NAV dates exclusive to Eastmoney', missing.length, missing.slice(0, 12).join(','));
  console.info('NAV dates exclusive to Tencent', extra.length, extra.slice(0, 12).join(','));
  console.info(
    'NAV shared dates',
    common.length,
    'differences',
    mismatch.length,
    mismatch.slice(0, 5).join(',')
  );
  expect(common.length).toBeGreaterThan(3000);
  expect(common.length / Math.max(a.size, b.size)).toBeGreaterThan(0.99);
  expect(mismatch.length).toBe(0);
}, 90000);

it('Eastmoney ↔ Tencent • 161725 distinguishes unit NAV from cumulative NAV after distributions', async () => {
  const get = async (source: string) => {
    const { items } = await sdk.fund.navHistory('161725', { source });
    const row = items.find((r) => r.date === date);
    console.info('NAV 161725', source, date, row?.nav, row?.accNav);
    expect(row?.nav).toBeGreaterThan(0);
    expect(row?.accNav).toBeGreaterThan(row!.nav!);
    return row!;
  };
  const [a, b] = await Promise.all([get('eastmoney'), get('tencent')]);
  expect(b.nav).toBeCloseTo(a.nav!, 4);
  expect(b.accNav).toBeCloseTo(a.accNav!, 4);
  expect(b.timestamp).toBe(a.timestamp);
}, 50000);

// https://www.ecb.europa.eu/stats/exchange/eurofxref/shared/pdf/2025/01/20250102.pdf
it.each(['ecb', 'frankfurter'])(
  '%s • USD/CNY against ECB EUR reference legs on 2025-01-02',
  async (source) => {
    const rows = await sdk.macro.fx({ ...range, base: 'USD', quote: 'CNY' }, { source });
    console.info('FX', source, date, rows[0]?.rate);
    expect(rows).toMatchObject([{ date, base: 'USD', quote: 'CNY', source }]);
    expect(rows[0].rate).toBeCloseTo(7.5338 / 1.0321, 8);
  },
  60000
);

// https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?field_tdr_date_value_month=202501&type=daily_treasury_yield_curve
it.each([
  ['DGS1MO', 4.45],
  ['DGS4MO', 4.31],
  ['DGS5', 4.38],
  ['DGS30', 4.79],
] as const)(
  'US Treasury %s • 2025-01-02 par yield in percent',
  async (series, value) => {
    const rows = await sdk.macro.series(series, range, { source: 'treasury' });
    console.info('Treasury', series, date, rows[0]?.value);
    expect(rows).toMatchObject([{ series, date, value, source: 'treasury' }]);
  },
  50000
);

// WDI series are revised. Bound the scale of the 2023 value in native units.
it.each([
  ['SP.POP.TOTL', 'persons', 330e6, 345e6],
  ['NY.GDP.MKTP.CD', 'current USD', 26e12, 29e12],
  ['NY.GDP.MKTP.KD.ZG', 'percent', 2.4, 3.6],
  ['FP.CPI.TOTL.ZG', 'percent', 3.9, 4.3],
] as const)(
  'World Bank %s • economy, year and unit for CHN, HKG and USA',
  async (indicator, unit, low, high) => {
    const rows = await sdk.macro.indicators(
      {
        economies: ['CHN', 'HKG', 'USA'],
        indicator,
        startYear: 2022,
        endYear: 2023,
      },
      { source: 'worldbank' }
    );
    expect(rows.map((r) => r.economy + r.year)).toEqual([
      'CHN2022',
      'CHN2023',
      'HKG2022',
      'HKG2023',
      'USA2022',
      'USA2023',
    ]);
    expect(
      rows.every((r) => r.unit === unit && r.indicator === indicator && r.source === 'worldbank')
    ).toBe(true);
    console.info('WDI', indicator, rows[5].updatedOn, rows[5].value, unit);
    expect(rows[5].value).toBeGreaterThan(low);
    expect(rows[5].value).toBeLessThan(high);
    if (indicator === 'SP.POP.TOTL') {
      expect(rows[1].value).toBeGreaterThan(1.4e9);
      expect(rows[3].value).toBeGreaterThan(7e6);
      expect(rows[3].value).toBeLessThan(8e6);
    }
  },
  50000
);
