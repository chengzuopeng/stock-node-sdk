import { http, HttpResponse } from 'msw';
import { afterEach, it, expect, vi } from 'vitest';
import { StockNodeSDK } from '../../src';
import { server } from '../mocks/server';

const d = '2025-01-13',
  range = { startDate: d, endDate: d };
const clients: StockNodeSDK[] = [];
function client(overseas = true) {
  const sdk = new StockNodeSDK({ overseas, retry: { maxRetries: 0 } });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  for (const sdk of clients.splice(0)) await sdk.close();
});

it('rejects unsupported indicators and historical revisions before any I/O, even with relaxed routing', async () => {
  const sdk = client();
  expect(sdk.capabilities.check('macro.series', { series: 'SOFR' }).providers).toEqual(['nyfed']);
  expect(sdk.capabilities.check('macro.series', { series: 'GDP' }).available).toBe(false);
  expect(sdk.capabilities.check('macro.series', { series: 'EFFR', asOf: d }).available).toBe(false);
  expect(client(false).capabilities.check('macro.series').available).toBe(false);
  for (const id of ['SOFR', 'GDP', 'CPIAUCSL', 'DGS10'])
    await expect(
      sdk.macro.series(
        id,
        { startDate: '2023-10-01', endDate: '2023-10-01', asOf: '2024-01-26' },
        { strictCapabilities: false }
      )
    ).rejects.toMatchObject({ details: { reason: 'unsupported' } });
  await expect(sdk.macro.series('GDP', range)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  await expect(
    sdk.macro.series('PAYEMS', { startDate: '2010-01-01', endDate: d })
  ).rejects.toThrow();
});
it.each([
  ['secured', 'SOFR'],
  ['unsecured', 'EFFR'],
])('keeps %s overnight rates on effective dates and in percent', async (market, id) => {
  const sdk = client();
  const rate = { effectiveDate: d, type: id, percentRate: 4.34, revisionIndicator: 'Y' };
  server.use(
    http.get(
      'https://markets.newyorkfed.org/api/rates/' +
        market +
        '/' +
        id.toLowerCase() +
        '/search.json',
      ({ request }) => {
        expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual(range);
        return HttpResponse.json({ refRates: [rate, { ...rate, effectiveDate: '2025-01-10' }] });
      }
    )
  );
  expect(await sdk.macro.series(id.toLowerCase(), range)).toEqual([
    { date: d, value: 4.34, source: 'nyfed', series: id, vintageStart: null, vintageEnd: null },
  ]);
  rate.type = 'OTHER';
  await expect(sdk.macro.series(id, range)).rejects.toThrow();
});
it.each([
  ['UNRATE', 'LNS14000000'],
  ['PAYEMS', 'CES0000000001'],
  ['CPIAUCSL', 'CUSR0000SA0'],
])('uses BLS v1 for %s and excludes annual averages', async (id, key) => {
  const sdk = client();
  server.use(
    http.post('https://api.bls.gov/publicAPI/v1/timeseries/data/', async ({ request }) => {
      expect(await request.json()).toEqual({ seriesid: [key], startyear: '2025', endyear: '2025' });
      return HttpResponse.json({
        status: 'REQUEST_SUCCEEDED',
        Results: {
          series: [
            {
              seriesID: key,
              data: [
                { year: '2025', period: 'M13', value: '23.4' },
                { year: '2025', period: 'M01', value: '4.1' },
              ],
            },
          ],
        },
      });
    })
  );
  expect(await sdk.macro.series(id, { startDate: '2025-01-01', endDate: d })).toMatchObject([
    { date: '2025-01-01', value: 4.1, source: 'bls' },
  ]);
});
it('parses annual Treasury Atom feeds without filling missing maturities', async () => {
  const sdk = client();
  server.use(
    http.get(
      'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml',
      ({ request }) => {
        const year = new URL(request.url).searchParams.get('field_tdr_date_value');
        return HttpResponse.xml(
          '<feed xmlns:m="urn:m" xmlns:d="urn:d"><entry><content><m:properties><d:NEW_DATE>' +
            year +
            (year === '2024' ? '-12-31' : '-01-02') +
            'T00:00:00</d:NEW_DATE><d:BC_2YEAR m:null="true"/><d:BC_10YEAR>4.5</d:BC_10YEAR></m:properties></content></entry></feed>'
        );
      }
    )
  );
  expect(await sdk.macro.series('DGS10', { startDate: '2024-12-31', endDate: d })).toMatchObject([
    { date: '2024-12-31', value: 4.5 },
    { date: '2025-01-02', value: 4.5 },
  ]);
  expect(await sdk.macro.series('DGS2', { startDate: '2025-01-02', endDate: d })).toMatchObject([
    { date: '2025-01-02', value: null },
  ]);
});

it('uses exchange-local ex dates and new/old ratios for splits and reverse splits', async () => {
  const sdk = client();
  expect(sdk.capabilities.check('corporate.actions.split', { symbol: 'AAPL' }).providers).toEqual([
    'yahoo',
  ]);
  expect(sdk.capabilities.check('corporate.actions.split', { symbol: '600519' }).available).toBe(
    false
  );
  const actions = {
    split: { date: Date.parse('2020-08-31T13:30Z') / 1000, numerator: 4, denominator: 1 },
    reverse: { date: Date.parse('2021-01-07T01:00Z') / 1000, numerator: 1, denominator: 10 },
  };
  server.use(
    http.get('https://query1.finance.yahoo.com/v8/finance/chart/AAPL', ({ request }) => {
      expect(new URL(request.url).searchParams.get('events')).toBe('splits');
      return HttpResponse.json({
        chart: {
          result: [
            {
              meta: { symbol: 'AAPL', exchangeTimezoneName: 'America/New_York' },
              events: { splits: actions },
            },
          ],
        },
      });
    })
  );
  expect(await sdk.corporate.actions('AAPL', { type: 'split' })).toMatchObject([
    { ratio: 0.1, effectiveDate: '2021-01-06' },
    { ratio: 4, effectiveDate: '2020-08-31' },
  ]);
  actions.split.denominator = 0;
  await expect(sdk.corporate.actions('AAPL', { type: 'split' })).rejects.toThrow();
  await expect(sdk.corporate.actions('600519', { type: 'split' })).rejects.toMatchObject({
    details: { reason: 'unsupported' },
  });
});

it('returns public company profiles and named executives by section', async () => {
  const sdk = client();
  server.use(
    http.get('https://api.nasdaq.com/api/company/AAPL/company-profile', () =>
      HttpResponse.json({
        data: {
          CompanyName: { value: 'Apple Inc.' },
          Symbol: { value: 'AAPL' },
          CompanyDescription: { value: 'Technology' },
          KeyExecutives: { value: [{ name: 'Example', title: 'CEO' }] },
        },
      })
    ),
    http.get('https://datacenter.eastmoney.com/securities/api/data/v1/get', () =>
      HttpResponse.json({
        result: {
          count: 1,
          pages: 1,
          data: [{ SECURITY_CODE: '00700', SECUCODE: '00700.HK', CHAIRMAN: '示例' }],
        },
      })
    )
  );
  const { item } = await sdk.company.profile(
    'US:AAPL',
    { sections: ['business', 'management'] },
    { source: 'nasdaq' }
  );
  expect(item).toMatchObject({
    description: 'Technology',
    management: [{ name: 'Example', role: 'CEO' }],
  });
  expect(
    (await sdk.company.profile('HK:00700', { sections: ['management'] })).item?.management
  ).toEqual([{ name: '示例', role: '董事长' }]);
});

it('retains a verified USD cap and rejects a chart of unknown units', async () => {
  const sdk = client();
  const chart = {
    unit: '亿美元',
    body: [
      [d, 10.5],
      ['2025-01-10', 11],
    ],
  };
  server.use(
    http.get('https://finance.baidu.com/opendata', () =>
      HttpResponse.json({
        Result: [
          {
            DisplayData: {
              resultData: { tplData: { result: { code: 'AAPL', chartInfo: [chart] } } },
            },
          },
        ],
      })
    )
  );
  const read = () =>
    sdk.valuation.history(
      'US:AAPL',
      { ...range, fields: ['marketCap'], basis: 'provider' },
      { source: 'baidu' }
    );
  expect((await read()).items).toMatchObject([{ marketCap: 1050000000, currency: 'USD' }]);
  chart.unit = '元';
  await expect(read()).rejects.toThrow();
});

it('maps ticker-specific RSS for HK and US, marks recent coverage as partial and rejects DTDs', async () => {
  const sdk = client();
  let xml =
    '<rss><channel><item><title><![CDATA[Report & analysis]]></title><link>https://example.org/news</link><pubDate>Mon, 13 Jan 2025 14:00:00 GMT</pubDate></item></channel></rss>';
  const seen = new Set();
  server.use(
    http.get('https://feeds.finance.yahoo.com/rss/2.0/headline', ({ request }) => {
      seen.add(new URL(request.url).searchParams.get('s'));
      return HttpResponse.xml(xml);
    })
  );
  for (const id of ['US:AAPL', 'HK:00700']) {
    const r = await sdk.news.stock(id, { ...range, language: 'en' }, { source: 'yahoo' });
    expect(r.items[0]).toMatchObject({
      title: 'Report & analysis',
      publishedAt: '2025-01-13T14:00:00.000Z',
    });
    expect(r.coverage.truncated).toBe(true);
  }
  expect([...seen]).toEqual(['AAPL', '0700.HK']);
  xml = '<!DOCTYPE rss><rss/>';
  await expect(sdk.news.stock('US:NVDA', range, { source: 'yahoo' })).rejects.toThrow();
});

it('keeps resumption forecasts separate from actual trading, unlocks and earnings', async () => {
  const sdk = client();
  const data: Record<string, object> = {
    RPT_LICO_FN_CPD: { REPORT_DATE: '2024-09-30', NOTICE_DATE: '2024-10-22' },
    RPT_LIFT_STAGE: {
      FREE_DATE: d,
      CURRENT_FREE_SHARES: 100,
      ABLE_FREE_SHARES: 110,
      TOTAL_RATIO: 2,
    },
    RPT_CUSTOM_SUSPEND_DATA_INTERFACE: { SUSPEND_START_DATE: d, EXPECTED_RESUME_DATE: d },
    RPT_PUBLIC_BS_APPOIN: {
      REPORT_DATE: '2024-12-31',
      FIRST_APPOINT_DATE: '2025-01-10',
      SECOND_CHANGE_DATE: d,
    },
  };
  server.use(
    http.get('https://datacenter-web.eastmoney.com/api/data/v1/get', ({ request }) => {
      const report = new URL(request.url).searchParams.get('reportName')!;
      return HttpResponse.json({
        result: { pages: 1, count: 1, data: [{ SECURITY_CODE: '600519', ...data[report] }] },
      });
    })
  );
  const q = {
    ...range,
    symbols: ['CN:600519'],
    kinds: ['suspension', 'resumption', 'earnings', 'unlock'] as (
      | 'suspension'
      | 'resumption'
      | 'earnings'
      | 'unlock'
    )[],
  };
  const visible = await sdk.calendar.events(q);
  expect(visible.items.map((r) => r.kind).sort()).toEqual(['suspension', 'unlock']);
  expect(visible.items.find((r) => r.kind === 'unlock')).toMatchObject({
    shares: 100,
    status: 'occurred',
  });
  const all = await sdk.calendar.events({ ...q, includeEstimated: true });
  expect(
    all.items
      .filter((r) => r.status === 'estimated')
      .map((r) => r.kind)
      .sort()
  ).toEqual(['earnings', 'resumption']);
});

it('matches fund reports by publication, converts units and does not reinterpret NAV as equity weight', async () => {
  const sdk = client();
  const fund = 'CN:FUND:000001';
  const html =
    '<h4>2025 年四季度 截止至 2025-12-31</h4><table><tr><th>股票代码</th><th>股票名称</th><th>占净值 比例</th><th>持股数（万股）</th><th>持仓市值（万元）</th></tr><tr><td>300308</td><td>中际旭创</td><td>4.57%</td><td>22</td><td>13,420.00</td></tr></table>';
  const load = vi.fn(() =>
    HttpResponse.text('var apidata={content:' + JSON.stringify(html) + ',arryear:[2025]};')
  );
  server.use(
    http.get('https://api.fund.eastmoney.com/f10/JJGG', () =>
      HttpResponse.json({
        TotalCount: 2,
        Data: [
          {
            FCODE: '000001',
            TITLE: '华夏成长证券投资基金2025年第4季度报告',
            PUBLISHDATEDesc: '2026-01-22',
            ID: 'AN001',
          },
          {
            FCODE: '000001',
            TITLE: '华夏成长证券投资基金2025年年度报告',
            PUBLISHDATEDesc: '2026-03-25',
            ID: 'AN002',
          },
        ],
      })
    ),
    http.get('https://fundf10.eastmoney.com/FundArchivesDatas.aspx', load)
  );
  const files = await sdk.holdings.filings(fund, {
    startDate: '2026-01-01',
    endDate: '2026-04-01',
  });
  expect(files.items.map((r) => r.form)).toEqual(['annual', 'quarterly']);
  const q = { periodEnd: '2025-12-31', holderIds: [fund] };
  expect(
    (await sdk.holdings.bySecurity('CN:300308', { ...q, asOf: '2026-01-21' })).items
  ).toHaveLength(0);
  expect(load).not.toHaveBeenCalled();
  const holdings = await sdk.holdings.bySecurity('CN:300308', { ...q, asOf: '2026-02-01' });
  expect(holdings.items[0]).toMatchObject({
    quantity: 220000,
    marketValue: 134200000,
    weightPct: 4.57,
    weightBasis: 'fund_nav',
    scope: 'top10',
  });
  const quarterly = await sdk.holdings.positions('CN:EM:000001:20251231:AN001');
  expect(quarterly.coverage.partial).toBe(true);
  expect(quarterly.coverage.issues).toContainEqual(
    expect.objectContaining({ code: 'limited_scope' })
  );
  expect(quarterly.items[0].scope).toBe('top10');
  const annual = await sdk.holdings.bySecurity('CN:300308', { ...q, asOf: '2026-04-01' });
  expect(annual.items[0].filingId).toBe('CN:EM:000001:20251231:AN002');
  await expect(sdk.holdings.positions('CN:EM:000001:20251231:other')).rejects.toThrow();
  await expect(sdk.holdings.positions('CN:EM:000001:20250331:AN001')).rejects.toThrow();
});
