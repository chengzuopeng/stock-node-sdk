import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { utils, write } from '@e965/xlsx';
import { StockNodeSDK } from '../../src/sdk';
import { server } from '../mocks/server';
const date = '2025-01-13';
const range = { startDate: date, endDate: date };
const clients: StockNodeSDK[] = [];
function client() {
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  for (const sdk of clients.splice(0)) await sdk.close();
});

function workbook(rows: (string | number)[][], bookType: 'xls' | 'xlsx' = 'xls') {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet(rows), 'Data');
  return new HttpResponse(write(book, { type: 'array', bookType }));
}

it('isolates SSE, SZSE and BSE symbols, preserves leading zeros and respects delisting boundaries', async () => {
  const sdk = client();
  server.use(
    http.get('https://query.sse.com.cn/sseQuery/commonQuery.do', ({ request }) => {
      const board = new URL(request.url).searchParams.get('STOCK_TYPE');
      return HttpResponse.json({
        result: [
          {
            A_STOCK_CODE: board === '8' ? '688001' : '600519',
            LIST_DATE: board === '8' ? '2019-07-22' : '2001-08-27',
            SEC_NAME_CN: '名称',
          },
        ],
        pageHelp: { total: 1, pageCount: 1 },
      });
    }),
    http.get('https://www.szse.cn/api/report/ShowReport', ({ request }) => {
      const query = new URL(request.url).searchParams;
      return query.get('CATALOGID') === '1110'
        ? workbook(
            [
              ['板块', 'A股代码', 'A股简称', 'A股上市日期'],
              ['主板', 1, '平安银行', '1991/4/3'],
            ],
            'xlsx'
          )
        : workbook(
            [
              ['证券代码', '证券简称', '上市日期', '终止上市日期'],
              ['000002', '示例', '2000-01-04', date],
            ],
            'xlsx'
          );
    }),
    http.post('https://www.bse.cn/nqxxController/nqxxCnzq.do', async ({ request }) => {
      const page = Number(new URLSearchParams(await request.text()).get('page'));
      return HttpResponse.text(
        'callback(' +
          JSON.stringify([
            {
              totalPages: 2,
              totalElements: 2,
              content: [{ xxzqdm: '92000' + page, xxzqjc: '示例', fxssrq: date }],
            },
          ]) +
          ');'
      );
    })
  );
  expect((await sdk.reference.securities({ status: 'listed' })).map((r) => r.symbol)).toEqual([
    '000001.SZ',
    '600519.SH',
    '688001.SH',
    '920000.BJ',
    '920001.BJ',
  ]);
  expect(
    (
      await sdk.reference.securities({ exchange: 'SSE', status: 'listed', activeOn: '2008-01-02' })
    ).map((r) => r.code)
  ).toEqual(['600519']);
  expect(
    await sdk.reference.securities({ exchange: 'SZSE', status: 'delisted', activeOn: date })
  ).toEqual([]);
  await expect(
    sdk.reference.securities({ exchange: 'BSE', status: 'delisted' })
  ).rejects.toMatchObject({ details: { reason: 'unsupported' } });
});
it('refuses a broken exchange export or an empty HTML response masquerading as XLSX', async () => {
  server.use(
    http.get('https://www.szse.cn/api/report/ShowReport', () => HttpResponse.html('unavailable'))
  );
  await expect(
    client().reference.securities({ exchange: 'SZSE', status: 'listed' })
  ).rejects.toThrow();
});

it('accepts only an exact post-close snapshot in yuan and shares, never a stale or mixed day', async () => {
  const sdk = client();
  const row = {
    f12: '600519',
    f13: 1,
    f2: 10,
    f17: 9,
    f15: 11,
    f16: 8,
    f5: 123,
    f6: 100000,
    f9: 12,
    f115: 14.5,
    f20: 123456789,
    f21: 120000000,
    f124: Date.parse(date + 'T15:00:00+08:00') / 1000,
  };
  const diff = [row];
  server.use(
    http.get('https://*.eastmoney.com/api/qt/clist/get', () =>
      HttpResponse.json({ data: { total: diff.length, diff } })
    )
  );
  const q = { tradeDate: date, exchange: 'SSE' } as const;
  expect(await sdk.batch.cnDaily(q)).toMatchObject([
    { symbol: '600519.SH', volume: 12300, amount: 100000, peTtm: 14.5, totalMarketCap: 123456789 },
  ]);
  expect((await sdk.batch.cnDaily({ ...q, includeValuation: false }))[0].peTtm).toBeNull();
  await expect(sdk.batch.cnDaily({ ...q, tradeDate: '2024-11-29' })).rejects.toThrow();
  diff.push({ ...row, f12: '600000', f124: row.f124 - 60 });
  await expect(sdk.batch.cnDaily(q)).rejects.toThrow();
  diff[1].f124 -= 86400;
  await expect(sdk.batch.cnDaily(q)).rejects.toThrow();
});

it('joins the previous factor to actual unadjusted trading dates without filling suspensions or executing JS', async () => {
  const sdk = client();
  const history = vi.fn(async (_: { options: { adjust: string } }) =>
    [date, '2025-01-16'].map((d) => ({ date: d, code: '600519' }))
  );
  sdk.registerAdapter({
    id: 'eastmoney:kline.cn.history',
    capability: 'kline.cn.history',
    providedFields: new Set(['date']),
    provider: 'eastmoney',
    priority: 1,
    supports: () => true,
    fetch: history,
  });
  let source =
    'var sh600519hfq={"data":[{"d":"2025-01-15","f":"7.5"},{"d":"2001-08-27","f":"1"}]};';
  server.use(
    http.get('https://finance.sina.com.cn/realstock/company/sh600519/hfq.js', () =>
      HttpResponse.text(source)
    )
  );
  const load = () =>
    sdk.corporate.adjustmentFactors('600519', { startDate: date, endDate: '2025-01-16' });
  expect(await load()).toMatchObject([
    { tradeDate: date, factor: 1 },
    { tradeDate: '2025-01-16', factor: 7.5 },
  ]);
  expect(history.mock.calls[0][0].options.adjust).toBe('');
  source = 'var f={"data":[{"d":"2025-01-15","f":"1"}]}';
  await expect(load()).rejects.toThrow();
  source += ';globalThis.injected=true';
  await expect(load()).rejects.toThrow();
  expect(globalThis).not.toHaveProperty('injected');
});

it('checks the full CSI weight file before pagination, never projecting a later file backwards', async () => {
  const rows = Array.from({ length: 300 }, (_, i) => [
    '20250113',
    '000300',
    '沪深300',
    '',
    String(600001 + i),
    '',
    '',
    '上海证券交易所',
    '',
    1 / 3,
  ]);
  let membershipDate = '20250113';
  const cols = [
    '日期',
    '指数代码',
    '指数名称',
    '英文',
    '成分券代码',
    '名称',
    '英文',
    '交易所',
    '英文',
    '权重',
  ];
  server.use(
    http.get(
      'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/closeweight/000300closeweight.xls',
      () => workbook([cols, ...rows])
    ),
    http.get(
      'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/cons/000300cons.xls',
      () => workbook([cols.slice(0, 9), ...rows.map((r) => [membershipDate, ...r.slice(1, 9)])])
    )
  );
  const sdk = client();
  const page = await sdk.indices.constituents('CN:CSI:000300', {
    on: date,
    weights: 'required',
    pageSize: 100,
  });
  expect(page.coverage).toMatchObject({
    expected: 300,
    observed: 300,
    returned: 100,
    partial: false,
    hasNext: true,
  });
  expect(page.items[0].weightPct).toBeCloseTo(1 / 3);
  const omitted = await sdk.indices.constituents('CN:CSI:000300', { on: date, weights: 'omit' });
  expect(omitted.items[0].weightPct).toBeNull();
  membershipDate = '20250114';
  const next = await sdk.indices.constituents('CN:CSI:000300', { on: '2025-01-14' });
  expect(next.items[0]).toMatchObject({
    snapshotDate: '2025-01-14',
    weightPct: null,
    weightDate: null,
  });
  await expect(
    sdk.indices.constituents('CN:CSI:000300', { on: '2025-01-14', weights: 'required' })
  ).rejects.toThrow();
  const get = () => sdk.reference.indexWeights('000300.SH', range);
  expect((await get())[0]).toMatchObject({
    symbol: '600001.SH',
    tradeDate: date,
    source: 'csindex',
  });
  await expect(
    sdk.reference.indexWeights('000300.SH', { startDate: '2024-11-01', endDate: '2024-11-30' })
  ).rejects.toThrow();
  rows[0][9] = 10;
  await expect(get()).rejects.toThrow();
  rows[0][9] = 1 / 3;
  rows[0][4] = rows[1][4];
  await expect(get()).rejects.toThrow();
  rows.pop();
  await expect(get()).rejects.toThrow();
});

it('retains multiple share classes and rejects incomplete S&P lists and historical weights', async () => {
  const symbols = Array.from(
    { length: 500 },
    (_, i) => 'S' + i + ',"A, Inc.",' + (10000 + i) + ',2020-01-01'
  );
  symbols.push('S0.B,"A, Inc.",10000,2020-01-01');
  server.use(
    http.get(
      'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv',
      () => HttpResponse.text('Symbol,Security,CIK,Date added\n' + symbols.join('\n'))
    )
  );
  const sdk = client();
  const id = 'US:SPDJI:SPX';
  const data = await sdk.indices.constituents(id);
  expect(data.coverage.observed).toBe(501);
  expect(data.items[0]).toMatchObject({ weightPct: null, includedOn: '2020-01-01' });
  await expect(sdk.indices.constituents(id, { on: date, asOf: date })).rejects.toThrow();
  await expect(sdk.indices.constituents(id, { weights: 'required' })).rejects.toThrow();
  symbols.shift();
  symbols.shift();
  await expect(sdk.indices.constituents(id)).rejects.toThrow();
});
it('reports only documented S&P changes and marks selected history incomplete', async () => {
  server.use(
    http.get('https://en.wikipedia.org/wiki/List_of_S%26P_500_companies', () =>
      HttpResponse.html(
        '<table id="changes"><tr><th>Date</th><th>Added</th><th>Removed</th></tr><tr><th>Ticker</th></tr>' +
          '<tr><td rowspan="2">January 13, 2025</td><td>AA</td><td>Name</td><td>BB</td><td>Old</td><td>Event<sup>1</sup></td></tr>' +
          '<tr><td>CC</td><td>Name</td><td>DD</td><td>Old</td><td>Event</td></tr></table>'
      )
    )
  );
  const sdk = client();
  const result = await sdk.indices.changes('US:SPDJI:SPX', range);
  expect(result.items).toMatchObject([
    { effectiveDate: date, added: ['AA'], removed: ['BB'] },
    { added: ['CC'], removed: ['DD'] },
  ]);
  expect(result.coverage.partial).toBe(true);
  await expect(sdk.indices.changes('US:SPDJI:SPX', { ...range, asOf: date })).rejects.toThrow();
});

it('compares two dated Shenzhen workbooks without inventing an announcement date', async () => {
  const sdk = client();
  const data = ['2025-01-13', '2025-01-17'].flatMap((date, offset) =>
    Array.from({ length: 500 }, (_, i) => [date, String(1 + i + offset).padStart(6, '0'), 0.2])
  );
  server.use(
    http.get('https://www.cnindex.com.cn/sample-detail/download-history', () =>
      workbook([['日期', '样本代码', '权重（%）'], ...data], 'xlsx')
    )
  );
  expect(
    sdk.capabilities.check('reference.indexWeights', { indexId: 'CN:CNI:399001' }).providers
  ).toEqual(['cnindex']);
  const bounds = { startDate: date, endDate: '2025-01-17' };
  const weights = await sdk.reference.indexWeights('399001', bounds);
  expect(weights).toHaveLength(1000);
  expect(weights[0]).toMatchObject({ symbol: '000001.SZ', weight: 0.2, source: 'cnindex' });
  const changes = await sdk.indices.changes('CN:CNI:399001', { ...bounds, mode: 'observed' });
  expect(changes.items).toMatchObject([
    {
      added: ['000501.SZ'],
      removed: ['000001.SZ'],
      from: date,
      to: bounds.endDate,
      effectiveDate: null,
    },
  ]);
});

it.each([
  ['000510', 'A500', 500],
  ['000688', 'STAR 50', 50],
] as const)(
  'discovers %s and joins its published percentage weights by mainland symbol',
  async (code, query, count) => {
    const sdk = client();
    const id = 'CN:CSI:' + code;
    const list = await sdk.indices.list({ market: 'CN', query });
    expect(list.items.map((row) => row.indexId)).toEqual([id]);
    for (const capability of ['reference.indexWeights', 'indices.constituents']) {
      expect(sdk.capabilities.check(capability, { indexId: id }).providers).toEqual(['csindex']);
    }
    const rows = Array.from({ length: count }, (_, i) => [
      '20250113',
      code,
      '',
      '',
      String((count === 50 ? 688001 : 600001) + i),
      '',
      '',
      '',
      '',
      100 / count,
    ]);
    server.use(
      http.get(
        'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/closeweight/' +
          code +
          'closeweight.xls',
        () => workbook([Array(10).fill('Header'), ...rows])
      )
    );
    const members = await sdk.indices.constituents(id, { on: date, weights: 'required' });
    expect(members.coverage).toMatchObject({ expected: count, observed: count });
    const weights = await sdk.reference.indexWeights(code + '.CSI', range);
    expect(weights).toHaveLength(count);
    expect(weights[0]).toMatchObject({
      index: code + '.CSI',
      weight: members.items[0].weightPct,
      symbol: members.items[0].nativeSecurityId,
      tradeDate: date,
    });
    rows[0][9] = 100 / count + 'invalid';
    await expect(sdk.reference.indexWeights(code, range)).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
    });
    rows[0][9] = 100 / count;
    rows[0][1] = '000300';
    await expect(sdk.indices.constituents(id, { on: date, weights: 'required' })).rejects.toThrow();
  }
);

it('uses the dated CSI member list for optional weights when the weight file is missing', async () => {
  const sdk = client();
  const id = 'CN:CSI:000688';
  const base = 'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/';
  const rows = Array.from({ length: 50 }, (_, i) => [
    '20250113',
    '000688',
    '',
    '',
    String(688001 + i),
    '',
    '',
    '',
    '',
  ]);
  const members = vi.fn(() => workbook([Array(9).fill('Header'), ...rows]));
  server.use(
    http.get(
      base + 'closeweight/000688closeweight.xls',
      () => new HttpResponse(null, { status: 404 })
    ),
    http.get(base + 'cons/000688cons.xls', members)
  );
  await expect(sdk.indices.constituents(id, { on: date, weights: 'required' })).rejects.toThrow();
  expect(members).not.toHaveBeenCalled();
  const page = await sdk.indices.constituents(id, { on: date });
  expect(page.items).toHaveLength(50);
  expect(page.items[0]).toMatchObject({ snapshotDate: date, weightPct: null, weightDate: null });
  await expect(sdk.indices.constituents(id, { on: '2025-01-10' })).rejects.toThrow();
});
