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
it('respects the overseas switch and exposes only available fields', async () => {
  const sdk = client();
  const off = client({ overseas: false });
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
