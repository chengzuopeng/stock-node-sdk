import { http, HttpResponse } from 'msw';
import { afterEach, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { server } from '../mocks/server';

const clients: StockNodeSDK[] = [];
function client() {
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  for (const sdk of clients.splice(0)) await sdk.close();
});
const dates = { startDate: '2024-10-01', endDate: '2024-12-31' };

it('keeps the exchange when checking mainland issuer identity before any lookup', async () => {
  const sdk = client();
  for (const symbol of ['000001.SH', 'sh000001', '600519.SZ', '510300.SH']) {
    expect(sdk.capabilities.check('company.disclosures', { symbol }).available).toBe(false);
    await expect(sdk.company.disclosures(symbol, dates)).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  }
  expect(sdk.capabilities.check('company.disclosures', { symbol: '000001.SZ' }).providers).toEqual([
    'cninfo',
  ]);
});

it('does not offer disclosure fields that are always null for the selected market', async () => {
  const sdk = client();
  for (const [symbol, field] of [
    ['600519', 'timestamp'],
    ['600519', 'category'],
    ['AAPL', 'timestamp'],
  ]) {
    const route = { requiredFields: [field] };
    expect(sdk.capabilities.check('company.disclosures', { ...route, symbol }).available).toBe(
      false
    );
    await expect(sdk.company.disclosures(symbol, dates, route)).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  }
  expect(
    sdk.capabilities.check('company.disclosures', {
      symbol: 'HK:00700',
      requiredFields: ['timestamp'],
    }).providers
  ).toEqual(['hkexnews']);
});

it('distinguishes an explicit empty CNINFO result from a missing announcement table', async () => {
  const sdk = client();
  const url = 'https://www.cninfo.com.cn/new/hisAnnouncement/query';
  server.use(
    http.get('https://www.cninfo.com.cn/new/data/szse_stock.json', () =>
      HttpResponse.json({ stockList: [{ code: '000001', orgId: 'bank' }] })
    ),
    http.post(url, () => HttpResponse.json({ totalAnnouncement: 0, announcements: null }))
  );
  await expect(sdk.company.disclosures('000001.SZ', dates)).resolves.toEqual([]);
  server.use(
    http.post(url, () => HttpResponse.json({ totalAnnouncement: 1, announcements: null }))
  );
  await expect(sdk.company.disclosures('000001.SZ', dates)).rejects.toThrow();
});

it('sends the inclusive CNINFO date window and keeps only the issuer’s published dates', async () => {
  const sdk = client();
  expect(sdk.capabilities.check('company.disclosures', { symbol: '600519' }).providers).toEqual([
    'cninfo',
  ]);
  let sent: URLSearchParams | undefined;
  const item = {
    secCode: '600519',
    secName: 'Company',
    announcementId: 1,
    announcementTitle: '<em>报告</em>',
    announcementTime: Date.parse('2024-09-30T16:00:00Z'),
    adjunctUrl: 'finalpage/sample.pdf',
  };
  server.use(
    http.get('https://www.cninfo.com.cn/new/data/szse_stock.json', () =>
      HttpResponse.json({ stockList: [{ code: '600519', orgId: 'test' }] })
    ),
    http.post('https://www.cninfo.com.cn/new/hisAnnouncement/query', async ({ request }) => {
      sent = new URLSearchParams(await request.text());
      return HttpResponse.json({
        announcements: [
          item,
          { ...item, secCode: '000001' },
          { ...item, announcementTime: item.announcementTime - 86400000 },
        ],
      });
    })
  );
  const rows = await sdk.company.disclosures('CN:600519', { ...dates, keyword: '报告' });
  expect(Object.fromEntries(sent!)).toMatchObject({
    stock: '600519,test',
    seDate: '2024-10-01~2024-12-31',
    searchkey: '报告',
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    code: '600519',
    market: 'CN',
    publishedDate: '2024-10-01',
    timestamp: null,
    timePrecision: 'date',
    title: '报告',
    url: 'https://static.cninfo.com.cn/finalpage/sample.pdf',
  });
});

it('uses the exact HKEX issuer including multi-counter announcements and minute precision', async () => {
  const sdk = client();
  let params: URLSearchParams | undefined;
  expect(sdk.capabilities.describe('company.disclosures', { symbol: '00700' }).market).toBe('HK');
  server.use(
    http.get('https://www1.hkexnews.hk/search/prefix.do', () =>
      HttpResponse.text(
        'callback({"stockInfo":[{"code":"80700","stockId":123},{"code":"00700","stockId":456}]});'
      )
    ),
    http.get('https://www1.hkexnews.hk/search/titleSearchServlet.do', ({ request }) => {
      params = new URL(request.url).searchParams;
      return HttpResponse.json({
        result: JSON.stringify([
          {
            NEWS_ID: '12',
            STOCK_CODE: '80700<br/>00700',
            STOCK_NAME: 'Other<br/>Tencent',
            TITLE: 'Report',
            DATE_TIME: '31/12/2024 17:15',
            FILE_LINK: '/listedco/report.pdf',
          },
        ]),
      });
    })
  );
  const [row] = await sdk.company.disclosures('HK:00700', dates);
  expect(Object.fromEntries(params!)).toMatchObject({
    stockId: '456',
    fromDate: '20241001',
    toDate: '20241231',
  });
  expect(row).toMatchObject({
    code: '00700',
    name: 'Tencent',
    publishedDate: '2024-12-31',
    timePrecision: 'minute',
    timestamp: Date.parse('2024-12-31T09:15:00Z'),
    source: 'hkexnews',
  });
});

it('reads only matching SEC archive pages, deduplicates accessions and filters before pagination', async () => {
  const sdk = client();
  const file = 'CIK0000320193-submissions-001.json';
  const archive = { name: file, filingFrom: '2023-01-01', filingTo: '2024-11-01' };
  const page = {
    form: ['10-K'],
    filingDate: ['2024-11-01'],
    accessionNumber: ['0000320193-24-000123'],
    primaryDocument: ['aapl-20240928.htm'],
  };
  let hits = 0;
  server.use(
    http.get('https://www.sec.gov/files/company_tickers.json', () =>
      HttpResponse.json({ '0': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' } })
    ),
    http.get('https://data.sec.gov/submissions/CIK0000320193.json', () =>
      HttpResponse.json({
        cik: '0000320193',
        filings: {
          recent: {
            form: ['8-K', '10-K'],
            filingDate: ['2024-11-15', '2024-11-01'],
            accessionNumber: ['0000320193-24-000130', page.accessionNumber[0]],
            primaryDocument: ['event.htm', 'aapl-20240928.htm'],
          },
          files: [archive, { ...archive, name: 'older.json', filingTo: '2022-01-01' }],
        },
      })
    ),
    http.get('https://data.sec.gov/submissions/' + file, () => {
      hits++;
      return HttpResponse.json(page);
    })
  );
  const rows = await sdk.company.disclosures('AAPL', { ...dates, keyword: '10-k' });
  expect(hits).toBe(1);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    market: 'US',
    code: 'AAPL',
    category: '10-K',
    publishedDate: '2024-11-01',
    timestamp: null,
    url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm',
  });
  expect(
    (await sdk.company.disclosures('AAPL', { ...dates, page: 2, pageSize: 1 }))[0]?.category
  ).toBe('10-K');
});

it('does not substitute the requested HK issuer or a generated SEC accession for missing identifiers', async () => {
  const sdk = client();
  server.use(
    http.get('https://www1.hkexnews.hk/search/prefix.do', () =>
      HttpResponse.text('callback({"stockInfo":[{"code":"00700","stockId":456}]});')
    ),
    http.get('https://www1.hkexnews.hk/search/titleSearchServlet.do', () =>
      HttpResponse.json({
        result: JSON.stringify([{ NEWS_ID: '12', TITLE: 'Report', DATE_TIME: '31/12/2024 17:15' }]),
      })
    ),
    http.get('https://www.sec.gov/files/company_tickers.json', () =>
      HttpResponse.json({ '0': { cik_str: 320193, ticker: 'AAPL' } })
    ),
    http.get('https://data.sec.gov/submissions/CIK0000320193.json', () =>
      HttpResponse.json({
        filings: {
          recent: {
            form: ['10-K'],
            filingDate: ['2024-11-01'],
            accessionNumber: [''],
          },
        },
      })
    )
  );
  await expect(sdk.company.disclosures('00700', dates)).rejects.toThrow('Missing HKEXnews issuer');
  await expect(sdk.company.disclosures('AAPL', dates)).rejects.toThrow('Invalid SEC accession');
});

const url = 'https://www3.hkexnews.hk/sdw/search/searchsdw.aspx';
const form =
  '<input name="__VIEWSTATE" value="a+b=="><input name="__VIEWSTATEGENERATOR" value="demo"><input name="today" value="20261231">';
function participant(id: string, shares: string, pct = '3.00%') {
  const cell = (key: string, value: string) =>
    '<td class="col-' +
    key +
    ' text-right"><div class="mobile-list-heading">Label</div><div class="mobile-list-body">' +
    value +
    '</div></td>';
  return (
    '<tr>' +
    cell('participant-id', id) +
    cell('participant-name', 'A &amp; B') +
    cell('address', 'example') +
    cell('shareholding', shares) +
    cell('shareholding-percent', pct) +
    '</tr>'
  );
}
function page(date: string, rows: string) {
  return (
    '<input name="txtStockCode" value="00700"><input name="txtShareholdingDate" value="' +
    date +
    '"><table>' +
    rows +
    '</table>'
  );
}

it('compares HKEX dates by ID while retaining missing observations and anonymous rows', async () => {
  const sdk = client();
  const forms: Record<string, string>[] = [];
  server.use(
    http.get(url, () => HttpResponse.text(form)),
    http.post(url, async ({ request }) => {
      const q = Object.fromEntries(new URLSearchParams(await request.text()));
      forms.push(q);
      const rows =
        q.txtShareholdingDate === '2026/12/30'
          ? participant('C00010', '1,050') +
            participant('C00012', '500') +
            participant('', '20', '&lt;0.01%')
          : participant('C00010', '1,100') + participant('C00011', '250') + participant('', '10');
      return HttpResponse.text(page(q.txtShareholdingDate, rows));
    })
  );
  const rows = await sdk.holdings.ccass('00700', { date: '2026-12-30', compareDate: '2026-12-29' });
  expect(forms).toHaveLength(2);
  expect(forms[0]).toMatchObject({
    txtStockCode: '00700',
    txtShareholdingDate: '2026/12/30',
    __EVENTTARGET: 'btnSearch',
    __VIEWSTATE: 'a+b==',
  });
  expect(rows).toHaveLength(4);
  expect(rows[0]).toMatchObject({
    participantId: 'C00010',
    participantName: 'A & B',
    shares: 1050,
    percent: 3,
    previousShares: 1100,
    changeShares: -50,
  });
  expect(rows[1]).toMatchObject({
    participantId: 'C00012',
    previousShares: null,
    changeShares: null,
  });
  expect(rows[2]).toMatchObject({ participantId: null, percent: null, changeShares: null });
  expect(rows[3]).toMatchObject({
    participantId: 'C00011',
    previousShares: 250,
    shares: null,
    changeShares: null,
  });
  expect(
    await sdk.holdings.ccass('HK:00700', { date: '2026-12-30', participantId: 'c00010' })
  ).toHaveLength(1);
});

it('rejects a different CCASS holding date and invalid query ranges', async () => {
  const sdk = client();
  server.use(
    http.get(url, () => HttpResponse.text(form)),
    http.post(url, () => HttpResponse.text(page('2026/12/29', participant('C00010', '100'))))
  );
  await expect(sdk.holdings.ccass('00700', { date: '2026-12-30' })).rejects.toThrow();
  await expect(
    sdk.holdings.ccass('00700', { date: '2026-12-30', compareDate: '2026-12-31' })
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  await expect(sdk.company.disclosures('600519', { ...dates, pageSize: 51 })).rejects.toMatchObject(
    { code: 'INVALID_ARGUMENT' }
  );
  await expect(
    sdk.company.disclosures('600519', { ...dates, startDate: '2020-01-01' })
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
});

it('uses the HKEX stock directory when prefix suggestions contain only another issuer', async () => {
  let selected = '';
  server.use(
    http.get('https://www1.hkexnews.hk/search/prefix.do', () =>
      HttpResponse.text('callback({"stockInfo":[{"code":"00701","stockId":123}]});')
    ),
    http.get('https://www1.hkexnews.hk/ncms/script/eds/activestock_sehk_e.json', () =>
      HttpResponse.json([{ c: '00700', i: 987 }])
    ),
    http.get('https://www1.hkexnews.hk/search/titleSearchServlet.do', ({ request }) => {
      selected = new URL(request.url).searchParams.get('stockId')!;
      return HttpResponse.json({ result: '[]' });
    })
  );
  await client().company.disclosures('00700', dates);
  expect(selected).toBe('987');
});
