import { afterAll, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src';

// Pin each route. A working fallback must not mask a broken feed.
// Never print request objects, credential-bearing URLs or raw response bodies.
const sdk = new StockNodeSDK({ useEnvProxy: true, timeout: 10000, retry: { maxRetries: 0 } });
const sec = { source: 'sec' },
  em = { source: 'eastmoney' },
  ts = { source: 'tushare' },
  fmp = { source: 'fmp' };
const apple = '0000320193-24-000123';
const liveTushare = it.skipIf(!process.env.TUSHARE_TOKEN?.trim());
const liveFmp = it.skipIf(!process.env.FMP_API_KEY?.trim());
afterAll(() => sdk.close());

it('SEC Apple FY2024 10-K reconciles the fiscal interval, USD amounts and accession', async () => {
  const result = await sdk.financial.metrics(
    'US:AAPL',
    {
      period: 'annual',
      fields: ['revenue', 'netIncomeToParent', 'operatingCashFlow'],
      asOf: '2024-11-01',
      limit: 1,
    },
    sec
  );
  expect(result.items[0]).toMatchObject({
    periodStart: '2023-10-01',
    periodEnd: '2024-09-28',
    publishedDate: '2024-11-01',
    currency: 'USD',
    revenue: 391035000000,
    netIncomeToParent: 93736000000,
    operatingCashFlow: 118254000000,
  });
  expect(result.evidence.map((e) => [e.provider, e.nativeId])).toEqual([['sec', apple]]);
}, 35000);

it('SEC Apple identity and earnings link filing day to the same annual report', async () => {
  const result = await sdk.company.profile('US:AAPL', { sections: ['identity', 'industry'] }, sec);
  expect(result.item?.issuerId).toBe('SEC:0000320193');
  expect(result.item?.legalName).toMatch(/Apple/i);
  expect(result.item?.industry).toContainEqual(expect.objectContaining({ scheme: 'SIC', code: '3571' }));
  const events = await sdk.calendar.events(
    { symbols: ['US:AAPL'], kinds: ['earnings'], startDate: '2024-11-01', endDate: '2024-11-01' },
    sec
  );
  expect(events.items).toContainEqual(
    expect.objectContaining({
      nativeId: apple,
      periodEnd: '2024-09-28',
      date: '2024-11-01',
    })
  );
}, 45000);

it('SEC LTS One Q3 2023 13F ties every line to the cover total in dollars', async () => {
  const filings = await sdk.holdings.filings(
    'US:CIK:0001894188',
    {
      startDate: '2023-11-14',
      endDate: '2023-11-14',
      form: '13F-HR',
    },
    sec
  );
  const filing = filings.items.find((f) => f.nativeId === '0001894188-23-000007');
  expect(filing?.periodEnd).toBe('2023-09-30');
  const result = await sdk.holdings.positions(filing!.filingId, {}, sec);
  expect(result.items).toHaveLength(14);
  expect(result.nextPageToken).toBeNull();
  expect(result.items.every((r) => r.valueUnit === 'USD' && r.marketValue !== null)).toBe(true);
  expect(result.items.reduce((sum, r) => sum + r.marketValue!, 0)).toBe(454926000);
  expect(result.items).toContainEqual(
    expect.objectContaining({
      name: 'AMAZON COM INC',
      quantity: 137500,
      quantityUnit: 'SH',
      marketValue: 17479000,
    })
  );
}, 60000);

it('SEC Berkshire Q4 2024 13F returns a positive holding for the selected period', async () => {
  const filings = await sdk.holdings.filings(
    'US:CIK:0001067983',
    {
      startDate: '2025-02-01',
      endDate: '2025-02-28',
      form: '13F-HR',
    },
    sec
  );
  const filing = filings.items.find((f) => f.periodEnd === '2024-12-31');
  expect(filing).toBeDefined();
  const positions = await sdk.holdings.positions(filing!.filingId, {}, sec);
  expect(positions.items[0].quantity).toBeGreaterThan(0);
}, 60000);

it('Eastmoney Moutai issuer matches its Shanghai listing date', async () => {
  const cn = await sdk.company.profile('CN:600519', { sections: ['identity'] }, em);
  expect(cn.item).toMatchObject({ legalName: '贵州茅台酒股份有限公司', listingDate: '2001-08-27' });
}, 25000);
it('Eastmoney HK reconciles issuer profile, security listing and industry', async () => {
  const hk = await sdk.company.profile('HK:00700', { sections: ['identity', 'industry'] }, em);
  expect(hk.item?.legalName).toMatch(/腾讯|騰訊|Tencent/i);
  expect(hk.item?.listingDate).toBe('2004-06-16');
  expect(hk.item?.industry?.[0]?.name).toBeTruthy();
  expect(hk.item?.fieldEvidence.listingDate).not.toEqual(hk.item?.fieldEvidence.legalName);
}, 35000);

it('Eastmoney Tencent FY2024 uses RMB reporting units and total liabilities', async () => {
  const r = await sdk.financial.metrics(
    'HK:00700',
    { period: 'annual', fields: ['revenue', 'netIncomeToParent', 'debtToAssetsPct'], limit: 6 },
    em
  );
  const annual = r.items.find((i) => i.periodEnd === '2024-12-31');
  expect(annual).toMatchObject({
    periodStart: '2024-01-01',
    currency: 'CNY',
    revenue: 660257000000,
    netIncomeToParent: 194073000000,
  });
  expect(annual!.debtToAssetsPct).toBeCloseTo((100 * 727099) / 1780995, 7);
}, 100000);

it('Eastmoney Moutai FY2025 reconciles revenue, parent profit, operations and leverage', async () => {
  const r = await sdk.financial.metrics(
    'CN:600519',
    {
      period: 'annual',
      fields: ['revenue', 'netIncomeToParent', 'operatingCashFlow', 'debtToAssetsPct'],
      limit: 5,
    },
    em
  );
  const m = r.items.find((i) => i.periodEnd === '2025-12-31');
  expect(m?.currency).toBe('CNY');
  expect(m?.revenue).toBeCloseTo(172054171890.91, 2);
  expect(m?.netIncomeToParent).toBeCloseTo(82320067101.68, 2);
  expect(m?.operatingCashFlow).toBeCloseTo(61522204989.35, 2);
  expect(m?.debtToAssetsPct).toBeCloseTo((100 * 49875590112.37) / 303834844021.44, 7);
}, 50000);

it('Eastmoney compares five sessions and independently recalculates PE percentiles', async () => {
  const window = {
    startDate: '2025-01-13',
    endDate: '2025-01-17',
    basis: 'provider' as const,
    fields: ['peTTM', 'pb'] as const,
  };
  const q = { ...window, fields: [...window.fields] };
  const r = await sdk.valuation.history('CN:600519', q, em);
  expect(r.items.map((i) => i.tradeDate)).toEqual([13, 14, 15, 16, 17].map((d) => '2025-01-' + d));
  const values = r.items.map((i) => i.peTTM!);
  expect(values.every((v) => Number.isFinite(v) && v > 0)).toBe(true);
  const p = await sdk.valuation.percentiles('CN:600519', { ...q, minSamples: 5 }, em);
  const sorted = [...values].sort((a, b) => a - b),
    latest = values[4];
  const rank = (100 * (sorted.indexOf(latest) + sorted.lastIndexOf(latest) + 1)) / (2 * values.length);
  expect(p.items.find((i) => i.field === 'peTTM')).toMatchObject({
    validCount: 5,
    percentilePct: rank,
    coverageRatio: 1,
  });
}, 35000);
it.each([
  ['CN:600000', 9.35, 33305838300, 6.07853815, 0.41309005, 1.75756899],
  ['CN:000001', 11.85, 19405918198, 5.29142711, 0.49114322, 0.64561448],
] as const)(
  'Eastmoney %s 2026-09-10 ties market cap to unadjusted close times shares',
  async (symbol, close, shares, pe, pb, ps) => {
    const q = { startDate: '2026-09-10', endDate: '2026-09-10', basis: 'provider' as const };
    const r = await sdk.valuation.history(symbol, q, em);
    expect(r.items).toHaveLength(1);
    const v = r.items[0];
    expect(v.currency).toBe('CNY');
    expect(v.marketCap).toBeCloseTo(close * shares, 2);
    expect(v.peTTM).toBeCloseTo(pe, 5);
    expect(v.pb).toBeCloseTo(pb, 5);
    expect(v.psTTM).toBeCloseTo(ps, 5);
  }
);
it('Eastmoney stock news retains linked sources and timestamp precision', async () => {
  const r = await sdk.news.stock('CN:600519', { limit: 20 }, em);
  expect(r.items.length).toBeGreaterThan(0);
  for (const row of r.items) {
    expect(row.relatedSecurities.some((s) => s.market === 'CN' && s.code === '600519')).toBe(true);
    expect(row.title).toBeTruthy();
    expect(row.url).toMatch(/^https?:\/\//);
    expect(Date.parse(row.publishedAt!)).toBeLessThanOrEqual(Date.now());
    expect(r.evidence.some((e) => row.evidenceIds.includes(e.id) && e.provider === 'eastmoney')).toBe(
      true
    );
  }
});

liveTushare('Tushare daily_basic converts total_mv from ten thousands of yuan', async () => {
  const d = '2026-10-30';
  const r = await sdk.valuation.history(
    'CN:600519',
    { startDate: '2026-10-26', endDate: d, basis: 'provider' },
    ts
  );
  expect(r.items.map((row) => row.tradeDate)).toEqual(
    [26, 27, 28, 29, 30].map((day) => '2026-10-' + day)
  );
  expect(r.items[4]).toMatchObject({
    tradeDate: d,
    currency: 'CNY',
    peTTM: 21.3692,
    pb: 6.926,
    psTTM: 10.2272,
  });
  expect(r.items[4].marketCap).toBeCloseTo(174017609.128 * 10000, 2);
});
liveTushare(
  'Tushare CSI 300 matches all IDs, single date and rounded percentage total',
  async () => {
    const rows = [];
    let pageToken: string | undefined;
    do {
      const page = await sdk.indices.constituents(
        'CN:CSI:000300',
        { on: '2026-09-30', weights: 'required', pageToken },
        ts
      );
      rows.push(...page.items);
      pageToken = page.nextPageToken ?? undefined;
      expect(rows.length).toBeLessThanOrEqual(300);
    } while (pageToken);
    expect(new Set(rows.map((r) => r.nativeSecurityId)).size).toBe(300);
    expect(rows.every((r) => r.weightDate === '2026-09-30')).toBe(true);
    expect(rows.reduce((s, r) => s + r.weightPct!, 0)).toBeCloseTo(100.002, 4);
    expect(rows.find((r) => r.nativeSecurityId === '600519.SH')?.weightPct).toBeCloseTo(3.178, 3);
  },
  30000
);
liveFmp('FMP Apple stable profile has the expected identity and trading currency', async () => {
  const result = await sdk.company.profile('US:AAPL', { sections: ['identity'] }, fmp);
  expect(result.item?.legalName).toMatch(/Apple/);
  expect(result.item?.tradingCurrency).toBe('USD');
});
