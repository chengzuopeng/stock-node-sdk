import { afterEach, expect, it, vi } from 'vitest';
import { StockNodeSDK, type ResearchInput, type StockNodeSDKOptions } from '../../src';
import { NODE_MCP_TOOLS, profileTools, dispatchMessage } from '../../src/mcp';
import { RESEARCH_METHODS } from '../../src/spec/researchMethods';
import { boundedFetch } from '../../src/research/budget';
import { midrank } from '../../src/research/valuation';
const route = { source: 'fixture' };
const clients: StockNodeSDK[] = [];
function instance(options: StockNodeSDKOptions = {}) {
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 }, ...options });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
});
function add(
  sdk: StockNodeSDK,
  capability: string,
  read: (q: ResearchInput) => unknown,
  provider = 'fixture'
) {
  const fetch = vi.fn(async (q: ResearchInput) => read(q));
  sdk.registerAdapter({
    capability,
    provider,
    id: provider + ':' + capability,
    priority: 0,
    providedFields: new Set(),
    supports: () => true,
    fetch,
  });
  return fetch;
}
const symbol = 'US:AAPL';
const period = { startDate: '2025-01-13', endDate: '2025-01-17' };
const dates = [13, 14, 15, 16, 17].map((d) => '2025-01-' + String(d).padStart(2, '0'));
const prices = [10, 12, 15, 20, 15].map((peTTM, i) => ({
  tradeDate: dates[i],
  currency: 'USD',
  peTTM,
  pb: 1,
  marketCap: 1e7,
  nativeId: 'feed',
}));
it('registers 12 full tools and keeps the default set unchanged', () => {
  expect(RESEARCH_METHODS).toHaveLength(12);
  expect(profileTools('research')).toHaveLength(41);
  expect(profileTools('market')).toHaveLength(47);
  expect(NODE_MCP_TOOLS.filter((t) => t.tier === 'core')).toHaveLength(37);
  for (const spec of RESEARCH_METHODS) expect(profileTools('research')).toContain(spec.toolName);
});
it('passes array inputs through the MCP schema and returns a structured report', async () => {
  const sdk = instance(),
    tools = NODE_MCP_TOOLS;
  add(sdk, 'company.profile', () => [{ legalName: 'Issuer' }]);
  const result = await dispatchMessage(
    {
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name: 'get_company_profile', arguments: { symbol, sections: ['identity'] } },
    },
    { sdk, tools, toolMap: new Map(tools.map((t) => [t.name, t])), prompts: [], promptMap: new Map() }
  );
  const payload = JSON.parse((result!.result as any).content[0].text);
  expect(payload).toMatchObject({
    data: { item: { legalName: 'Issuer' } },
    meta: { returned: 1, status: 'ok' },
  });
});
it('keeps separate listings, uses only requested sections and records failed groups', async () => {
  const sdk = instance();
  const fetch = add(sdk, 'company.profile', (q) => {
    if (q.section === 'management') throw Error('offline');
    return [
      {
        legalName: 'One',
        issuerId: 'issuer',
        tradingCurrency: q.market === 'HK' ? 'HKD' : 'CNY',
        website: 'javascript:bad',
      },
    ];
  });
  const first = await sdk.company.profile('CN:601398', { sections: ['identity'] }, route);
  expect(first.item).toMatchObject({ tradingCurrency: 'CNY', security: { market: 'CN' } });
  expect(first.item?.website).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(1);
  const second = await sdk.withQuality(() =>
    sdk.company.profile('HK:01398', { sections: ['identity', 'management'] }, route)
  );
  expect(second.data.item?.tradingCurrency).toBe('HKD');
  expect(second.meta.status).toBe('partial');
  expect(second.data.coverage.partitions?.management).toBe('failed');
  await expect(
    sdk.company.profile({ market: 'CN', code: '000001', assetType: 'index' })
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
});
const annual = {
  periodStart: '2024-01-01',
  periodEnd: '2024-12-31',
  publishedDate: '2025-02-01',
  currency: 'USD',
};
const flows = {
  ...annual,
  values: {
    operatingCashFlow: 145,
    capexCashOut: 45,
    netIncome: 100,
    ebit: 120,
    profitBeforeTax: 100,
    taxExpense: 20,
    revenue: 450,
    netIncomeToParent: 90,
  },
};
const balance = (d: string, equity: number) => ({
  ...annual,
  periodStart: null,
  periodEnd: d,
  values: {
    equity,
    interestBearingDebt: 100,
    cashAndEquivalents: 100,
    assets: 1500,
    liabilities: 660,
    equityToParent: 800,
  },
});
it('uses cash capex and consolidated profit, opening & closing invested capital', async () => {
  const sdk = instance(),
    facts = [flows, balance('2023-12-31', 760), balance('2024-12-31', 840)];
  add(sdk, 'financial.facts', () => facts);
  const calc = () =>
    sdk.financial.metrics(
      symbol,
      { fields: ['fcf', 'roicPct', 'debtToAssetsPct', 'cashConversion'], limit: 1 },
      route
    );
  expect((await calc()).items[0]).toMatchObject({
    fcf: 100,
    roicPct: 12,
    debtToAssetsPct: 44,
    cashConversion: 1.45,
  });
  facts[0] = { ...flows, values: { ...flows.values, capexCashOut: null } };
  expect((await calc()).items[0]).toMatchObject({ fcf: null, roicPct: 12, cashConversion: 1.45 });
});
it('turns cumulative flows into quarters, keeps half years, never invents missing quarters', async () => {
  const sdk = instance(),
    facts = ['03-31', '06-30', '09-30', '12-31'].map((d, i) => ({
      ...annual,
      periodEnd: '2024-' + d,
      values: { revenue: [80, 190, 310, 450][i] },
    }));
  add(sdk, 'financial.facts', () => facts);
  const get = async (period: 'quarter' | 'half' | 'ttm') =>
    (await sdk.financial.metrics(symbol, { period, fields: ['revenue'] }, route)).items.map(
      (r) => r.revenue
    );
  expect(await get('quarter')).toEqual([140, 120, 110, 80]);
  expect(await get('half')).toEqual([260, 190]);
  expect(await get('ttm')).toEqual([450]);
  facts.splice(1, 1);
  expect(await get('quarter')).toEqual([140, 80]);
});
it('filters revisions by publication, not the end of the fiscal year', async () => {
  const sdk = instance();
  add(sdk, 'financial.facts', () => [
    flows,
    { ...flows, publishedDate: '2025-04-01', values: { revenue: 445 } },
  ]);
  const get = async (asOf: string) =>
    (
      await sdk.financial.metrics(
        symbol,
        { period: 'annual', asOf, fields: ['revenue'], limit: 1 },
        route
      )
    ).items[0]?.revenue;
  expect(await get('2025-01-31')).toBeUndefined();
  expect(await get('2025-02-28')).toBe(450);
  expect(await get('2025-04-30')).toBe(445);
});
it('preserves 53-week years and rejects ambiguous restatements independently of row order', async () => {
  const sdk = instance();
  const year = { ...annual, periodStart: '2023-12-25', periodEnd: '2024-12-29' };
  const a = { ...year, values: { revenue: 200, netIncome: 20 }, publishedAt: '2025-02-01T13:00:00Z' };
  const b = { ...a, values: { revenue: 190 }, publishedAt: '2025-02-01T08:00:00-05:00' };
  const rows = [a, b, a];
  add(sdk, 'financial.facts', () => rows);
  const query = () =>
    sdk.financial.metrics(
      symbol,
      { period: 'annual', fields: ['revenue', 'netIncome'], limit: 1 },
      route
    );
  const conflicted = await query();
  expect(conflicted.items[0]).toMatchObject({ revenue: null, netIncome: 20 });
  expect(conflicted.coverage.issues).toContainEqual(
    expect.objectContaining({ code: 'revision_conflict' })
  );
  rows.push({ ...b, publishedAt: '2025-02-01T08:01:00-05:00' });
  expect((await query()).items[0]).toMatchObject({ revenue: 190, netIncome: 20 });
});
it('keeps request budgets independent and reports partial event coverage on exhaustion', async () => {
  const sdk = instance();
  const http = vi.fn(async () => new Response(null, { status: 204 }));
  const fetch = boundedFetch(http);
  add(sdk, 'calendar.events', async () => {
    for (let i = 0; i < 16; i++) await fetch('https://example.invalid/events');
    return [];
  });
  const get = () =>
    sdk.calendar.events({ ...period, symbols: [symbol], kinds: ['dividend', 'earnings'] }, route);
  const results = await Promise.all([get(), get()]);
  expect(http).toHaveBeenCalledTimes(60);
  for (const result of results) {
    expect(result.coverage.partial).toBe(true);
    expect(result.coverage.issues).toContainEqual(expect.objectContaining({ code: 'budget_exhausted' }));
  }
});
it('computes midrank, keeps the whole window before paging and refuses absent latest values', async () => {
  const sdk = instance();
  const rows = prices.map((x) => ({ ...x }));
  add(sdk, 'valuation.history', () => rows);
  const get = () =>
    sdk.valuation.percentiles(
      symbol,
      { ...period, fields: ['peTTM'], minSamples: 5, basis: 'provider' },
      route
    );
  expect(midrank([3, 3, 3], 3)).toBe(50);
  expect((await get()).items[0]).toMatchObject({
    validCount: 5,
    percentilePct: 60,
    coverageRatio: 1,
    valueDate: period.endDate,
  });
  rows.pop();
  expect((await get()).items[0]).toMatchObject({ percentilePct: null, reason: 'latest_missing' });
});
it('discards the first partial series and retries from the start without stitching', async () => {
  const sdk = instance();
  add(sdk, 'valuation.history', () => [{ ...prices[0], peTTM: 99 }], 'short');
  add(sdk, 'valuation.history', () => prices, 'complete');
  const response = await sdk.withQuality(() =>
    sdk.valuation.history(symbol, { ...period, fields: ['peTTM'] }, { source: ['short', 'complete'] })
  );
  expect(response.data.items[0].peTTM).toBe(10);
  expect(response.data.evidence.map((e) => e.provider)).toEqual(['complete']);
  expect(response.meta).toMatchObject({ degraded: true, partial: false });
});
it('freezes mutable pages and rejects a cursor if the query or instance changes', async () => {
  const sdk = instance(),
    fetch = add(sdk, 'valuation.history', () => prices);
  const query = { ...period, fields: ['pb'] as const, pageSize: 2 };
  const first = await sdk.valuation.history(symbol, query, route);
  const next = { ...query, pageToken: first.nextPageToken! };
  expect((await sdk.valuation.history(symbol, next, route)).items[0].tradeDate).toBe(dates[2]);
  expect(fetch).toHaveBeenCalledTimes(1);
  await expect(sdk.valuation.history('US:MSFT', next, route)).rejects.toMatchObject({
    details: { reason: 'cursor_mismatch' },
  });
  await expect(instance().valuation.history(symbol, next, route)).rejects.toMatchObject({
    details: { reason: 'cursor_expired' },
  });
});
it('selects the latest visible event version before filtering by payment date', async () => {
  const sdk = instance();
  const row = {
    kind: 'dividend',
    status: 'confirmed',
    eventId: 'D1',
    effectiveDate: '2024-06-17',
    paymentDate: '2024-07-17',
    publishedDate: '2024-06-01',
  };
  add(sdk, 'calendar.events', (q) => {
    if (q.kind === 'unlock') throw Error('unavailable');
    return [row, { ...row, publishedDate: '2024-07-02', paymentDate: '2024-08-01' }];
  });
  const get = (asOf: string) =>
    sdk.calendar.events(
      {
        symbols: [symbol],
        kinds: ['dividend', 'unlock'],
        dateRole: 'payment',
        asOf,
        startDate: '2024-07-01',
        endDate: '2024-07-31',
      },
      route
    );
  expect((await get('2024-06-30')).items[0].date).toBe('2024-07-17');
  expect(await get('2024-07-31')).toMatchObject({ items: [], coverage: { partial: false } });
  const both = await sdk.calendar.events(
    { symbols: [symbol], kinds: ['dividend', 'unlock'], startDate: '2024-06-01', endDate: '2024-06-30' },
    route
  );
  expect(both.coverage.partial).toBe(true);
});
it('does not count inapplicable event kinds as a success when all payment feeds fail', async () => {
  const sdk = instance();
  const fetch = add(sdk, 'calendar.events', () => {
    throw new Error('feed unavailable');
  });
  const query = { ...period, dateRole: 'payment' as const, symbols: [symbol] };
  await expect(sdk.calendar.events({ ...query, kinds: ['unlock'] }, route)).resolves.toMatchObject({
    items: [],
  });
  expect(fetch).not.toHaveBeenCalled();
  await expect(
    sdk.calendar.events({ ...query, kinds: ['unlock', 'dividend'] }, route)
  ).rejects.toThrow();
  expect(fetch).toHaveBeenCalledOnce();
});
it('allows a directory lookup offline, validates weight totals and compares only complete snapshots', async () => {
  const sdk = instance(),
    indexId = 'CN:CSI:000300';
  expect((await sdk.indices.list({ market: 'CN', query: '沪深300' })).items[0].indexId).toBe(indexId);
  const snap = (d: string, ids: string[]) => ({
    indexId,
    snapshotDate: d,
    complete: true,
    totalWeightPct: 100,
    members: ids.map((nativeSecurityId) => ({ nativeSecurityId, weightDate: d, weightPct: 50 })),
  });
  const rows = [snap(dates[0], ['A', 'B']), snap(dates[4], ['B', 'C'])];
  add(sdk, 'indices.constituents', () => rows);
  const changes = () => sdk.indices.changes(indexId, { ...period, mode: 'observed' }, route);
  expect((await changes()).items[0]).toMatchObject({
    added: ['C'],
    removed: ['A'],
    effectiveDate: null,
  });
  expect(
    (await sdk.indices.constituents(indexId, { on: dates[2], match: 'previous', maxLagDays: 3 }, route))
      .items[0].lagDays
  ).toBe(2);
  rows[1].complete = false;
  await expect(changes()).rejects.toThrow();
  rows[1].complete = true;
  rows[1].members.pop();
  await expect(
    sdk.indices.constituents(indexId, { on: dates[4], weights: 'required' }, route)
  ).rejects.toThrow();
});
it('deduplicates articles but retains distinct reporting, corrections and failed sources', async () => {
  const sdk = instance(),
    common = {
      title: 'Quarterly earnings',
      publisher: 'Wire',
      language: 'en',
      publishedDate: dates[1],
      relatedSecurities: [sdk.markets.resolve(symbol)],
    };
  add(
    sdk,
    'news.stock',
    () =>
      ['a', 'b', 'c'].map((id) => ({
        ...common,
        nativeId: id,
        url: 'https://example.org/article?utm_source=' + id,
      })),
    'one'
  );
  add(
    sdk,
    'news.stock',
    () => [
      { ...common, url: 'https://example.org/update', supersedes: 'a' },
      { ...common, publisher: 'Other', url: 'https://other.example/story' },
      { ...common, publisher: 'Third', url: 'https://third.example/story' },
    ],
    'two'
  );
  add(
    sdk,
    'news.stock',
    () => {
      throw new Error('offline');
    },
    'three'
  );
  const result = await sdk.news.stock(
    symbol,
    { ...period, mode: 'merge' },
    { source: ['one', 'two', 'three'] }
  );
  expect(result.items).toHaveLength(4);
  expect(result.items.every((i) => i.kind === 'earnings')).toBe(true);
  expect(result.items.find((r) => r.publisher === 'Wire' && !r.supersedes)?.evidenceIds).toHaveLength(3);
  expect(result.coverage.partial).toBe(true);
});

it('CLI converts comma lists and method limits without sending any data to the network', async () => {
  const { dispatch } = await import('../../src/cli/dispatch');
  const { toCommandSpec } = await import('../../src/spec/derive-cli');
  const match = {
    spec: toCommandSpec(RESEARCH_METHODS.find((m) => m.toolName === 'get_financial_metrics')!),
    rest: ['US:AAPL'],
  };
  const invoke = vi.fn().mockResolvedValue({});
  await dispatch({ financial: { metrics: invoke } } as any, match.spec, {
    positional: match.rest,
    options: { fields: 'fcf, revenue', limit: '3' },
  });
  expect(invoke).toHaveBeenCalledWith('US:AAPL', { fields: ['fcf', 'revenue'], limit: 3 });
});
it('respects actual market holidays rather than counting Monday–Friday', async () => {
  const sdk = instance();
  const days = ['2025-01-06', '2025-01-07', '2025-01-08', '2025-01-10'];
  add(sdk, 'valuation.history', () =>
    days.map((tradeDate) => ({ tradeDate, currency: 'USD', peTTM: 12 }))
  );
  const res = await sdk.valuation.percentiles(
    symbol,
    { startDate: days[0], endDate: days[3], fields: ['peTTM'], minSamples: 4 },
    route
  );
  expect(res.items[0]).toMatchObject({ coverageRatio: 1, validCount: 4, percentilePct: 50 });
});
it('derives from unadjusted bars with known share intervals and filters facts published after the close', async () => {
  const sdk = instance();
  const shares = {
    from: '2024-01-01',
    to: '2025-04-30',
    publishedDate: '2023-12-15',
    scope: 'single_class',
    shares: 100000000,
  };
  add(sdk, 'valuation.shares', () => [shares]);
  add(sdk, 'financial.facts', () => [
    { ...flows, values: { netIncomeToParent: 60000000 } },
    { ...flows, values: { netIncomeToParent: 30000000 }, publishedDate: '2025-03-03' },
  ]);
  const fetch = add(sdk, 'kline.us.history', () =>
    ['2025-03-03', '2025-03-04'].map((date) => ({ date, code: 'AAPL', close: 12, currency: 'USD' }))
  );
  const result = await sdk.valuation.history(
    symbol,
    { startDate: '2025-03-03', endDate: '2025-03-04', fields: ['peTTM', 'marketCap'], basis: 'derived' },
    route
  );
  expect(fetch.mock.calls[0][0]).toMatchObject({ options: { adjust: '', period: 'daily' } });
  expect(result.items.map((r) => r.peTTM)).toEqual([20, 40]);
  expect(result.items[0].marketCap).toBe(1200000000);
});
it('refuses a cross-currency calculation without a verifiably published FX rate', async () => {
  const sdk = instance();
  add(sdk, 'valuation.shares', () => [
    {
      from: '2024-01-01',
      to: '2025-04-30',
      publishedDate: '2023-12-15',
      scope: 'single_class',
      shares: 100000000,
    },
  ]);
  add(sdk, 'financial.facts', () => [{ ...flows, currency: 'CNY' }]);
  add(sdk, 'kline.hk.history', () => [
    { date: '2025-03-03', code: '00700', close: 12, currency: 'HKD' },
  ]);
  const result = await sdk.valuation.history(
    'HK:00700',
    { startDate: '2025-03-03', endDate: '2025-03-03', fields: ['peTTM'], basis: 'derived' },
    route
  );
  expect(result.items[0]).toMatchObject({ peTTM: null, reasons: { peTTM: 'fx_unavailable' } });
});
it('rejects unsupported requests and aborts before consulting providers', async () => {
  const sdk = instance(),
    fetch = add(sdk, 'news.stock', () => []);
  await expect(sdk.news.stock(symbol, { startDate: period.startDate }, route)).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  await expect(
    sdk.news.stock(symbol, period, { ...route, signal: AbortSignal.abort() })
  ).rejects.toMatchObject({ code: 'ABORTED' });
  await expect(sdk.financial.metrics(symbol, { fields: [] })).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  await expect(
    sdk.holdings.bySecurity(symbol, { periodEnd: '2024-01-01', holderIds: [] })
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  expect(fetch).not.toHaveBeenCalled();
});
it('paginates immutable filings in another instance and rejects changed versions', async () => {
  const create = (value: number) => {
    const sdk = instance();
    add(sdk, 'holdings.positions', (q) =>
      [1, 2, 3].map((line) => ({
        line,
        filingId: q.filingId,
        nativeSecurityId: 'asset',
        marketValue: value,
        quantity: 1,
        security: null,
      }))
    );
    return sdk;
  };
  const first = await create(2).holdings.positions('US:fixture:01', { pageSize: 1 }, route);
  const second = { pageSize: 1, pageToken: first.nextPageToken! };
  expect((await create(2).holdings.positions('US:fixture:01', second, route)).items[0].line).toBe(2);
  await expect(create(7).holdings.positions('US:fixture:01', second, route)).rejects.toMatchObject({
    details: { reason: 'cursor_mismatch' },
  });
});

it('derives PB even when no trailing flow period exists and ignores future stock-count data', async () => {
  const sdk = instance();
  const lots = [
    {
      from: '2025-01-01',
      to: '2025-03-31',
      publishedDate: '2024-12-25',
      scope: 'single_class',
      shares: 100,
    },
  ];
  add(sdk, 'valuation.shares', () => lots);
  add(sdk, 'financial.facts', () => [balance('2024-12-31', 900)]);
  add(sdk, 'kline.us.history', () => [{ date: '2025-03-03', code: 'AAPL', close: 16, currency: 'USD' }]);
  const get = () =>
    sdk.valuation.history(
      symbol,
      { startDate: '2025-03-03', endDate: '2025-03-03', fields: ['pb'], basis: 'derived' },
      route
    );
  expect((await get()).items[0].pb).toBe(2);
  lots[0].publishedDate = '2025-03-04';
  expect(await get()).toMatchObject({ items: [], coverage: { partial: true } });
});
it('avoids mixing providers under a forced source, respects a strict field list', async () => {
  const sdk = instance();
  add(sdk, 'valuation.history', () => prices.map((x) => ({ ...x, pb: null })), 'notEnough');
  const other = add(sdk, 'valuation.history', () => prices, 'complete');
  const read = (source: string[]) =>
    sdk.valuation.history(
      symbol,
      { ...period, basis: 'provider', fields: ['pb'] },
      { source, requiredFields: ['pb'] }
    );
  await expect(read(['notEnough'])).rejects.toThrow();
  expect(other).not.toHaveBeenCalled();
  expect((await read(['notEnough', 'complete'])).items[0].pb).toBe(1);
});
it('never counts future announcements or cancelled versions by default', async () => {
  const sdk = instance();
  add(sdk, 'calendar.events', () => [
    {
      kind: 'earnings',
      eventId: 'D',
      effectiveDate: dates[1],
      publishedDate: '2024-12-01',
      status: 'confirmed',
    },
    {
      kind: 'earnings',
      eventId: 'D',
      effectiveDate: dates[1],
      publishedDate: '2024-12-27',
      status: 'cancelled',
    },
    {
      kind: 'earnings',
      eventId: 'F',
      effectiveDate: dates[1],
      publishedDate: '2025-01-02',
      status: 'confirmed',
    },
  ]);
  const result = await sdk.calendar.events(
    { ...period, symbols: [symbol], kinds: ['earnings'], asOf: '2024-12-31' },
    route
  );
  expect(result.items).toEqual([]);
});
it('does not accept a continuation in a different SDK instance for changing stock news', async () => {
  const sdk = instance();
  add(sdk, 'news.stock', () =>
    Array.from({ length: 100 }, (_, i) => ({
      title: 'Title ' + i,
      publisher: 'Publisher',
      publishedDate: dates[1],
      url: 'https://example.org/' + i,
      language: 'en',
      summary: 'x'.repeat(1300),
      relatedSecurities: [sdk.markets.resolve(symbol)],
    }))
  );
  const first = await sdk.news.stock(symbol, { ...period, limit: 100 }, route);
  expect(first.coverage.hasNext).toBe(true);
  expect(first.items.length).toBeLessThan(100);
  expect(JSON.stringify(first).length).toBeLessThan(80000);
  const second = await sdk.news.stock(
    symbol,
    { ...period, limit: 100, pageToken: first.nextPageToken! },
    route
  );
  const combined = [...first.items, ...second.items];
  expect(new Set(combined.map((r) => r.id)).size).toBe(combined.length);
  expect(first.evidence.every((e) => first.items.some((i) => i.evidenceIds.includes(e.id)))).toBe(true);
});
