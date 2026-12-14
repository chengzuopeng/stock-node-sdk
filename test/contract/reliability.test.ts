import { afterEach, expect, it, vi } from 'vitest';
import { validateSseYear } from '../../src/adapters/sseCalendar';
import { quoteClock, StockNodeSDK, type StockNodeSDKOptions } from '../../src';

const now = Date.parse('2026-12-11T06:00:00Z');
const clients: StockNodeSDK[] = [];
function client(config: StockNodeSDKOptions = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  const sdk = new StockNodeSDK({
    ...config,
    fetchImpl: async () => {
      throw Error('offline');
    },
  });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(clients.splice(0).map((s) => s.close()));
});
const quote = (code: string, timestamp: number | null, source = 'primary') => ({
  code,
  market: 'CN',
  timestamp,
  source,
  price: 10,
  changePercent: 2,
  name: 'test',
  assetType: 'stock',
});
const adapter = {
  id: 'primary',
  provider: 'primary',
  priority: 1,
  capability: 'quotes.cn',
  providedFields: new Set(['price']),
  supports: () => true,
};
const route = {
  source: ['primary', 'backup'],
  freshness: 'latest',
  maxAge: 60_000,
  allowStale: false,
} as const;

it('re-requests only expired instruments and reports their actual provider', async () => {
  const sdk = client();
  sdk.registerAdapter({
    ...adapter,
    fetch: async () => [quote('600519', now), quote('000001', now - 86400000)],
  });
  const fallback = vi.fn(async ({ codes }: { codes: string[] }) =>
    codes.map((c) => quote(c, now - 5000, 'backup'))
  );
  sdk.registerAdapter({ ...adapter, id: 'backup', provider: 'backup', fetch: fallback });
  const { data, meta } = await sdk.withQuality(() => sdk.quotes.get(['600519', '000001'], route));
  expect(fallback.mock.calls[0][0].codes).toEqual(['sz000001']);
  expect(data.quotes[1]).toMatchObject({
    source: 'backup',
    delaySeconds: 5,
    stale: false,
    freshnessStatus: 'fresh',
  });
  expect(meta).toMatchObject({ degraded: true, partial: false, sources: ['primary', 'backup'] });
});

it('distinguishes insufficient history from a complete twenty-session average', async () => {
  const sdk = client({ routing: { forcedSource: 'primary' } });
  sdk.registerAdapter({ ...adapter, fetch: async () => [quote('600519', now)] });
  sdk.registerAdapter({
    ...adapter,
    id: 'bars',
    capability: 'kline.cn.history',
    fetch: async () =>
      Array.from({ length: 19 }, (_, i) => ({
        date: new Date(Date.UTC(2026, 10, 16 + i + Math.floor(i / 5) * 2)).toISOString().slice(0, 10),
        close: 100,
      })),
  });
  const { data, meta } = await sdk.withQuality(() => sdk.agent.stockOverview('600519'));
  expect(data.history.meanClose20).toBeNull();
  expect(meta.partial).toBe(true);
  expect(meta.issues).toContainEqual(expect.objectContaining({ code: 'insufficient_history' }));
});

it.each([
  ['CN', '2026-12-11T04:05Z', '2026-12-11T03:30Z', 'break'],
  ['CN', '2026-12-12T03:00Z', '2026-12-11T07:00Z', 'closed'],
  ['CN', '2026-10-01T03:00Z', '2026-09-30T07:00Z', 'closed'],
  ['HK', '2026-12-24T07:00Z', '2026-12-24T04:00Z', 'post_market'],
  ['US', '2026-11-27T20:00Z', '2026-11-27T18:00Z', 'post_market'],
  ['US', '2026-07-06T12:00Z', '2026-07-02T20:00Z', 'pre_market'],
])('anchors %s at its last published close on %s', (market, time, last, phase) => {
  const clock = quoteClock(client().markets.get(market), 60000, Date.parse(time));
  expect(clock({ timestamp: Date.parse(last) })).toMatchObject({
    stale: false,
    delaySeconds: 0,
    marketSession: phase,
  });
  expect(clock({ timestamp: Date.parse(last) - 61000 }).stale).toBe(true);
});
it('keeps future timestamps, missing schedules and suspensions distinct', () => {
  const market = client().markets.get('CN');
  const clock = quoteClock(market, 0, now);
  expect(clock({ timestamp: now + 1000 }).stale).toBeNull();
  expect(clock({ timestamp: null, suspended: true }).freshnessStatus).toEqual('suspended');
  expect(quoteClock(market, 0, Date.parse('2099-01-01'))({ timestamp: now }).stale).toBeNull();
  const pre = quoteClock(client().markets.get('US'), 60000, Date.parse('2026-07-06T12:00Z'));
  expect(
    pre({ timestamp: Date.parse('2026-07-06T11:45Z'), session: 'pre_market', feedStatus: 'delayed' })
  ).toMatchObject({ delaySeconds: 900, feedStatus: 'delayed', stale: true });
});
it('chooses the newest stale quote only when explicitly permitted', async () => {
  const sdk = client();
  sdk.registerAdapter({ ...adapter, fetch: async () => [quote('600519', now - 180000)] });
  sdk.registerAdapter({
    ...adapter,
    id: 'backup',
    provider: 'backup',
    fetch: async () => [quote('600519', now - 120000, 'backup')],
  });
  const strict = await sdk.withQuality(() => sdk.quotes.get(['600519'], route));
  expect(strict.data.quotes).toHaveLength(0);
  expect(strict.meta.issues[0].code).toBe('stale');
  const best = await sdk.withQuality(() => sdk.quotes.get(['600519'], { ...route, allowStale: true }));
  expect(best.data.quotes[0]).toMatchObject({ source: 'backup', stale: true, delaySeconds: 120 });
  expect(best.meta).toMatchObject({ partial: true, sources: ['backup'] });
  expect((await sdk.quotes.get(['600519'], { source: route.source })).quotes[0].source).toBe('primary');
  await expect(sdk.quotes.get(['600519'], { maxAge: -1 })).rejects.toThrow();
});
it('annotates bad bars, missing trading days and known exceptions without filling them', async () => {
  const sdk = client();
  const bar = { open: 10, low: 9, high: 12, close: 11 };
  sdk.registerAdapter({
    ...adapter,
    capability: 'kline.cn.history',
    fetch: async () => [
      { ...bar, date: '2026-12-03' },
      { ...bar, date: '2026-12-03' },
      { ...bar, high: 7, date: '2026-12-05' },
    ],
  });
  const get = () =>
    sdk.kline.history(
      { symbol: '600519', startDate: '2026-12-01', endDate: '2026-12-08' },
      { source: 'primary' }
    );
  const result = await sdk.withQuality(get, {
    listedOn: '2026-12-02',
    suspendedDates: ['2026-12-04'],
    minBars: 5,
  });
  expect(result.data).toHaveLength(3);
  expect(result.meta.issues.map((i) => i.code)).toEqual(
    expect.arrayContaining([
      'non_trading_day',
      'suspended',
      'before_listing',
      'duplicate',
      'invalid_bar',
      'insufficient_history',
    ])
  );
  expect(result.meta.issues.find((i) => i.code === 'missing_session')?.examples).toEqual([
    '2026-12-02',
    '2026-12-07',
    '2026-12-08',
  ]);
});
it('checks reporting frequency, core fields and known page totals', async () => {
  const sdk = client({ routing: { forcedSource: 'primary' } });
  sdk.registerAdapter({
    ...adapter,
    capability: 'financial.income',
    fetch: async () => [
      { reportDate: '2026-09-30', totalRevenue: 1, netProfit: null, filing: { period: 'quarterly' } },
      { reportDate: '2026-03-31', totalRevenue: 1, netProfit: 0, filing: { period: 'quarterly' } },
    ],
  });
  const { meta } = await sdk.withQuality(() => sdk.financial.income('AAPL'), { expectedRows: 3 });
  expect(meta.issues.map((i) => i.code)).toEqual(['missing_field', 'report_gap', 'page_gap']);
  const empty = await sdk.withQuality(async () => []);
  expect(empty.meta).toMatchObject({ status: 'empty', partial: false });
});
it('introspects active router constraints, credentials and live health without hitting the network', async () => {
  const sdk = client({ tushare: { token: '' }, routing: { disabledProviders: ['eastmoney'] } });
  expect(sdk.capabilities.list()).toContainEqual(expect.objectContaining({ id: 'quotes.cn' }));
  expect(sdk.capabilities.check('reference.indexWeights')).toMatchObject({
    available: false,
    reason: 'missing_credentials',
  });
  await expect(
    sdk.reference.indexWeights('000300', { startDate: '2026-01-02', endDate: '2026-03-02' })
  ).rejects.toMatchObject({ details: { reason: 'missing_credentials' } });
  expect(sdk.capabilities.describe('kline.history', { market: 'US' }).providers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ provider: 'eastmoney', reason: 'disabled' }),
      expect.objectContaining({
        provider: 'nasdaq',
        available: false,
        combinations: [{ period: 'daily', adjust: 'qfq', requiresStart: true }],
      }),
    ])
  );
  expect(
    sdk.capabilities.check('kline.history', { market: 'CN', adjust: 'qfq', source: 'sina' }).available
  ).toBe(false);
  expect(
    sdk.capabilities.check('kline.history', { market: 'CN', adjust: '', source: 'sina' }).available
  ).toBe(true);
  sdk.registerAdapter({ ...adapter, fetch: async () => [quote('600519', now)] });
  await sdk.quotes.get(['600519'], { source: 'primary' });
  expect(
    sdk.capabilities.describe('quotes.get').providers.find((p) => p.provider === 'primary')?.health
      ?.successRate
  ).toBe(1);
  const authorized = client({ tushare: { token: 'never-return-me' } });
  const detail = authorized.capabilities.describe('reference.indexWeights');
  expect(detail.available).toBe(true);
  expect(JSON.stringify(detail)).not.toContain('never-return-me');
});
it('rejects invalid calendar renewals', () => {
  const notice = 'https://www.sse.com.cn/disclosure/test.shtml';
  for (const closed of [['02-29'], ['03-05/03-01'], ['02-03', '02-03'], []]) {
    expect(() => validateSseYear('2027', { notice, closed })).toThrow();
  }
  expect(() => validateSseYear('2027', { notice: 'unverified', closed: ['01-01'] })).toThrow();
});
