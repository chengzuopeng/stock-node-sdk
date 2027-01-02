import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { server } from '../mocks/server';

const clients: StockNodeSDK[] = [];
function client(overseas = true) {
  const sdk = new StockNodeSDK({ overseas, retry: { maxRetries: 0 } });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  for (const sdk of clients.splice(0)) await sdk.close();
});
const sp = 'US:SPDJI:SPX';
const intervals = 'https://raw.githubusercontent.com/fja05680/sp500/master/*';
function fixture() {
  return [
    'ticker,company,start_date,end_date',
    ...Array.from({ length: 499 }, (_, i) => 'S' + i + ',"Firm, Inc.",1996-01-02,'),
    'A.A,"First ""A""",1996-01-02,2020-12-21',
    'B,Second,2020-12-21,2021-01-05',
    'A.A,Third,2021-01-05,',
  ];
}

it('reconstructs dated memberships, preserves separate issuers of a reused symbol and paginates one copy', async () => {
  const read = vi.fn(() => HttpResponse.text(fixture().join('\r\n')));
  server.use(http.get(intervals, read));
  const sdk = client();
  const first = await sdk.indices.constituents(sp, { on: '2020-12-18', weights: 'omit' });
  expect(first.coverage.observed).toBe(500);
  expect(first.items[0]).toMatchObject({
    nativeSecurityId: 'A.A',
    includedOn: undefined,
    weightPct: null,
  });
  expect(first.items[0]).not.toHaveProperty('excludedOn');
  const next = await sdk.indices.constituents(sp, {
    on: '2020-12-18',
    weights: 'omit',
    pageToken: first.nextPageToken!,
  });
  expect(next.items[0].nativeSecurityId).not.toBe('A.A');
  expect(read).toHaveBeenCalledTimes(1);
  const replacement = await sdk.indices.constituents(sp, { on: '2020-12-21' });
  expect(replacement.items[0]).toMatchObject({
    nativeSecurityId: 'B',
    includedOn: '2020-12-21',
    weightPct: null,
    lagDays: 0,
  });
  expect(replacement.evidence[0].url).toContain('fja05680/sp500');
  const reused = await sdk.indices.constituents(sp, {
    on: '2021-01-06',
    match: 'previous',
    maxLagDays: 1,
  });
  expect(reused.items[0]).toMatchObject({
    nativeSecurityId: 'A.A',
    includedOn: '2021-01-05',
    lagDays: 1,
  });
  const differences = await sdk.indices.changes(sp, {
    startDate: '2020-12-18',
    endDate: '2021-01-05',
    mode: 'observed',
  });
  expect(differences.items).toMatchObject([
    { from: '2020-12-18', to: '2020-12-21', effectiveDate: null, added: ['B'], removed: ['A.A'] },
    { from: '2020-12-21', to: '2021-01-05', effectiveDate: null, added: ['A.A'], removed: ['B'] },
  ]);
});

it('never projects beyond observed history or represents effective dates as announcement timestamps', async () => {
  const sdk = client();
  const read = vi.fn(() => HttpResponse.text(fixture().join('\n')));
  server.use(http.get(intervals, read));
  for (const options of [
    { on: '1996-01-01' },
    { on: '2000-01-01', asOf: '2000-01-01' },
    { on: '2000-01-01', weights: 'required' as const },
  ]) {
    expect(
      sdk.capabilities.check('indices.constituents', { indexId: sp, ...options }).available
    ).toBe(false);
    await expect(sdk.indices.constituents(sp, options)).rejects.toThrow();
  }
  expect(read).not.toHaveBeenCalled();
  await expect(sdk.indices.constituents(sp, { on: '2021-01-06' })).rejects.toThrow();
  await expect(
    sdk.indices.constituents(sp, { on: '2021-01-07', match: 'previous', maxLagDays: 1 })
  ).rejects.toThrow();
});

it.each(['overlap', 'incomplete', 'date', 'schema'])(
  'rejects %s in an interval file before serving any page',
  async (kind) => {
    const rows = fixture();
    if (kind === 'overlap') rows.push('S0,Test,2020-12-21,');
    if (kind === 'incomplete') rows.splice(1, 1);
    if (kind === 'date') rows.push('C,Test,2000-02-30,');
    if (kind === 'schema') rows[0] = 'ticker,company,end_date,start_date';
    server.use(http.get(intervals, () => HttpResponse.text(rows.join('\n'))));
    await expect(client().indices.constituents(sp, { on: '2000-01-01' })).rejects.toThrow();
  }
);

const em = 'https://fund.eastmoney.com/pingzhongdata/110022.js';
const qq = 'https://stockjs.finance.qq.com/fundUnitNavAll/data/year_all/110022.js';
const nav = ['20250102', '1.21', '1.53'];
const payload = (code: string, data: unknown) =>
  'var fundNavAllYearData = ' + JSON.stringify({ code, data }) + ';';

const firstDay = Date.parse('2025-01-02T00:00:00+08:00');
const nextDay = firstDay + 86400000;
function primaryNav(points: object[], cumulative: number[][] = []) {
  return HttpResponse.text(
    [
      'var fS_code = "110022";',
      'var fS_name = "Fixture";',
      'var Data_netWorthTrend = ' + JSON.stringify(points) + ';',
      'var Data_ACWorthTrend = ' + JSON.stringify(cumulative) + ';',
    ].join('\n')
  );
}

it('checks NAV history metadata once and required point fields on every Shanghai date', async () => {
  const sdk = client();
  const rows = [
    { x: nextDay, y: 1.23, equityReturn: 0.2 },
    { x: firstDay, y: 1.21, equityReturn: 0 },
  ];
  server.use(http.get(em, () => primaryNav(rows)));
  const get = () =>
    sdk.fund.navHistory('110022', {
      requiredFields: ['code', 'name', 'items', 'nav', 'date', 'dailyReturn'],
    });
  expect((await get()).items.map((p) => p.dailyReturn)).toEqual([0, 0.2]);
  rows[0].equityReturn = NaN;
  await expect(get()).rejects.toMatchObject({
    code: 'UPSTREAM_ERROR',
    details: {
      missingFields: ['dailyReturn'],
      rowIndex: 1,
    },
  });
});

it('uses a complete fallback series when one primary point lacks a required cumulative NAV', async () => {
  const sdk = client();
  server.use(
    http.get(em, () =>
      primaryNav(
        [
          { x: firstDay, y: 1.21 },
          { x: nextDay, y: 1.23 },
        ],
        [[firstDay, 1.53]]
      )
    ),
    http.get(qq, () => HttpResponse.text(payload('110022', [nav, ['20250103', '1.23', '1.55']])))
  );
  const r = await sdk.withMeta(() =>
    sdk.fund.navHistory('110022', { requiredFields: ['code', 'nav', 'accNav'] })
  );
  expect(r.trace?.selectedProvider).toBe('tencent');
  expect(r.data.items.map((p) => p.accNav)).toEqual([1.53, 1.55]);
});

it('rejects duplicate primary NAV days and recovers from malformed JSON on the preferred feed', async () => {
  const sdk = client();
  let stamp = firstDay;
  server.use(
    http.get(em, () =>
      primaryNav([
        { x: firstDay, y: 1.21 },
        { x: stamp, y: 1.23 },
      ])
    ),
    http.get(qq, () => HttpResponse.text('var fundNavAllYearData = {bad};'))
  );
  await expect(sdk.fund.navHistory('110022', { source: 'eastmoney' })).rejects.toMatchObject({
    code: 'UPSTREAM_ERROR',
  });
  stamp = nextDay;
  const result = await sdk.withMeta(() =>
    sdk.fund.navHistory('110022', { source: ['tencent', 'eastmoney'] })
  );
  expect(result.trace?.selectedProvider).toBe('eastmoney');
  expect(result.trace?.attempts[0]).toMatchObject({
    provider: 'tencent',
    status: 'failed',
    errorCode: 'UPSTREAM_ERROR',
  });
});
it.each(['error', 'empty', 'wrong code'])(
  'routes around an Eastmoney %s, returning the entire Tencent series and no invented returns',
  async (kind) => {
    const sdk = client();
    server.use(
      http.get(em, () =>
        kind === 'error'
          ? HttpResponse.error()
          : HttpResponse.text(
              kind === 'empty'
                ? 'var Data_netWorthTrend = [];'
                : 'var fS_code = "100000"; var Data_netWorthTrend = [{"x":1735747200000,"y":1}];'
            )
      ),
      http.get(qq, () =>
        HttpResponse.text(payload('jj110022', [['20250103', '1.23', '1.55'], nav]))
      )
    );
    const res = await sdk.withMeta(() => sdk.fund.navHistory('110022'));
    expect(res.trace?.selectedProvider).toBe('tencent');
    expect(res.data).toMatchObject({
      code: '110022',
      name: null,
      items: [
        {
          date: '2025-01-02',
          timestamp: Date.parse('2025-01-02T00:00:00+08:00'),
          nav: 1.21,
          accNav: 1.53,
          dailyReturn: null,
          unitMoney: '',
        },
        { date: '2025-01-03', nav: 1.23, accNav: 1.55 },
      ],
    });
  }
);

it('restricts NAV routing by code, market and source fields', async () => {
  const sdk = client(false);
  expect(
    sdk.capabilities.check('fund.navHistory', { symbol: '110022', requiredFields: ['dailyReturn'] })
      .providers
  ).toEqual(['eastmoney']);
  expect(sdk.capabilities.check('fund.navHistory', { market: 'US' }).available).toBe(false);
  expect(sdk.capabilities.check('fund.navHistory', { symbol: 'wrong' }).available).toBe(false);
  await expect(sdk.fund.navHistory('../110022')).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  await expect(
    sdk.fund.navHistory('110022', { source: 'tencent', requiredFields: ['dailyReturn'] })
  ).rejects.toThrow();
});
it('falls back on an invalid Eastmoney series shape instead of surfacing a TypeError', async () => {
  server.use(
    http.get(em, () => HttpResponse.text('var Data_netWorthTrend = {"error":true};')),
    http.get(qq, () => HttpResponse.text(payload('110022', [nav])))
  );
  const sdk = client();
  const r = await sdk.withMeta(() => sdk.fund.navHistory('110022'));
  expect(r.trace?.attempts[0].errorCode).toBe('UPSTREAM_ERROR');
  expect(r.trace?.selectedProvider).toBe('tencent');
});
it.each([
  payload('110023', [nav]),
  payload('110022', [nav, nav]),
  payload('110022', []),
  payload('110022', [['20250230', '1', '2']]),
  payload('110022', [['20250228', '1x', '2']]),
  payload('110022', [nav]) + 'globalThis.untrustedNav=true',
])('discards malformed NAV response %# without executing any code', async (body) => {
  server.use(http.get(qq, () => HttpResponse.text(body)));
  await expect(client().fund.navHistory('110022', { source: 'tencent' })).rejects.toThrow();
  expect(globalThis).not.toHaveProperty('untrustedNav');
});

const fx = 'https://api.frankfurter.dev/v2/rates';
const day = '2025-01-02';
const range = { startDate: day, endDate: '2025-01-03' };
const pair = { ...range, base: 'USD', quote: 'CNY' };
const leg = { date: day, base: 'EUR', quote: 'USD', rate: 1.0321 };

it.each([
  ['CURRENCY,CURRENCY_DENOM', 'JPY,EUR'],
  ['CURRENCY,CURRENCY_DENOM', 'USD,GBP'],
  ['CURRENCY,FREQ', 'USD,M'],
  ['CURRENCY,EXR_TYPE', 'USD,OTHER'],
  ['CURRENCY,CURRENCY_DENOM', '"USD"oops,EUR'],
])('rejects a mismatched or malformed ECB series (%s, %s) before crossing', async (header, row) => {
  server.use(
    http.get('https://data-api.ecb.europa.eu/service/data/EXR/*', () =>
      HttpResponse.text(header + ',TIME_PERIOD,OBS_VALUE\n' + row + ',2025-01-02,1.0321')
    )
  );
  await expect(
    client().macro.fx({ ...pair, base: 'EUR', quote: 'USD' }, { source: 'ecb' })
  ).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
});

it('never returns a non-finite FX cross rate when both legs are positive', async () => {
  server.use(
    http.get(fx, () =>
      HttpResponse.json([
        { ...leg, rate: 1e-310 },
        { ...leg, quote: 'CNY', rate: 7.53 },
      ])
    )
  );
  await expect(client().macro.fx(pair, { source: 'frankfurter' })).rejects.toMatchObject({
    code: 'UPSTREAM_ERROR',
  });
});
it.each(['unavailable', 'empty'])(
  'uses only same-day ECB legs through Frankfurter when direct data is %s',
  async (kind) => {
    server.use(
      http.get('https://data-api.ecb.europa.eu/service/data/EXR/*', ({ request }) =>
        request.url.includes('USD')
          ? HttpResponse.text('TIME_PERIOD,OBS_VALUE\n2025-01-02,2.99')
          : kind === 'empty'
            ? HttpResponse.text('TIME_PERIOD,OBS_VALUE')
            : HttpResponse.error()
      ),
      http.get(fx, ({ request }) => {
        expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
          from: day,
          to: '2025-01-03',
          base: 'EUR',
          quotes: 'USD,CNY',
          providers: 'ecb',
        });
        return HttpResponse.json([
          leg,
          { ...leg, quote: 'CNY', rate: 7.5338 },
          { ...leg, date: '2025-01-03' },
        ]);
      })
    );
    expect(await client().macro.fx(pair)).toEqual([
      { date: day, base: 'USD', quote: 'CNY', source: 'frankfurter', rate: 7.5338 / 1.0321 },
    ]);
  }
);
it('handles EUR inversion and rejects wrong legs, non-positive values and duplicate dates', async () => {
  const sdk = client();
  const get = () => sdk.macro.fx({ ...pair, quote: 'EUR' }, { source: 'frankfurter' });
  let rows = [leg];
  server.use(http.get(fx, () => HttpResponse.json(rows)));
  expect((await get())[0].rate).toBeCloseTo(1 / 1.0321, 10);
  for (rows of [
    [leg, leg],
    [{ ...leg, quote: 'HKD' }],
    [{ ...leg, base: 'GBP' }],
    [{ ...leg, rate: 0 }],
  ]) {
    await expect(get()).rejects.toThrow();
  }
  expect(client(false).capabilities.check('macro.fx').available).toBe(false);
});

const query = {
  indicator: 'SP.POP.TOTL',
  economies: ['chn', 'HKG', 'CHN'],
  startYear: 2022,
  endYear: 2022,
} as const;
const point = {
  indicator: { id: query.indicator },
  countryiso3code: 'CHN',
  date: '2022',
  value: 1412000000,
};
it('honors overseas=false and disabled providers with explicit, forced or ordered sources', async () => {
  const fetchImpl = vi.fn(async () => new Response('', { status: 503 }));
  const sdk = new StockNodeSDK({
    overseas: false,
    fetchImpl,
    routing: { forcedSource: 'worldbank', disabledProviders: ['tencent'] },
    retry: { maxRetries: 0 },
  });
  clients.push(sdk);
  expect(sdk.capabilities.check('macro.indicators').available).toBe(false);
  expect(sdk.capabilities.check('macro.fx', { source: ['ecb', 'frankfurter'] }).available).toBe(
    false
  );
  expect(
    sdk.capabilities.check('fund.navHistory', { source: ['tencent', 'eastmoney'] }).providers
  ).toEqual(['eastmoney']);
  await expect(sdk.macro.indicators(query)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  await expect(sdk.macro.fx(pair, { source: 'frankfurter' })).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  await expect(sdk.fund.navHistory('110022', { source: 'tencent' })).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  expect(fetchImpl).not.toHaveBeenCalled();
});
const meta = { page: 1, pages: 1, sourceid: '2', total: 2, lastupdated: '2026-01-01' };
const wdi = 'https://api.worldbank.org/v2/country/*/indicator/*';
it('requests one WDI series, deduplicates economies and keeps explicit nulls in a sorted panel', async () => {
  server.use(
    http.get(wdi, ({ request }) => {
      const url = new URL(request.url);
      expect(url.pathname).toBe('/v2/country/CHN;HKG/indicator/SP.POP.TOTL');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        source: '2',
        date: '2022:2022',
        format: 'json',
        per_page: '500',
      });
      return HttpResponse.json([meta, [{ ...point, countryiso3code: 'HKG', value: null }, point]]);
    })
  );
  expect(await client().macro.indicators(query)).toEqual(
    ['CHN', 'HKG'].map((economy) => ({
      economy,
      indicator: query.indicator,
      year: 2022,
      value: economy === 'CHN' ? point.value : null,
      unit: 'persons',
      updatedOn: meta.lastupdated,
      source: 'worldbank',
    }))
  );
});
it('rejects malformed, truncated and mixed WDI responses', async () => {
  const other = { ...point, countryiso3code: 'HKG' };
  const sdk = client();
  let body: unknown;
  server.use(http.get(wdi, () => HttpResponse.json(body as object)));
  for (body of [
    [{ message: ['invalid'] }],
    [{ ...meta, pages: 2 }, [point, other]],
    [meta, [point]],
    [meta, [point, point]],
    [meta, [point, null]],
    [meta, [point, { ...other, countryiso3code: 'USA' }]],
    [meta, [point, { ...other, value: '12' }]],
    [meta, [point, { ...other, indicator: { id: 'wrong' } }]],
    [meta, [point, { ...other, date: '2023' }]],
  ])
    await expect(sdk.macro.indicators(query)).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
});
it('enforces indicator, region and year limits before accessing World Bank', async () => {
  const sdk = client();
  const read = vi.fn(() => HttpResponse.error());
  server.use(http.get(wdi, read));
  expect(client(false).capabilities.check('macro.indicators').available).toBe(false);
  expect(sdk.capabilities.check('macro.indicators', { indicator: 'invalid' }).available).toBe(
    false
  );
  expect(
    sdk.capabilities.check('macro.indicators', { indicator: query.indicator }).providers
  ).toEqual(['worldbank']);
  for (const invalid of [
    { economies: [] },
    { economies: ['all'] },
    { economies: ['CHN;USA'] },
    { economies: Array(11).fill('CHN') },
    { indicator: 'constructor' },
    { asOf: day },
    { startYear: 1959 },
    { startYear: 1972 },
    { endYear: 2010 },
    { startYear: 2021.5 },
    { endYear: 9999 },
  ]) {
    await expect(
      sdk.macro.indicators({ ...query, ...invalid } as typeof query)
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  }
  expect(read).not.toHaveBeenCalled();
});

it('selects the correct term for all public Treasury par yields and keeps percentage units', async () => {
  const sdk = client();
  const terms = [
    '1MONTH',
    '2MONTH',
    '3MONTH',
    '4MONTH',
    '6MONTH',
    '1YEAR',
    '2YEAR',
    '3YEAR',
    '5YEAR',
    '7YEAR',
    '10YEAR',
    '20YEAR',
    '30YEAR',
  ];
  const fields = terms
    .map((term, i) => '<BC_' + term + '>' + (4 + i / 100) + '</BC_' + term + '>')
    .join('');
  server.use(
    http.get(
      'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml',
      () =>
        HttpResponse.xml(
          '<feed><properties><NEW_DATE>' + day + '</NEW_DATE>' + fields + '</properties></feed>'
        )
    )
  );
  for (const [i, term] of terms.entries()) {
    const series = 'DGS' + term.replace('MONTH', 'MO').replace('YEAR', '');
    const result = await sdk.macro.series(series, range);
    expect(result).toMatchObject([{ date: day, value: 4 + i / 100, source: 'treasury', series }]);
  }
});
