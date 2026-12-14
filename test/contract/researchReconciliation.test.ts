import { afterEach, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { StockNodeSDK } from '../../src';

// Compact, offline reproductions. The independent, unmocked checks live in
// integration/research.int.test.ts. Do not conflate either with provider access.
const em = { source: 'eastmoney' };
const f10 = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';
const clients: StockNodeSDK[] = [];
function sdk() {
  const instance = new StockNodeSDK({ retry: { maxRetries: 0 } });
  clients.push(instance);
  return instance;
}
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
});
const reply = (data: object[]) =>
  HttpResponse.json({ success: true, code: 0, result: { pages: 1, count: data.length, data } });
const tencent = { SECURITY_CODE: '00700', SECUCODE: '00700.HK' };
const fy = { ...tencent, REPORT_DATE: '2024-12-31 00:00:00' };
const summary = {
  ...fy,
  START_DATE: '2024-01-01 00:00:00',
  CURRENCY: '人民币',
  ACCOUNT_STANDARD: 'HKFRS',
};

it('keeps the two HK F10 issuer and listing records separate and rejects other securities', async () => {
  const requested: string[] = [];
  server.use(
    http.get(f10, ({ request }) => {
      const q = new URL(request.url).searchParams;
      expect(q.get('filter')).toBe('(SECUCODE="00700.HK")');
      expect(q.get('source')).toBe('F10');
      const report = q.get('reportName')!;
      requested.push(report);
      if (report === 'RPT_HKF10_INFO_ORGPROFILE')
        return reply([
          { ...tencent, SECUCODE: '00700.SH', ORG_NAME: 'wrong security' },
          {
            ...tencent,
            ORG_NAME: '腾讯控股有限公司',
            BELONG_INDUSTRY: '软件服务',
            FOUND_DATE: '1998-11-11',
          },
        ]);
      expect(report).toBe('RPT_HKF10_INFO_SECURITYINFO');
      return reply([
        { ...tencent, SECURITY_NAME_ABBR: '腾讯控股', LISTING_DATE: '2004-06-16 00:00:00' },
      ]);
    })
  );
  const result = await sdk().company.profile('HK:00700', { sections: ['industry', 'identity'] }, em);
  expect(requested).toEqual(['RPT_HKF10_INFO_ORGPROFILE', 'RPT_HKF10_INFO_SECURITYINFO']);
  expect(result.item).toMatchObject({
    legalName: '腾讯控股有限公司',
    shortName: '腾讯控股',
    listingDate: '2004-06-16',
    industry: [{ name: '软件服务' }],
  });
  expect(result.item!.fieldEvidence.listingDate).not.toEqual(result.item!.fieldEvidence.legalName);
  expect(result.evidence).toHaveLength(2);
});

it('queries the A-share F10 profile with the exchange-qualified code', async () => {
  server.use(
    http.get(f10, ({ request }) => {
      const q = new URL(request.url).searchParams;
      expect(q.get('filter')).toBe('(SECUCODE="600519.SH")');
      expect(q.get('source')).toBe('HSF10');
      expect(q.get('reportName')).toBe('RPT_F10_ORG_BASICINFO');
      return reply([
        {
          SECUCODE: '600519.SH',
          SECURITY_CODE: '600519',
          ORG_NAME: '贵州茅台酒股份有限公司',
          LISTING_DATE: '2001-08-27 00:00:00',
        },
      ]);
    })
  );
  const result = await sdk().company.profile('CN:600519', { sections: ['identity'] }, em);
  expect(result.item).toMatchObject({ legalName: '贵州茅台酒股份有限公司', listingDate: '2001-08-27' });
});

function hkReports(periods: object[]) {
  server.use(
    http.get(f10, ({ request }) => {
      const q = new URL(request.url).searchParams;
      expect(q.get('source')).toBe('F10');
      expect(q.get('filter')).toBe('(SECUCODE="00700.HK")');
      const report = q.get('reportName');
      if (report === 'RPT_CUSTOM_HKSK_APPFN_CASHFLOW_SUMMARY')
        return reply([{ ...tencent, REPORT_LIST: periods }]);
      const item = (STD_ITEM_NAME: string, AMOUNT: number) => ({ ...fy, STD_ITEM_NAME, AMOUNT });
      if (report === 'RPT_HKF10_FN_INCOME_PC')
        return reply([item('营业额', 660257000000), item('股东应占溢利', 194073000000)]);
      // Synthetic cash flow for the label check. Balance values in yuan from
      // Tencent 2024-12-31, Eastmoney RPT_HKF10_FN_BALANCE_PC.
      if (report === 'RPT_HKF10_FN_CASHFLOW_PC') return reply([item('经营业务现金净额', 125)]);
      expect(report).toBe('RPT_HKF10_FN_BALANCE_PC');
      return reply([
        item('总负债', 727099000000),
        item('总资产', 1780995000000),
        item('总权益', 1053896000000),
      ]);
    })
  );
}
it('joins HK statement rows to the matching reporting currency and interval without using quote currency', async () => {
  hkReports([
    { ...summary, REPORT_DATE: '2023-12-31', CURRENCY: '港元' },
    summary,
    { ...summary, SECURITY_CODE: '00001', CURRENCY: '美元' },
  ]);
  const result = await sdk().financial.metrics(
    'HK:00700',
    {
      period: 'annual',
      fields: ['revenue', 'operatingCashFlow', 'debtToAssetsPct', 'netIncomeToParent'],
      limit: 1,
    },
    em
  );
  expect(result.items[0]).toMatchObject({
    periodStart: '2024-01-01',
    periodEnd: '2024-12-31',
    currency: 'CNY',
    revenue: 660257000000,
    netIncomeToParent: 194073000000,
    operatingCashFlow: 125,
  });
  expect(result.items[0].debtToAssetsPct).toBeCloseTo(40.8254374661, 8);
});
it('does not calculate HK ratios from conflicting currencies', async () => {
  hkReports([summary, { ...summary, CURRENCY: 'HKD' }]);
  await expect(sdk().financial.metrics('HK:00700', { period: 'annual' }, em)).rejects.toMatchObject({
    code: 'UPSTREAM_ERROR',
  });
});

it('accepts the prefixed SEC information table namespace in 0001894188-23-000007', async () => {
  // Retain just the first row and adjust the cover control totals for this excerpt.
  const dir = 'https://www.sec.gov/Archives/edgar/data/1894188/000189418823000007/';
  server.use(
    http.get(dir + 'index.json', () =>
      HttpResponse.json({ directory: { item: [{ name: 'primary_doc.xml' }, { name: 'index.xml' }] } })
    ),
    http.get(dir + 'primary_doc.xml', () =>
      HttpResponse.text(`<edgarSubmission xmlns="http://www.sec.gov/edgar/thirteenffiler">
      <schemaVersion>X0202</schemaVersion><submissionType>13F-HR</submissionType>
      <cik>0001894188</cik><reportCalendarOrQuarter>09-30-2023</reportCalendarOrQuarter>
      <tableEntryTotal>1</tableEntryTotal><tableValueTotal>17479000</tableValueTotal>
    </edgarSubmission>`)
    ),
    http.get(dir + 'index.xml', () =>
      HttpResponse.text(`<ns1:informationTable xmlns:ns1="http://www.sec.gov/edgar/document/thirteenf/informationtable">
      <ns1:infoTable><ns1:nameOfIssuer>AMAZON COM INC</ns1:nameOfIssuer>
      <ns1:cusip>023135106</ns1:cusip><ns1:titleOfClass>COM</ns1:titleOfClass>
      <ns1:value>17479000</ns1:value><ns1:shrsOrPrnAmt>
      <ns1:sshPrnamt>137500</ns1:sshPrnamt><ns1:sshPrnamtType>SH</ns1:sshPrnamtType>
      </ns1:shrsOrPrnAmt></ns1:infoTable></ns1:informationTable>`)
    )
  );
  const response = await sdk().holdings.positions(
    'US:SEC:0001894188:0001894188-23-000007:primary_doc.xml',
    {},
    { source: 'sec' }
  );
  expect(response.items[0]).toMatchObject({
    name: 'AMAZON COM INC',
    periodEnd: '2023-09-30',
    quantity: 137500,
    quantityUnit: 'SH',
    marketValue: 17479000,
    currency: 'USD',
  });
});

it('checks the raw news hit count before discarding unlinked results', async () => {
  const row = {
    title: 'sample (600519.SH)',
    mediaName: '界面新闻',
    date: '2026-08-15 10:11:51',
    code: '202608153842377958',
    url: 'http://finance.eastmoney.com/a/202608153842377958.html',
  };
  const body = {
    code: 0,
    hitsTotal: 616,
    result: { cmsArticleWebOld: [row, { ...row, code: 'other', title: 'unrelated' }] },
  };
  server.use(
    http.get('https://search-api-web.eastmoney.com/search/jsonp', () =>
      HttpResponse.text('stockNews(' + JSON.stringify(body) + ')')
    )
  );
  const result = await sdk().news.stock(
    'CN:600519',
    { startDate: '2026-08-15', endDate: '2026-08-15' },
    em
  );
  expect(result.items).toHaveLength(1);
  expect(result.items[0]).toMatchObject({ publishedAt: '2026-08-15T02:11:51.000Z', url: row.url });
  expect(result.coverage).toMatchObject({ partial: true, truncated: true, hasNext: null });
  expect(result.coverage.issues).toContainEqual(expect.objectContaining({ code: 'page_gap' }));
  expect(result.nextPageToken).toBeNull();
});
