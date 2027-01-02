import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CFB } from '@e965/xlsx';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it } from 'vitest';
import { UpstreamEmptyError } from '../../src/core';
import { StockNodeSDK } from '../../src/sdk';
import { server } from '../mocks/server';

const clients: StockNodeSDK[] = [];
function client(tdxArchivePath?: string) {
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 }, tdxArchivePath });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  for (const sdk of clients.splice(0)) await sdk.close();
});
const days = { startDate: '2025-01-02', endDate: '2025-01-03' };
const free = 'https://free-api.tickflow.org/v1/klines';
const series = {
  symbol: '600519.SH',
  timestamp: [Date.parse('2025-01-03T00:00+08:00'), Date.parse('2025-01-02T00:00+08:00')],
  open: [10, 9],
  close: [11, 10],
  high: [12, 10],
  low: [10, 8],
  volume: [30, 20],
  amount: [33000, 18000],
};

it.each([
  ['daily', 'qfq', '1d', 'forward'],
  ['weekly', 'hfq', '1w', 'backward'],
  ['monthly', '', '1M', 'none'],
] as const)(
  'uses the public %s series without changing adjustment or Shanghai dates',
  async (period, adjust, p, a) => {
    const sdk = client();
    let req: Request | undefined;
    server.use(
      http.get(free, ({ request }) => {
        req = request;
        return HttpResponse.json({ data: { ...series, period: p, adjust: a } });
      })
    );
    const rows = await sdk.kline.cn('600519', { ...days, period, adjust }, { source: 'tickflow' });
    expect(req!.headers.has('authorization')).toBe(false);
    expect(Object.fromEntries(new URL(req!.url).searchParams)).toEqual({
      symbol: '600519.SH',
      period: p,
      adjust: a,
      count: '10000',
      start_time: String(series.timestamp[1]),
      end_time: String(series.timestamp[0] + 86_399_999),
    });
    expect(rows[0]).toMatchObject({
      date: days.startDate,
      code: '600519',
      timestamp: series.timestamp[1],
      change: null,
      turnoverRate: null,
    });
    expect(rows[1]).toMatchObject({
      date: days.endDate,
      volume: 30,
      close: 11,
      amount: 33000,
      changePercent: 10,
    });
  }
);

it.each([
  { symbol: '000001.SZ' },
  { adjust: 'none' },
  { close: [10] },
  { timestamp: [series.timestamp[0], series.timestamp[0]] },
])('rejects mismatched TickFlow columns or series %o', async (bad) => {
  server.use(http.get(free, () => HttpResponse.json({ data: { ...series, ...bad } })));
  await expect(client().kline.cn('600519', days, { source: 'tickflow' })).rejects.toThrow();
});

function bar(date: number) {
  const b = Buffer.alloc(32);
  [date, 1023, 1150, 995, 1100].forEach((n, i) => b.writeUInt32LE(n, i * 4));
  b.writeFloatLE(101005.5, 20);
  b.writeUInt32LE(10000, 24);
  return b;
}
function zip(files: Record<string, Buffer>): Buffer {
  const cfb = CFB.utils.cfb_new();
  for (const [path, data] of Object.entries(files)) CFB.utils.cfb_add(cfb, path, data);
  return CFB.write(cfb, { fileType: 'zip', type: 'buffer', compression: true });
}
const archive = 'https://data.tdx.com.cn/vipdoc/hsjday.zip';
const data = zip({
  'vipdoc/sh/lday/sh600519.day': Buffer.concat([bar(20250102), bar(20250103), bar(20250106)]),
  'sz/lday/sz000001.day': bar(20250102),
  'bj/lday/bj920001.day': bar(20250102),
  'sh/lday/sh000001.day': bar(20250102),
  'sh/lday/sh510300.day': bar(20250102),
});

it('times out and cancels a stalled archive body even when fetch ignores the request signal', async () => {
  let cancelled = false;
  const sdk = new StockNodeSDK({
    retry: { maxRetries: 0 },
    timeout: 100,
    fetchImpl: async () =>
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          },
        })
      ),
  });
  clients.push(sdk);
  await expect(sdk.batch.cnHistory(days)).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(cancelled).toBe(true);
}, 3000);

it('checks the same market and security as a history request', async () => {
  const sdk = client();
  for (const [symbol, market] of [
    ['CN:600519', 'cn'],
    ['HK:00700', 'hk'],
    ['US:AAPL', 'us'],
    ['AAPL', 'us'],
  ]) {
    const query = { symbol, source: 'tickflow' };
    expect(sdk.capabilities.check('kline.history', query)).toMatchObject({
      id: 'kline.' + market + '.history',
      providers: ['tickflow'],
    });
  }
  expect(
    sdk.capabilities.check('kline.history', {
      symbol: 'HK:00700',
      market: 'US',
    }).available
  ).toBe(false);
  expect(
    sdk.capabilities.check('batch.cnHistory', {
      symbol: '600519',
      exchange: 'SZSE',
    }).available
  ).toBe(false);
  expect(sdk.capabilities.check('batch.cnHistory', { exchange: 'SZSE' }).available).toBe(true);
  expect(sdk.capabilities.check('batch.cnHistory', { adjust: 'qfq' }).available).toBe(false);
  await expect(
    sdk.kline.history({ symbol: 'US:AAPL', assetType: 'index', ...days }, { source: 'tickflow' })
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
});

it('continues to the next eligible source on an empty TickFlow response', async () => {
  const sdk = client();
  server.use(
    http.get(free, () =>
      HttpResponse.json({
        data: {
          symbol: '600519.SH',
          timestamp: [],
          open: [],
          high: [],
          low: [],
          close: [],
          volume: [],
        },
      })
    )
  );
  sdk.registerAdapter({
    id: 'test:history',
    provider: 'test',
    capability: 'kline.cn.history',
    priority: 100,
    supports: () => true,
    providedFields: new Set(['close']),
    fetch: async () => [{ code: '600519', date: days.startDate, close: 10 }],
  });
  const result = await sdk.withMeta(() =>
    sdk.kline.cn('600519', days, { source: ['tickflow', 'test'] })
  );
  expect(result.trace?.selectedProvider).toBe('test');
  expect(result.data).toHaveLength(1);
  await expect(sdk.kline.cn('600519', days, { source: 'tickflow' })).resolves.toEqual([]);
});

it('downloads a single zip for the inclusive market window and excludes funds and indices', async () => {
  let calls = 0;
  server.use(
    http.get(archive, () => {
      calls++;
      return new HttpResponse(Uint8Array.from(data));
    })
  );
  const rows = await client().batch.cnHistory(days);
  expect(calls).toBe(1);
  expect(rows.map((r) => r.symbol)).toEqual(['000001.SZ', '600519.SH', '920001.BJ', '600519.SH']);
  expect(rows[3]).toMatchObject({
    tradeDate: days.endDate,
    exchange: 'SSE',
    code: '600519',
    open: 10.23,
    high: 11.5,
    low: 9.95,
    close: 11,
    volume: 10000,
    amount: 101005.5,
    prevClose: null,
    peTtm: null,
    source: 'tdx',
  });
});

it('reuses a local TDX archive without network traffic and rejects truncated daily records', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tdx-test-'));
  try {
    const path = join(dir, 'hsjday.zip');
    await writeFile(path, data);
    const sdk = client(path);
    const rows = await sdk.batch.cnHistory({
      ...days,
      symbols: ['CN:600519', '600519.SH'],
      exchange: 'SSE',
    });
    expect(rows.map((r) => r.tradeDate)).toEqual([days.startDate, days.endDate]);
    await writeFile(path, zip({ 'sh600519.day': Buffer.alloc(31) }));
    await expect(sdk.batch.cnHistory(days)).rejects.toThrow();
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
it('bounds whole-market reads and validates security filters before downloading', async () => {
  const sdk = client();
  for (const q of [
    { ...days, endDate: '2025-02-02' },
    { ...days, adjust: 'qfq' },
    { ...days, period: 'monthly' },
    { ...days, symbols: ['AAPL'] },
    { ...days, symbols: ['510300.SH'] },
    { ...days, symbols: ['sh000001'] },
    { ...days, symbols: [] },
    { ...days, symbols: ['600519'], exchange: 'SZSE' as const },
  ]) {
    await expect(sdk.batch.cnHistory(q)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  }
});

it.each([
  ['US', 'AAPL', 'USD', '-04:00'],
  ['HK', '00700', 'HKD', '+08:00'],
] as const)(
  'retains %s local trading dates and currency',
  async (market, code, currency, offset) => {
    const ticker = code + '.' + market;
    const timestamp = Date.parse('2026-06-01T00:00:00' + offset);
    let query: URLSearchParams | undefined;
    server.use(
      http.get(free, ({ request }) => {
        query = new URL(request.url).searchParams;
        return HttpResponse.json({
          data: {
            symbol: ticker,
            timestamp: [timestamp],
            open: [10],
            high: [11],
            low: [9],
            close: [10.5],
            volume: [100],
          },
        });
      })
    );
    const rows = await client().kline.history(
      { symbol: market + ':' + code, startDate: '2026-06-01', endDate: '2026-06-01', adjust: '' },
      { source: 'tickflow' }
    );
    expect(query?.get('symbol')).toBe(ticker);
    expect(query?.get('start_time')).toBe(String(timestamp));
    expect(rows[0]).toMatchObject({
      timestamp,
      code,
      currency,
      date: '2026-06-01',
      amount: null,
      volume: 100,
    });
  }
);

it('automatically uses TickFlow after an unavailable primary without changing adjustment', async () => {
  const sdk = client();
  sdk.registerAdapter({
    id: 'test:history',
    provider: 'test',
    capability: 'kline.cn.history',
    priority: 1,
    supports: () => true,
    providedFields: new Set(['close']),
    fetch: async () => {
      throw new UpstreamEmptyError('unavailable');
    },
  });
  server.use(http.get(free, () => HttpResponse.json({ data: { ...series, adjust: 'backward' } })));
  const result = await sdk.withMeta(() =>
    sdk.kline.cn('600519', { ...days, adjust: 'hfq' }, { source: ['test', 'tickflow'] })
  );
  expect(result.trace?.selectedProvider).toBe('tickflow');
  expect(result.data).toHaveLength(2);
  expect(
    sdk.capabilities.check('kline.history', { symbol: '600519', requiredFields: ['turnoverRate'] })
      .providers
  ).not.toContain('tickflow');
});
