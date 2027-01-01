import { t } from './ui.js';

// Synthetic, reproducible examples. No SDK import, network access or provider data.
export const historyTool = 'get_kline_history';
export const symbols = [
  {
    market: 'CN',
    code: '600519',
    name: '贵州茅台',
    en: 'Kweichow Moutai',
    currency: 'CNY',
    exchange: 'SSE',
    tz: 'Asia/Shanghai',
    base: 1430,
  },
  {
    market: 'HK',
    code: '00700',
    name: '腾讯控股',
    en: 'Tencent',
    currency: 'HKD',
    exchange: 'HKEX',
    tz: 'Asia/Hong_Kong',
    base: 512,
  },
  {
    market: 'US',
    code: 'AAPL',
    name: 'Apple',
    en: 'Apple',
    currency: 'USD',
    exchange: 'NASDAQ',
    tz: 'America/New_York',
    base: 209,
  },
];
export const alias = (s) => (s ? t(s.name, s.en) : '');
export const matchSymbol = (market, code) => symbols.find((s) => s.market === market && s.code === code);
const startDate = '2025-07-01',
  endDate = '2025-09-30';
const cn = symbols[0];
export function defaults(tool, stock = cn) {
  if (tool.name === historyTool)
    return {
      market: stock.market,
      symbol: stock.code,
      period: 'daily',
      adjust: 'qfq',
      startDate,
      endDate,
    };
  if (tool.name === 'get_valuation_history')
    return { ...tool.example, startDate: '2025-08-01', endDate };
  if (tool.name === 'get_index_constituents') return { ...tool.example, weights: 'optional' };
  if (tool.name === 'list_holding_filings')
    return { holderId: 'CN:FUND:000001', startDate: '2025-04-01', endDate: '2025-04-30' };
  if (tool.name === 'get_holdings_by_security') return { ...tool.example, periodEnd: '2025-03-31' };
  return tool.example;
}
const round = (n) => Number(n.toFixed(2));
const day = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
function series(s, args) {
  const start = args.startDate || startDate,
    end = args.endDate || endDate;
  if (start < startDate || end > endDate || (args.exchange && args.exchange !== s.exchange)) return;
  let seed = s.base;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const points = [
    [0, 0],
    [5, 24],
    [9, -6],
    [12, 2],
    [17, 55],
    [20, 42],
    [23, 64],
    [28, 30],
    [31, 39],
    [35, 12],
    [39, 24],
    [43, 76],
    [47, 60],
    [52, 108],
    [56, 126],
    [61, 95],
    [65, 131],
  ];
  const groups = new Map();
  const scale = (s.base / 1430) * { qfq: 1, hfq: 3.65, '': 1.035 }[args.adjust ?? 'qfq'];
  let prev = round(1430 * scale),
    i = 0;
  for (let ms = Date.parse(startDate); ms <= Date.parse(endDate); ms += day) {
    const date = iso(ms),
      weekday = new Date(ms).getUTCDay();
    if (
      !weekday ||
      weekday === 6 ||
      (s.market === 'HK' && date === '2025-07-01') ||
      (s.market === 'US' && ['2025-07-04', '2025-09-01'].includes(date))
    )
      continue;
    const j = points.findIndex((p) => p[0] >= i && p[0] > 0);
    const [x, y] = points[j - 1],
      [u, v] = points[j];
    const drift = s === cn ? 0 : Math.sin(i / 6) * 37 + (s === symbols[1] ? i * 0.7 : -i * 1.2);
    const open = round(prev + (random() - 0.5) * 15 * scale);
    const close = round(
      (1430 + y + ((v - y) * (i - x)) / (u - x) + drift + (random() - 0.5) * 24) * scale
    );
    const high = round(Math.max(open, close) + (3 + random() * 10) * scale);
    const low = round(Math.min(open, close) - (2 + random() * 10) * scale);
    const volume =
      Math.round(
        (13000 + random() * 27500 + (Math.abs(close - open) / scale) * 1000) * (i % 13 === 4 ? 1.8 : 1)
      ) * 100;
    const key =
      args.period === 'weekly'
        ? iso(ms - (weekday - 1) * day)
        : args.period === 'monthly'
          ? date.slice(0, 7)
          : date;
    if (date >= start && date <= end) {
      const old = groups.get(key);
      groups.set(key, {
        date,
        code: s.code,
        open: old?.open ?? open,
        high: Math.max(old?.high ?? high, high),
        low: Math.min(old?.low ?? low, low),
        close,
        volume: volume + (old?.volume ?? 0),
        amount: round((volume * (open + close)) / 2 + (old?.amount ?? 0)),
        timestamp: Date.parse(date + (s.market === 'US' ? 'T00:00:00-04:00' : 'T00:00:00+08:00')),
        tz: s.tz,
        currency: s.currency,
      });
    }
    prev = close;
    i++;
  }
  const rows = [...groups.values()];
  return rows.map((r, i) => {
    const last = rows[i - 1]?.close;
    return {
      ...r,
      change: last ? round(r.close - last) : null,
      changePercent: last ? round((r.close / last - 1) * 100) : null,
      amplitude: last ? round(((r.high - r.low) * 100) / last) : null,
      turnoverRate: null,
    };
  });
}
const fetchedAt = '2026-05-08T20:15:00Z',
  source = 'demo';
function security({ market, code, exchange }) {
  return { market, code, exchange, assetType: 'stock' };
}
const quotes = symbols.map(({ market, code, name, currency, exchange, tz }, i) => ({
  market,
  code,
  name,
  timezone: tz,
  exchange,
  assetType: 'stock',
  price: [1526.8, 551.5, 215.1][i],
  currency,
  changePercent: [1.43, -0.82, 2.26][i],
  volume: [3126900, 12237820, 49308000][i],
  source,
  timestamp: Date.parse(fetchedAt),
}));
const basket = [
  ['600519', '贵州茅台', 4.68],
  ['300750', '宁德时代', 3.79],
  ['601318', '中国平安', 2.91],
  ['600036', '招商银行', 2.62],
  ['000333', '美的集团', 1.89],
  ['002594', '比亚迪', 1.67],
  ['600900', '长江电力', 1.53],
];
const shares = basket.map(([code, name, weightPct]) => ({
  nativeSecurityId: code,
  security: security({ ...cn, code, exchange: code[0] === '6' ? 'SSE' : 'SZSE' }),
  name,
  weightPct,
}));
function research(items, scope = 'security', partial = false, single = false) {
  const coverage = {
    scope,
    start: null,
    end: null,
    cutoff: null,
    observed: items.length,
    expected: null,
    returned: items.length,
    partial,
    truncated: false,
    hasNext: false,
    issues: [],
  };
  const evidence = [
    {
      id: 'demo-1',
      provider: source,
      nativeId: null,
      url: null,
      publishedAt: null,
      publishedDate: null,
      sourceTimezone: null,
      timePrecision: 'unknown',
      fetchedAt,
    },
  ];
  const rows = items.map((item) => ({ ...item, evidenceIds: ['demo-1'] }));
  return { ...(single ? { item: rows[0] } : { items: rows, nextPageToken: null }), coverage, evidence };
}
const metrics = [2021, 2022, 2023, 2024, 2025].map((y, i) => ({
  period: 'annual',
  periodStart: y + '-01-01',
  periodEnd: y + '-12-31',
  publishedDate: y + 1 + '-04-25',
  currency: 'CNY',
  revenue: [1038, 1214, 1460, 1675, 1801][i] * 1e8,
  netIncome: [521, 623, 742, 860, 935][i] * 1e8,
  operatingCashFlow: [610, 418, 657, 900, 853][i] * 1e8,
  roicPct: [25.4, 28.3, 29.6, 31.2, 30.7][i],
  debtToAssetsPct: [24.2, 21.1, 19.3, 20.8, 19.6][i],
  formulaVersion: 'demo',
  reasons: {},
  fieldEvidence: {},
}));
const filingId = 'CN:EM:000001:20250331:AN202504220001';
const positions = shares.map((s, i) => ({
  ...s,
  filingId,
  periodEnd: '2025-03-31',
  securityClass: 'stock',
  quantity: (i + 2) * 100000,
  quantityUnit: 'shares',
  marketValue: Math.round((s.weightPct * 1e9) / 100),
  currency: 'CNY',
  weightBasis: 'fund_nav',
  mappingStatus: 'verified',
}));
function intraday() {
  let prev = 1508;
  return Array.from({ length: 120 }, (_, i) => {
    const open = prev,
      close = round(1508 + Math.sin(i / 10) * 4 + i * 0.14 + Math.cos(i * 3) * 1.8);
    prev = close;
    const volume = 15000 + ((i * 5131) % 30000),
      timestamp = Date.parse('2025-09-30T09:31:00+08:00') + i * 60000;
    return {
      ...security(cn),
      source,
      period: '1',
      adjust: '',
      amplitude: null,
      change: null,
      changePercent: null,
      turnoverRate: null,
      session: 'regular',
      time: new Date(timestamp + 28800000).toISOString().slice(0, 16).replace('T', ' '),
      timestamp,
      open,
      close,
      low: round(Math.min(open, close) - 0.5),
      high: round(Math.max(open, close) + 0.5),
      volume,
      amount: round(volume * close),
      avgPrice: round(1508 + i * 0.07),
      tz: cn.tz,
      currency: 'CNY',
    };
  });
}
const snapshot = {
  id: 'demo-snapshot',
  market: 'CN',
  observed: shares.length,
  skipped: 0,
  scope: 'observed',
  createdAt: fetchedAt,
  expiresAt: '2026-05-08T20:16:00Z',
  asOf: { earliest: fetchedAt, latest: fetchedAt },
  sources: [source],
};
const universe = shares.map(({ name, security }, i) => ({
  ...security,
  name,
  currency: 'CNY',
  price: [1526.8, 262.3, 53.62, 38.8, 71.3, 98.56, 28.2][i],
  changePercent: [1.43, 2.6, 1.34, 0.37, 0, -0.54, -1.78][i],
  source,
  timezone: cn.tz,
  timestamp: Date.parse(fetchedAt),
}));
function pickQuotes(codes) {
  const result = codes.map((code) =>
    quotes.find((q) => code === q.market + ':' + q.code || code === q.code)
  );
  if (!result.includes(undefined)) return result;
}
function filterStocks(args) {
  const {
    market = 'CN',
    page = 1,
    limit = 10,
    sortBy = 'changePercent',
    order = 'desc',
    minChange = -Infinity,
    maxChange = Infinity,
    minPrice = -Infinity,
    maxPrice = Infinity,
  } = args;
  if (
    !['CN', 'A'].includes(market) ||
    page < 1 ||
    limit < 1 ||
    limit > 50 ||
    !['changePercent', 'price'].includes(sortBy) ||
    minChange > maxChange ||
    minPrice > maxPrice ||
    args.snapshotId ||
    args.fields
  )
    return;
  const rows = universe.filter(
    (q) =>
      q.price >= minPrice &&
      q.price <= maxPrice &&
      q.changePercent >= minChange &&
      q.changePercent <= maxChange
  );
  rows.sort((a, b) => (order === 'asc' ? 1 : -1) * (a[sortBy] - b[sortBy]));
  const items = rows.slice((page - 1) * limit, page * limit);
  return {
    market: 'CN',
    snapshot,
    snapshotId: snapshot.id,
    items,
    skipped: 0,
    coverage: {
      scope: 'observed',
      observed: universe.length,
      matched: rows.length,
      returned: items.length,
      page,
      limit,
      hasNext: page * limit < rows.length,
      truncated: items.length < rows.length,
      cacheHit: false,
    },
  };
}
const fixtures = {
  get_stock_boards: () => [
    { code: cn.code, name: cn.name, boardCode: 'BK9001', boardName: '食品饮料', type: 'industry',
      rawType: '行业', rank: 1, isPrecise: false, source },
    { code: cn.code, name: cn.name, boardCode: 'BK9002', boardName: '消费精选', type: 'concept',
      rawType: '概念', rank: 2, isPrecise: true, source },
  ],
  get_stock_concepts: () => [
    { code: cn.code, conceptCode: 'BK9002', name: '消费精选', reason: '模拟样本，主营消费品。',
      rank: 2, isPrecise: true, source },
  ],
  get_listing_dates: () => [
    { code: cn.code, name: cn.name, exchange: cn.exchange, listDate: '2001-08-27',
      timestamp: Date.parse('2001-08-27T00:00:00+08:00'), tz: cn.tz, source },
  ],
  get_share_capital: () => [
    { code: cn.code, date: '2025-06-30', timestamp: Date.parse('2025-06-30T00:00:00+08:00'),
      tz: cn.tz, totalShares: 1250000000, listedAShares: 1250000000, unlimitedShares: 1250000000,
      limitedShares: 0, freeShares: null, changeReason: '模拟股本变动', source },
  ],
  get_stock_popularity: () => [
    { code: cn.code, name: cn.name, rank: 1, rankChange: null, price: 1430, change: 5,
      changePercent: 0.35, source, quoteSource: source },
  ],
  get_hot_stocks: () => [
    { code: cn.code, name: cn.name, rank: 1, changePercent: 0.35, hotValue: 90000,
      popularityTag: '关注度上升', conceptTags: ['消费精选'], analysis: null, source },
  ],
  get_hot_boards: () => [
    { boardCode: '885001', boardName: '消费精选', type: 'concept', rank: 1, hotValue: 85000,
      changePercent: 0.56, hotTag: null, relatedEtfCode: null, relatedEtfName: null,
      relatedEtfChangePercent: null, source },
  ],
  get_kline_minute: intraday,
  get_stock_overview: () => {
    const bars = series(cn, {}).slice(-20);
    return {
      quote: quotes[0],
      missing: [],
      history: {
        adjust: 'qfq',
        start: bars[0].date,
        end: endDate,
        count: 20,
        meanClose20: round(bars.reduce((sum, r) => sum + r.close, 0) / 20),
      },
      coverage: { partial: false, returned: 1, issues: [] },
    };
  },
  create_market_snapshot: () => snapshot,
  get_market_overview: () => ({
    market: 'CN',
    snapshot,
    snapshotId: snapshot.id,
    advancing: 4,
    declining: 2,
    flat: 1,
    unknown: 0,
    skipped: 0,
    gainers: universe.slice(0, 4).sort((a, b) => b.changePercent - a.changePercent),
    losers: universe.slice(-2).reverse(),
    coverage: { scope: 'observed', cacheHit: false, observed: 7, returned: 6, truncated: false },
  }),
  get_kline_intraday: intraday,
  get_financial_summary: () => ({
    coverage: { scope: 'page', page: 1, limit: 10, returned: metrics.length, truncated: false },
    items: metrics.map((m) => ({
      code: '600519',
      name: cn.name,
      tradingCurrency: 'CNY',
      reportDate: m.periodEnd,
      noticeDate: m.publishedDate,
      revenue: m.revenue,
      netProfit: m.netIncome,
      reportingCurrency: m.currency,
      roe: round(m.roicPct + 2),
      source,
    })),
  }),
  get_trading_sessions: () => [
    {
      market: 'US',
      date: '2026-11-27',
      tz: symbols[2].tz,
      kind: 'half_day',
      periods: [
        {
          open: '09:30',
          close: '13:00',
          openTimestamp: Date.parse('2026-11-27T14:30Z'),
          closeTimestamp: Date.parse('2026-11-27T18:00Z'),
        },
      ],
      source,
    },
  ],
  get_company_profile: () =>
    research(
      [
        {
          security: security(cn),
          shortName: cn.name,
          legalName: '贵州茅台酒股份有限公司',
          listingDate: '2001-08-27',
          tradingCurrency: 'CNY',
          reportingCurrency: 'CNY',
          industry: [{ scheme: 'demo', name: '食品饮料' }],
          mainBusiness: '白酒的生产与销售',
          fieldEvidence: {},
          conflicts: [],
        },
      ],
      'security',
      false,
      true
    ),
  get_financial_metrics: () => research(metrics),
  get_valuation_history: () =>
    research(
      series(cn, { startDate: '2025-08-01' }).map(({ date, close }) => ({
        tradeDate: date,
        currency: 'CNY',
        method: 'provider',
        peTTM: round(close / 72),
        pb: round(close / 203),
        psTTM: round(close / 150),
        marketCap: Math.round(close * 1.25e9),
        reasons: {},
      }))
    ),
  get_valuation_percentiles: () =>
    research(
      ['peTTM', 'pb', 'psTTM', 'marketCap'].map((field, i) => ({
        field,
        value: [21.2, 7.51, 10.28, 1.9e12][i],
        valueDate: endDate,
        percentilePct: [34.8, 47.5, 29.3, 76.1][i],
        validCount: 720,
        windowStart: '2022-10-01',
        windowEnd: endDate,
        actualStart: '2022-10-10',
        actualEnd: endDate,
        coverageRatio: 0.99,
        excludedByReason: {},
        method: 'provider',
        formulaVersion: 'demo',
        reason: null,
      }))
    ),
  get_calendar_events: () =>
    research(
      symbols.map((s, i) => ({
        date: '2026-05-0' + (i + 5),
        security: security(s),
        effectiveDate: '2026-05-0' + (i + 5),
        eventId: 'demo-' + i,
        kind: i === 1 ? 'dividend' : 'earnings',
        status: 'occurred',
      })),
      'sample'
    ),
  list_indices: () =>
    research(
      [
        ['000300', '沪深300'],
        ['000905', '中证500'],
        ['000852', '中证1000'],
      ].map(([id, name]) => ({
        indexId: 'CN:CSI:' + id,
        market: 'CN',
        name,
        currency: 'CNY',
        administrator: 'CSI',
        returnType: 'price',
        aliases: [],
      })),
      'market'
    ),
  get_index_constituents: () =>
    research(
      shares.map((s) => ({
        ...s,
        indexId: 'CN:CSI:000300',
        snapshotDate: endDate,
        weightDate: endDate,
        lagDays: 0,
      })),
      'index',
      true
    ),
  get_index_changes: () =>
    research(
      [
        {
          indexId: 'US:SPDJI:SPX',
          effectiveDate: '2025-09-22',
          added: ['EXAMPLE'],
          removed: ['SAMPLE'],
          status: 'effective',
        },
      ],
      'index'
    ),
  list_holding_filings: () =>
    research(
      [
        {
          filingId,
          holderId: 'CN:FUND:000001',
          holderType: 'fund',
          form: 'quarterly',
          periodEnd: '2025-03-31',
          publishedDate: '2025-04-22',
          scope: 'top10',
        },
      ],
      'filing'
    ),
  get_holding_positions: () => research(positions, 'filing', true),
  get_holdings_by_security: () =>
    research([{ ...positions[0], scope: 'top10', holderId: 'CN:FUND:000001' }], 'sample'),
  get_stock_news: () =>
    research(
      ['季度报告披露与主要财务指标', '现金分红实施安排', '年度业绩说明会公告'].map((title, i) => ({
        id: 'news-' + i,
        title: '[模拟] ' + title,
        language: 'zh',
        publisher: 'Demo',
        publishedDate: '2026-05-0' + (8 - i),
        relatedSecurities: [security(cn)],
        kind: ['earnings', 'dividend', 'other'][i],
        clusterId: null,
      }))
    ),
  get_fx_reference_rates: () =>
    [1.126, 1.122, 1.125, 1.129].map((rate, i) => ({
      date: '2026-05-0' + (i + 5),
      base: 'EUR',
      quote: 'USD',
      rate,
      source,
    })),
};
export function example(tool, args) {
  const factory = fixtures[tool.name];
  let data;
  if (tool.name === historyTool) {
    const s = matchSymbol(args.market, args.symbol);
    if (s) data = series(s, args);
  } else if (tool.name === 'screen_stocks') {
    data = filterStocks(args);
  } else if (tool.name === 'get_quotes' || tool.name === 'compare_stocks') {
    const rows = pickQuotes(args.codes);
    if (rows && Object.keys(args).length === 1) {
      if (tool.name === 'get_quotes')
        data = {
          quotes: rows.filter((r) => r.market !== 'US'),
          missing: rows.filter((r) => r.market === 'US').map(security),
        };
      else if (rows.length >= 2 && rows.length <= 50)
        data = {
          items: rows,
          missing: [],
          coverage: {
            scope: 'observed',
            observed: rows.length,
            matched: rows.length,
            requested: rows.length,
            returned: rows.length,
            partial: false,
          },
        };
    }
  } else {
    if (!factory) return { state: 'unavailable' };
    const expected = defaults(tool);
    if (
      Object.keys({ ...args, ...expected }).every(
        (k) => JSON.stringify(expected[k]) === JSON.stringify(args[k])
      )
    )
      data = factory();
  }
  if (!data) return { state: 'unsupported' };
  const missingSymbols = (data.missing || []).map((s) => s.market + ':' + s.code);
  const partial = Boolean(data.coverage?.partial || missingSymbols.length);
  const attempts = missingSymbols.length
    ? [
        { provider: 'demo-primary', status: 'failed', errorCode: 'TIMEOUT' },
        { provider: source, status: 'success' },
      ]
    : [{ provider: source, status: 'success' }];
  return {
    data,
    meta: {
      simulated: true,
      example: args,
      requested: args.codes?.length ?? null,
      returned: data.coverage?.returned ?? data.items?.length ?? data.quotes?.length ?? data.length ?? 1,
      missingSymbols,
      missingCount: missingSymbols.length,
      partial,
      degraded: !!missingSymbols.length,
      truncated: !!data.coverage?.truncated,
      sources: [source],
      fetchedAt,
      cacheHit: false,
      routes: [{ capability: tool.path.join('.'), provider: source, attempts }],
    },
  };
}
