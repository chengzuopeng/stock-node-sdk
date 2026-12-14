import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '../mocks/server';
import { StockNodeSDK, type StockNodeSDKOptions } from '../../src';
const clients: StockNodeSDK[] = [];
const client = (options: StockNodeSDKOptions = {}) => {
  const c = new StockNodeSDK({ retry: { maxRetries: 0 }, ...options });
  clients.push(c);
  return c;
};
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
});
const range = { startDate: '2025-01-13', endDate: '2025-01-13' };
it('reads a single-security Tushare interval, scales market cap and preserves negative denominator gaps', async () => {
  const sdk = client({ tushare: { token: 'fixture-token' } });
  const calls: string[] = [];
  server.use(
    http.post('https://api.tushare.pro/', async ({ request }) => {
      const req = (await request.json()) as any;
      calls.push(req.api_name);
      expect(req.params).toEqual({ ts_code: '600519.SH', start_date: '20250113', end_date: '20250113' });
      return HttpResponse.json({
        code: 0,
        data: { fields: req.fields.split(','), items: [['600519.SH', '20250113', -1, 1.2, 3, 54321]] },
      });
    })
  );
  const res = await sdk.withQuality(() => sdk.valuation.history('CN:600519', range));
  expect(calls).toEqual(['daily_basic']);
  expect(res.data.items[0]).toMatchObject({
    marketCap: 543210000,
    pb: 1.2,
    peTTM: null,
    psTTM: 3,
    currency: 'CNY',
  });
  expect(res.meta.status).toBe('partial');
  expect(JSON.stringify(res)).not.toContain('fixture-token');
});
it('keeps FMP credentials out of evidence and handles the overseas switch and capability probes', async () => {
  let count = 0;
  server.use(
    http.get('https://financialmodelingprep.com/stable/profile', ({ request }) => {
      count++;
      expect(new URL(request.url).searchParams.get('apikey')).toBe('fixture-fmp-key');
      return HttpResponse.json([
        {
          symbol: 'AAPL',
          companyName: 'Apple Inc',
          description: 'Company',
          website: 'https://example.org/?apikey=fixture-fmp-key',
        },
      ]);
    })
  );
  const sdk = client({ fmpApiKey: 'fixture-fmp-key' });
  const profile = await sdk.withQuality(() =>
    sdk.company.profile('US:AAPL', { sections: ['identity'] }, { source: 'fmp' })
  );
  expect(profile.data.item?.legalName).toBe('Apple Inc');
  expect(JSON.stringify(profile)).not.toContain('fixture-fmp-key');
  const off = client({ fmpApiKey: 'fixture-fmp-key', overseas: false });
  expect(off.capabilities.check('news.stock', { market: 'US' }).available).toBe(false);
  await expect(off.company.profile('US:AAPL', { sections: ['identity'] })).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  expect(
    sdk.capabilities.check('indices.constituents', { market: 'US', weights: 'required' }).available
  ).toBe(false);
  expect(
    sdk.capabilities.check('indices.constituents', { market: 'US', weights: 'optional' }).available
  ).toBe(true);
  expect(count).toBe(1);
});
it('extracts independent SEC earnings versions without mixing in another filing or taxonomy', async () => {
  const sdk = client();
  const fact = {
    accn: 'a1',
    start: '2024-01-01',
    end: '2024-12-31',
    filed: '2025-02-20',
    form: '10-K',
    val: 150,
  };
  server.use(
    http.get('https://www.sec.gov/files/company_tickers.json', () =>
      HttpResponse.json({ 0: { cik_str: 123, ticker: 'ACME', title: 'ACME' } })
    ),
    http.get('https://data.sec.gov/api/xbrl/companyfacts/CIK0000000123.json', () =>
      HttpResponse.json({
        cik: 123,
        facts: {
          'us-gaap': {
            Revenues: {
              units: {
                USD: [
                  fact,
                  { ...fact, form: '10-K/A', filed: '2025-03-15', val: 160, accn: 'a2' },
                  { ...fact, start: '2024-10-01', val: 45 },
                ],
              },
            },
          },
        },
      })
    )
  );
  const query = (period: 'annual' | 'quarter', asOf: string) =>
    sdk.financial.metrics('US:ACME', { period, fields: ['revenue'], limit: 1, asOf });
  expect((await query('annual', '2025-03-01')).items[0].revenue).toBe(150);
  expect((await query('annual', '2025-04-01')).items[0].revenue).toBe(160);
  expect((await query('quarter', '2025-04-01')).items[0].revenue).toBe(45);
});
const manager = 'US:CIK:0000000123';
const accession = '0000000123-25-000001';
const filingId = 'US:SEC:0000000123:' + accession + ':primary_doc.xml';
const archive = 'https://www.sec.gov/Archives/edgar/data/123/000000012325000001/';
const table =
  '<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenfiler/informationtable"><infoTable><nameOfIssuer>Issuer</nameOfIssuer><titleOfClass>COM</titleOfClass><cusip>123456789</cusip><value>23</value><shrsOrPrnAmt><sshPrnamt>100</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt></infoTable></informationTable>';
function sec(version: string, xml = table) {
  server.use(
    http.get('https://data.sec.gov/submissions/CIK0000000123.json', () =>
      HttpResponse.json({
        cik: 123,
        filings: {
          recent: {
            form: ['13F-HR'],
            reportDate: ['2024-12-31'],
            filingDate: ['2025-02-14'],
            accessionNumber: [accession],
            primaryDocument: ['xslForm13F_X02/primary_doc.xml'],
          },
        },
      })
    ),
    http.get(archive + 'index.json', () =>
      HttpResponse.json({
        directory: { item: [{ name: 'primary_doc.xml' }, { name: 'positions.xml' }] },
      })
    ),
    http.get(archive + 'primary_doc.xml', () =>
      HttpResponse.text(
        '<edgarSubmission xmlns="http://www.sec.gov/edgar/thirteenffiler"><schemaVersion>' +
          version +
          '</schemaVersion><submissionType>13F-HR</submissionType><cik>0000000123</cik><periodOfReport>12-31-2024</periodOfReport><tableEntryTotal>1</tableEntryTotal><tableValueTotal>23</tableValueTotal></edgarSubmission>'
      )
    ),
    http.get(archive + 'positions.xml', () => HttpResponse.text(xml))
  );
}
it.each([
  ['X0202', 23],
  ['X0101', 23000],
  ['unknown', null],
])('retains SEC raw values and uses declared schema %s', async (version, amount) => {
  sec(String(version));
  const sdk = client();
  const reports = await sdk.holdings.filings(manager, {
    startDate: '2025-01-01',
    endDate: '2025-02-28',
  });
  expect(reports.items[0].filingId).toBe(filingId);
  const result = await sdk.holdings.positions(filingId);
  expect(result.items[0]).toMatchObject({
    quantity: 100,
    mappingStatus: 'unmapped',
    marketValue: amount,
    rawValue: '23',
  });
  expect(result.coverage.partial).toBe(amount === null);
});
it('uses the reporting period in an explicitly supplied security mapping', async () => {
  sec('X0202');
  const resolver = vi.fn(() => ({
    market: 'US',
    code: 'ACME',
    assetType: 'stock' as const,
    exchange: 'US',
  }));
  const sdk = client({ resolveHolding: resolver });
  const result = await sdk.holdings.bySecurity('US:ACME', {
    holderIds: [manager],
    periodEnd: '2024-12-31',
    asOf: '2025-03-01',
  });
  expect(resolver).toHaveBeenCalledWith('123456789', '2024-12-31', 'COM');
  expect(result.items[0]).toMatchObject({ holderId: manager, quantity: 100 });
  expect(result.coverage.partitions?.[manager]).toBe('ok');
});
it('rejects malformed XML instead of interpreting a missing information table as a zero holding', async () => {
  sec('X0202', '<informationTable></informationTable>');
  await expect(client().holdings.positions(filingId)).rejects.toThrow();
});
it('applies incremental and restatement amendments only after publication', async () => {
  const sdk = client(),
    periodEnd = '2024-12-31';
  const filings = ['2025-01-16', '2025-02-01', '2025-03-13'].map((publishedDate, version) => ({
    holderId: manager,
    periodEnd,
    version,
    publishedDate,
    form: version ? '13F-HR/A' : '13F-HR',
    scope: '13F',
    amendment: [undefined, 'additional', 'restatement'][version],
    filingId: 'US:fixture:' + version,
  }));
  const provider = 'fixture',
    base = { provider, priority: 1, supports: () => true, providedFields: new Set<string>() };
  sdk.registerAdapter({
    ...base,
    id: 'reports',
    capability: 'holdings.filings',
    fetch: async () => filings,
  });
  sdk.registerAdapter({
    ...base,
    id: 'positions',
    capability: 'holdings.positions',
    fetch: async ({ filingId }: { filingId: string }) => [
      {
        filingId,
        security: sdk.markets.resolve('US:ACME'),
        quantity: [100, 30, 90][Number(filingId.at(-1))],
      },
    ],
  });
  const get = async (asOf: string) =>
    (
      await sdk.holdings.bySecurity(
        'US:ACME',
        { periodEnd, holderIds: [manager], asOf },
        { source: provider }
      )
    ).items.map((r) => r.quantity);
  expect(await get('2025-01-31')).toEqual([100]);
  expect(await get('2025-02-28')).toEqual([100, 30]);
  expect(await get('2025-04-01')).toEqual([90]);
});
it('reads CN portfolio rows without promoting reported weights to percentages of NAV', async () => {
  const sdk = client({ tushare: { token: 'fixture' } });
  server.use(
    http.post('https://api.tushare.pro/', async ({ request }) => {
      const req = (await request.json()) as any;
      return HttpResponse.json({
        code: 0,
        data: {
          fields: req.fields.split(','),
          items: [['000001.OF', '20250422', '20250331', '600519.SH', 20000, 100, 7]],
        },
      });
    })
  );
  const res = await sdk.holdings.bySecurity('CN:600519', {
    periodEnd: '2025-03-31',
    holderIds: ['CN:FUND:000001'],
    asOf: '2025-05-01',
  });
  expect(res.items[0]).toMatchObject({
    scope: 'top10',
    quantity: 100,
    marketValue: 20000,
    weightBasis: 'fund_equity_value',
  });
});

it('reads a public single-stock valuation series and rejects hidden paging gaps', async () => {
  const sdk = client();
  let total = 1,
    pages = 1;
  server.use(
    http.get('https://datacenter-web.eastmoney.com/api/data/v1/get', ({ request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get('reportName')).toBe('RPT_VALUEANALYSIS_DET');
      expect(params.get('filter')).toContain('600519');
      return HttpResponse.json({
        result: {
          count: total,
          pages,
          data: [
            {
              SECURITY_CODE: '600519',
              TRADE_DATE: '2025-01-13 00:00:00',
              PE_TTM: 15,
              PB_MRQ: 3,
              PS_TTM: 5,
              TOTAL_MARKET_CAP: 1000000,
            },
          ],
        },
      });
    })
  );
  const read = () =>
    sdk.valuation.history('CN:600519', { ...range, basis: 'provider' }, { source: 'eastmoney' });
  expect((await read()).items[0]).toMatchObject({ peTTM: 15, pb: 3, psTTM: 5, marketCap: 1000000 });
  total = 2;
  await expect(read()).rejects.toThrow();
  // A repeated page can match the declared count exactly.
  pages = 2;
  await expect(read()).rejects.toMatchObject({ details: { reason: 'page_gap' } });
});
it('parses JSONP as text and drops keyword-only search results', async () => {
  const sdk = client();
  server.use(
    http.get('https://search-api-web.eastmoney.com/search/jsonp', () =>
      HttpResponse.text(
        'stockNews(' +
          JSON.stringify({
            result: {
              cmsArticleWebOld: [
                { title: '分红', mediaName: 'A', date: '2025-01-13 10:00:00', stockCode: '600519' },
                { title: 'unrelated', date: '2025-01-13' },
              ],
            },
          }) +
          ')'
      )
    )
  );
  const data = await sdk.news.stock('CN:600519', range);
  expect(data.items).toHaveLength(1);
  expect(data.items[0]).toMatchObject({ kind: 'dividend', publishedAt: '2025-01-13T02:00:00.000Z' });
});

it('checks the complete CSI membership snapshot and returns a page only after validating the full weight', async () => {
  const sdk = client({ tushare: { token: 'fixture' } });
  server.use(
    http.post('https://api.tushare.pro/', async ({ request }) => {
      const req = (await request.json()) as any;
      expect(req.api_name).toBe('index_weight');
      return HttpResponse.json({
        code: 0,
        data: {
          fields: req.fields.split(','),
          items: Array.from({ length: 300 }, (_, i) => [
            '000300.SH',
            600001 + i + '.SH',
            '20250113',
            1 / 3,
          ]),
        },
      });
    })
  );
  const result = await sdk.indices.constituents('CN:CSI:000300', {
    on: '2025-01-13',
    weights: 'required',
    pageSize: 100,
  });
  expect(result.coverage).toMatchObject({
    expected: 300,
    observed: 300,
    returned: 100,
    partial: false,
    hasNext: true,
  });
  expect(result.items[0].weightPct).toBeCloseTo(1 / 3);
});
it('reports missing opt-in providers and never calls disabled overseas routes', async () => {
  const sdk = client({ tushare: { token: '' }, fmpApiKey: '', overseas: false });
  await expect(sdk.holdings.filings('CN:FUND:000001', range)).rejects.toMatchObject({
    details: { reason: 'missing_credentials' },
  });
  await expect(sdk.holdings.filings(manager, range, { source: 'sec' })).rejects.toMatchObject({
    details: { reason: 'unsupported' },
  });
});
it('reads an authorized source of published S&P changes with no synthetic snapshot date', async () => {
  const sdk = client({ fmpApiKey: 'fixture-key' });
  server.use(
    http.get('https://financialmodelingprep.com/stable/historical-sp500-constituent', () =>
      HttpResponse.json([{ date: '2025-01-13', symbol: 'AA', removedTicker: 'BB' }])
    )
  );
  const { items } = await sdk.indices.changes('US:SPDJI:SPX', range);
  expect(items[0]).toMatchObject({ effectiveDate: '2025-01-13', added: ['AA'], removed: ['BB'] });
});
