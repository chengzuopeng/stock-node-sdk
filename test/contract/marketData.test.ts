import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { StockNodeSDK } from '../../src';
import { server } from '../mocks/server';
import { NODE_MCP_TOOLS } from '../../src/mcp';
import { parseFullQuote } from '../../src/providers/tencent/parsers';

const clients: StockNodeSDK[] = [];
const client = () => {
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });
  clients.push(sdk);
  return sdk;
};
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(clients.splice(0).map((c) => c.close()));
});
const adapter = {
  priority: 1,
  provider: 'fixture',
  id: 'fixture',
  providedFields: new Set(),
  supports: () => true,
};
const route = { source: 'fixture' };
const fields = [
  'prevClose',
  'volume',
  'amount',
  'marketCap',
  'peTTM',
  'pe',
  'pb',
  'bid',
  'ask',
  'ps',
  'dividendYield',
  'tradingStatus',
] as const;
it('keeps original Eastmoney precision, nulls and different PE conventions without changing legacy units', async () => {
  const sdk = client();
  server.use(
    http.get(
      /^https:\/\/(.*\.)?push2(delay)?\.eastmoney\.com\/api\/qt\/ulist\.np\/get/,
      ({ request }) => {
        expect(new URL(request.url).searchParams.get('fields')).toContain('f115');
        return HttpResponse.json({
          data: {
            diff: [
              {
                f12: '600519',
                f13: 1,
                f14: 'name',
                f2: 20,
                f5: 123,
                f6: 12345.67,
                f20: 123456789,
                f9: 13.2,
                f115: 12.3,
                f23: '-',
                f18: 19,
              },
            ],
          },
        });
      }
    )
  );
  const { quotes } = await sdk.quotes.get(['600519'], { source: 'eastmoney', fields });
  expect(quotes[0]).toMatchObject({
    marketCap: 123456789,
    peTTM: 12.3,
    pe: 13.2,
    volume: 12300,
    amount: 12345.67,
    pb: null,
    ps: null,
    bid: null,
    ask: null,
    dividendYield: null,
    prevClose: 19,
    currency: 'CNY',
  });
  expect(quotes[0]).not.toHaveProperty('open');
  expect((await sdk.quotes.cn(['600519'], { source: 'eastmoney' }))[0]).toMatchObject({
    volume: 123,
    amount: 1.23,
    totalMarketCap: 1.23,
    pe: 13.2,
  });
});
it('applies CN lots, 万, 亿, top of book and nullable inputs only where appropriate', async () => {
  const sdk = client();
  const input = Array(75).fill('');
  Object.assign(input, {
    0: '1',
    1: 'name',
    2: '600519',
    3: '99',
    4: '96',
    6: '13',
    9: '98',
    19: '100',
    37: '8.5',
    39: '19',
    45: '4.5',
  });
  sdk.registerAdapter({
    ...adapter,
    capability: 'quotes.cn',
    fetch: async () => [parseFullQuote(input)],
  });
  const { quotes } = await sdk.quotes.get(['600519'], { ...route, fields: [...fields, 'open'] });
  expect(quotes[0]).toMatchObject({
    volume: 1300,
    amount: 85000,
    marketCap: 450000000,
    bid: 98,
    ask: 100,
    peTTM: 19,
    open: null,
  });
  const fetch = vi.fn(async () => [
    {
      code: 'AAPL',
      market: 'US',
      name: 'Apple',
      price: 12,
      volume: 24,
      amount: 56,
      marketCap: 42,
      pe: 15,
      source: 'fixture',
      timestamp: null,
    },
  ]);
  sdk.registerAdapter({ ...adapter, id: 'us', capability: 'quotes.us', fetch });
  const output = await sdk.quotes.get(['US:AAPL'], { ...route, fields });
  expect(output.quotes[0]).toMatchObject({
    currency: 'USD',
    volume: 24,
    amount: 56,
    marketCap: 42,
    peTTM: null,
  });
  await expect(sdk.quotes.get(['US:AAPL'], { ...route, fields: 'nonexistent' })).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('exposes the Tencent HK feed type without relying on quote age', async () => {
  const sdk = client();
  const f = Array(52).fill('');
  Object.assign(f, {
    0: '100',
    1: 'Tencent',
    2: '00700',
    3: '350',
    6: '123',
    37: '456',
    30: '2026/12/11 14:25:00',
  });
  server.use(
    http.get('https://qt.gtimg.cn/*', ({ request }) =>
      HttpResponse.text(
        request.url.includes('r_hk') ? 'v_pv_none_match="1";' : 'v_hk00700="' + f.join('~') + '";'
      )
    )
  );
  const result = await sdk.quotes.get(['HK:700'], { source: 'tencent', fields: 'volume,amount' });
  expect(result.quotes[0]).toMatchObject({ feedStatus: 'delayed', volume: 123, amount: 456 });
});

const chartUrl = 'https://query1.finance.yahoo.com/v8/finance/chart/:ticker';
function chart(symbol: string, minutes: string[], interval = '1m') {
  const values = minutes.map(() => 100);
  return HttpResponse.json({
    chart: {
      result: [
        {
          meta: { symbol, currency: symbol.endsWith('.HK') ? 'HKD' : 'USD', dataGranularity: interval },
          timestamp: minutes.map((m) => Date.parse(m) / 1000),
          indicators: {
            quote: [{ open: values, close: values, high: values, low: values, volume: values }],
          },
        },
      ],
    },
  });
}
it('routes legacy HK and unified HK minutes to a matching raw backup, never across adjustments', async () => {
  const sdk = client();
  const seen: string[] = [];
  server.use(
    http.get(chartUrl, ({ params, request }) => {
      const url = new URL(request.url);
      seen.push(url.searchParams.get('interval')!);
      return chart(String(params.ticker), ['2026-12-11T03:00Z', '2026-12-11T04:30Z'], '5m');
    })
  );
  sdk.registerAdapter({
    ...adapter,
    capability: 'kline.hk.minute',
    probeFallbackOnEmpty: true,
    fetch: async () => [],
  });
  const fallback = { source: ['fixture', 'yahoo'] };
  const result = await sdk.withQuality(() =>
    sdk.kline.minute({ symbol: 'HK:00700', period: '5' }, fallback)
  );
  expect(result.meta).toMatchObject({ sources: ['yahoo'], degraded: true });
  expect(result.data).toHaveLength(1);
  expect(result.data[0]).toMatchObject({
    code: '00700',
    currency: 'HKD',
    time: '2026-12-11 11:00',
    source: 'yahoo',
    adjust: '',
    amount: null,
  });
  const old = await sdk.kline.hkMinute('00700', { period: '5', adjust: '' }, { source: 'yahoo' });
  expect(old[0]).toMatchObject({ close: 100, time: '2026-12-11 11:00' });
  for (const adjust of ['qfq', 'hfq'] as const)
    await expect(
      sdk.kline.minute(
        { symbol: 'HK:700', period: '5', adjust },
        { source: 'yahoo', strictCapabilities: false }
      )
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  expect(seen).toEqual(['5m', '5m']);
});
it('marks US extended hours using the exchange clock through daylight saving and half days', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.parse('2026-11-27T23:00Z'));
  const sdk = client();
  server.use(
    http.get(chartUrl, ({ request, params }) => {
      expect(params.ticker).toBe('BRK-B');
      const paramsIn = new URL(request.url).searchParams;
      expect(paramsIn.get('includePrePost')).toBe('true');
      expect(paramsIn.get('period1')).toEqual(String(Date.parse('2026-11-27T05:00Z') / 1000));
      return chart('BRK-B', ['2026-11-27T14:00Z', '2026-11-27T15:30Z', '2026-11-27T18:15Z']);
    })
  );
  const data = await sdk.kline.intraday({
    symbol: 'US:BRK.B',
    extended: true,
    startDate: '2026-11-27',
    endDate: '2026-11-27',
  });
  expect(data.map((row) => row.session)).toEqual(['pre_market', 'regular', 'post_market']);
  expect(data[0]).toMatchObject({ tz: 'America/New_York', time: '2026-11-27 09:00', code: 'BRK.B' });
  sdk.registerAdapter({
    ...adapter,
    capability: 'kline.us.minute',
    fetch: async () => [bar('2026-07-01T13:31Z')],
  });
  expect((await sdk.kline.minute({ symbol: 'US:AAPL' }, route))[0].time).toEqual('2026-07-01 09:31');
});
function bar(instant: string) {
  return { open: 10, close: 11, high: 12, low: 9, volume: 120, timestamp: Date.parse(instant) };
}
it('rejects a mismatched Yahoo ticker and impossible minute parameters', async () => {
  const sdk = client();
  server.use(http.get(chartUrl, () => chart('MSFT', ['2026-11-27T15:30Z'])));
  await expect(sdk.kline.intraday({ symbol: 'US:AAPL', extended: true })).rejects.toMatchObject({
    code: 'UPSTREAM_ERROR',
  });
  for (const options of [
    { period: '1', adjust: 'qfq' },
    { extended: true },
    { period: '10' },
    { startDate: '2026-02-30' },
    { endDate: '2026-11-10 27:01' },
    { ndays: 6 },
  ]) {
    await expect(sdk.kline.minute({ symbol: '600519', ...options } as never)).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  }
  expect(
    sdk.capabilities.check('kline.minute', { market: 'US', period: '15', source: 'yahoo', adjust: 'qfq' })
      .available
  ).toBe(false);
});
it.each(['1', '5', '15', '30', '60'] as const)(
  'normalizes and orders %s minute bars without duplicate times',
  async (period) => {
    const sdk = client();
    const a = bar('2026-12-11T03:00Z'),
      b = bar('2026-12-11T04:00Z'),
      c = bar('2026-12-11T05:01Z');
    sdk.registerAdapter({ ...adapter, capability: 'kline.cn.minute', fetch: async () => [c, b, a, a] });
    const data = await sdk.kline.minute({ symbol: 'CN:600519', period }, route);
    expect(data.map((b) => b.time)).toEqual(['2026-12-11 11:00', '2026-12-11 13:01']);
    expect(data[0]).toMatchObject({ session: 'regular', period, currency: 'CNY', source: 'fixture' });
  }
);
it('restarts a whole history request on overlap conflicts and never mixes providers', async () => {
  const sdk = client();
  const startDate = '2025-01-01',
    endDate = '2026-03-31';
  const points = ['2025-01-02', '2025-12-30', '2026-02-03'];
  function install(provider: string, conflict: boolean) {
    const fetch = vi.fn(async ({ options }) =>
      points
        .filter((d) => d >= options.startDate && d <= options.endDate)
        .map((date) => ({
          date,
          close: conflict ? (options.startDate === startDate ? 20 : 30) : 10,
          source: provider,
        }))
    );
    sdk.registerAdapter({ ...adapter, provider, id: provider, capability: 'kline.us.history', fetch });
    return fetch;
  }
  const first = install('fixture', true),
    backup = install('backup', false);
  const input = { symbol: 'US:AAPL', startDate, endDate, adjust: 'hfq' } as const;
  const result = await sdk.withQuality(() => sdk.kline.history(input, { source: ['fixture', 'backup'] }));
  expect(first).toHaveBeenCalledTimes(2);
  expect(backup).toHaveBeenCalledTimes(2);
  expect(result.data.map((b) => b.date)).toEqual(points);
  expect(result.data.map((b) => b.close)).toEqual([10, 10, 10]);
  expect(result.meta.degraded).toBe(true);
  expect(backup.mock.calls.every(([arg]) => arg.options.adjust === 'hfq')).toBe(true);
  await expect(sdk.kline.history({ ...input, startDate: '2027-01-01' }, route)).rejects.toThrow();
});
it('deduplicates batch symbols, preserves order and errors, limits concurrency, honors abort', async () => {
  const sdk = client();
  let live = 0,
    peak = 0;
  const fetch = vi.fn(async ({ symbol }) => {
    peak = Math.max(peak, ++live);
    await new Promise((resolve) => setTimeout(resolve, 10));
    live--;
    return symbol === 'MSFT' ? [] : [{ code: symbol, close: 42, date: '2026-11-25' }];
  });
  sdk.registerAdapter({ ...adapter, capability: 'kline.us.history', fetch });
  const result = await sdk.withQuality(() =>
    sdk.kline.batch(['US:AAPL', 'US:MSFT', 'AAPL', 'BAD:WHAT', 'US:GOOG'], { concurrency: 2 }, route)
  );
  expect(peak).toBe(2);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(result.data.items.map((item) => item.error)).toEqual([
    null,
    'UPSTREAM_EMPTY',
    null,
    'INVALID_ARGUMENT',
    null,
  ]);
  expect(result.meta).toMatchObject({ partial: true, returned: 3, requested: 5 });
  await expect(sdk.kline.batch(['AAPL'], { concurrency: 9 })).rejects.toThrow();
  await expect(
    sdk.kline.batch(['AAPL'], {}, { ...route, signal: AbortSignal.abort() })
  ).rejects.toMatchObject({ code: 'ABORTED' });
});
it('exposes discovery, quote fields, bars and snapshots via generated MCP tools', async () => {
  const sdk = client();
  const tools = new Map(NODE_MCP_TOOLS.map((tool) => [tool.name, tool]));
  const check = await tools
    .get('check_capability')!
    .invoke(sdk, { capability: 'kline.history', market: 'CN', adjust: '' });
  expect(check).toMatchObject({ available: true });
  for (const name of [
    'get_quotes',
    'get_kline_minute',
    'get_kline_intraday',
    'get_kline_batch',
    'query_screener',
    'create_market_snapshot',
  ])
    expect(tools.get(name)).toBeDefined();
});

it('distinguishes Nasdaq transport failures from valid empty responses', async () => {
  const sdk = client();
  const url = 'https://api.nasdaq.com/api/quote/:code/info';
  server.use(http.get(url, () => new HttpResponse(null, { status: 403 })));
  await expect(sdk.quotes.get(['US:AAPL'], { source: 'nasdaq' })).rejects.toMatchObject({ status: 403 });
  server.use(http.get(url, () => HttpResponse.json({ data: null })));
  await expect(sdk.quotes.get(['US:AAPL'], { source: 'nasdaq' })).rejects.toMatchObject({
    code: 'UPSTREAM_EMPTY',
  });
});

it('retains recent rows per symbol and explicit errors when MCP limits a batch', async () => {
  const { toQualityToolResult } = await import('../../src/mcp/result');
  const sdk = client();
  const bars = Array.from({ length: 350 }, (_, i) => ({
    date: new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10),
    close: i,
    open: i,
    low: i,
    high: i,
  }));
  sdk.registerAdapter({ ...adapter, capability: 'kline.us.history', fetch: async () => bars });
  const result = await sdk.withQuality(() =>
    sdk.kline.batch(['US:AAPL', 'US:MSFT', 'BAD:XYZ'], {}, route)
  );
  const tool = NODE_MCP_TOOLS.find((t) => t.name === 'get_kline_batch')!;
  const body = JSON.parse(toQualityToolResult(result, true, tool.output).content[0].text);
  expect(body.meta).toMatchObject({ partial: true, truncated: true, returned: 2 });
  expect(body.data.items[2].error).toBe('INVALID_ARGUMENT');
  for (const item of body.data.items.slice(0, 2)) {
    expect(item.bars).toHaveLength(100);
    expect(item.bars.at(-1).close).toBe(349);
    expect(item.coverage).toMatchObject({ total: 350, returned: 100, truncated: true });
  }
  expect(result.data.items[0].bars).toHaveLength(350);
  expect(
    result.meta.issues.some(
      (issue) => issue.code === 'non_trading_day' && issue.examples[0] === 'US:MSFT'
    )
  ).toBe(true);
});
it('reports disabled fallback routes for nested minute lookups', async () => {
  const sdk = new StockNodeSDK({ klineFallback: false });
  clients.push(sdk);
  expect(sdk.capabilities.check('kline.minute', { market: 'US', extended: true }).available).toBe(false);
  expect(
    sdk.capabilities.check('kline.minute', { market: 'US', extended: true, source: 'yahoo' }).available
  ).toBe(true);
});
