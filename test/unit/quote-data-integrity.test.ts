import { expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { StockNodeSDK } from '../../src/index';

const sdk = () => new StockNodeSDK({ retry: { maxRetries: 0 }, overseas: false });
const emQuotes = /^https:\/\/(.*\.)?push2(delay)?\.eastmoney\.com\/api\/qt\/ulist\.np\/get/;
const emList = /^https:\/\/(.*\.)?push2(delay)?\.eastmoney\.com\/api\/qt\/clist\/get/;
const row = (f12: string, f13 = 106, f2 = 123.4) => ({ f12, f13, f2, f14: 'Example', f18: 120 });
const json = (diff: unknown[]) => HttpResponse.json({ data: { diff } });

it.each(['missing last page', 'empty middle page', 'duplicate page', 'page cap'])(
  'rejects incomplete Eastmoney pagination: %s',
  async (mode) => {
  const pages: number[] = [];
  server.use(http.get(emList, ({ request }) => {
    const pn = Number(new URL(request.url).searchParams.get('pn'));
    pages.push(pn);
    if (pn === 3 && mode === 'missing last page') return HttpResponse.json({ data: null });
    if (pn === 2 && mode === 'empty middle page') {
      return HttpResponse.json({ data: { total: 6, diff: [] } });
    }
    const page = pn === 2 && mode === 'duplicate page' ? 1 : pn;
    return HttpResponse.json({
      data: {
        total: mode === 'page cap' ? 2002 : 6,
        diff: [row(`60000${page * 2 - 1}`, 1), row(`60000${page * 2}`, 1)],
      },
    });
  }));
  await expect(sdk().batch.cn({}, { source: 'eastmoney' })).rejects.toMatchObject({
    code: 'UPSTREAM_EMPTY',
  });
  if (mode === 'page cap') expect(pages).toEqual([1]);
});

it('does not let a missing Sina price suppress a fresh Eastmoney quote', async () => {
  const line = 'var hq_str_gb_aapl="苹果,349.0800,1.90,2026-11-24 17:18:23,6.5200,347.8700,352.6000,345.4422,360.8300,242.3500,58588677,43820934,5072920971720,9.01,38.740000,0.00,0.00,0.00,0.00,14532259000,63,350.6700,0.46,1.59,Nov 24 04:18AM EST,Nov 23 04:00PM EST,342.5600,56826,1,2026,20450654974.7653,351.6500,349.0800,19909774.5150,349.5700,349.0800,0,0";'.replace('苹果,349.0800,', 'Apple,-,');
  let emCalls = 0;
  server.use(
    http.get('https://qt.gtimg.cn/*', () => HttpResponse.error()),
    http.get('https://hq.sinajs.cn/*', () => HttpResponse.text(line)),
    http.get(emQuotes, () => { emCalls++; return json([row('AAPL', 105, 350)]); })
  );
  const data = await sdk().quotes.us(['AAPL']);
  expect({ price: data[0]?.price, source: data[0]?.source, emCalls }).toEqual({ price: 350, source: 'eastmoney', emCalls: 1 });
});

it.each(['missing diff', 'placeholder'])('reprobes a stale Eastmoney secid: %s', async (mode) => {
  let first = true;
  const requests: string[][] = [];
  server.use(http.get(emQuotes, ({ request }) => {
    const secids = new URL(request.url).searchParams.get('secids')?.split(',') ?? [];
    requests.push(secids);
    const market = first ? 106 : 105;
    if (secids.includes(`${market}.ACME`)) return json([row('ACME', market)]);
    return mode === 'missing diff' ? HttpResponse.json({ data: null }) :
      json([{ f12: 'ACME', f13: 106, f2: '-', f14: '-', f18: '-' }]);
  }));
  const client = sdk();
  expect((await client.quotes.us(['ACME'], { source: 'eastmoney' }))[0]?.marketId).toBe('106');
  first = false;
  expect((await client.quotes.us(['ACME'], { source: 'eastmoney' }))[0]?.marketId).toBe('105');
  expect((await client.quotes.us(['ACME'], { source: 'eastmoney' }))[0]?.marketId).toBe('105');
  expect(requests).toEqual([
    ['105.ACME', '106.ACME', '107.ACME'], ['106.ACME'], ['105.ACME', '107.ACME'], ['105.ACME'],
  ]);
});

it.each([['BRK.B', 'BRK-B'], ['BRK-B', 'BRK.B']])(
  'returns one quote for equivalent class-share tickers, beginning with %s',
  async (first, second) => {
    let calls = 0;
    server.use(http.get(emQuotes, ({ request }) => {
      calls++;
      expect(new URL(request.url).searchParams.get('secids')).toBe('105.BRK_B,106.BRK_B,107.BRK_B');
      return json([row('BRK_B')]);
    }));
    const data = await sdk().quotes.us([first, second], { source: 'eastmoney' });
    expect(data.map((q) => q.code)).toEqual([first]);
    expect(calls).toBe(1);
  }
);

it('matches Tencent US exchange suffixes only against the requested key, preserving share classes', async () => {
  const line = (key: string, code: string) => {
    const fields = Array(38).fill('1');
    fields[0] = '200';
    fields[1] = 'Example';
    fields[2] = code;
    fields[30] = '2026-12-29 16:00:01';
    return `v_us${key}="${fields.join('~')}";`;
  };
  server.use(http.get('https://qt.gtimg.cn/*', () => HttpResponse.text([
    line('AAPL', 'AAPL.OQ'),
    line('BABA', 'BABA.N'),
    line('BRK.B', 'BRK.B.N'),
    line('MSFT', 'MSFT'),
    line('AMD', 'OTHER.OQ'),
  ].join('\n'))));
  const client = sdk();
  try {
    const result = await client.quotes.get(['US:AAPL', 'US:BABA', 'US:BRK.B', 'US:MSFT', 'US:AMD'], {
      source: 'tencent', freshness: 'any',
    });
    expect(result.quotes.map(q => q.code)).toEqual(['AAPL', 'BABA', 'BRK.B', 'MSFT']);
    expect(result.missing.map(s => s.code)).toEqual(['AMD']);
    expect(result.quotes[0].timestamp).toBe(Date.parse('2026-12-29T21:00:01Z'));
  } finally {
    await client.close();
  }
});

it.each([
  ['2026-12-30 13:46:31', '2026-12-30 00:46:31', '2026-12-30T05:46:31Z'],
  ['2026-07-01 04:00:05', '2026-06-30 16:00:05', '2026-06-30T20:00:05Z'],
  ['-', '', null],
])('reads the Sina US quote clock in Beijing and reports New York time for %s', async (raw, time, utc) => {
  const fields = Array(38).fill('1');
  fields[0] = 'Apple';
  fields[3] = raw;
  server.use(http.get('https://hq.sinajs.cn/*', () =>
    HttpResponse.text(`var hq_str_gb_aapl="${fields.join(',')}";`)));
  const client = sdk();
  try {
    const [row] = await client.quotes.us(['AAPL'], { source: 'sina' });
    expect(row).toMatchObject({
      code: 'AAPL', time, tz: 'America/New_York', timestamp: utc === null ? null : Date.parse(utc),
    });
  } finally {
    await client.close();
  }
});

it('does not invent a midnight timestamp for a date-only CNBC close', async () => {
  server.use(http.get('https://quote.cnbc.com/*', () => HttpResponse.json({
    FormattedQuoteResult: { FormattedQuote: [
      { symbol: 'AAPL', name: 'Apple', last: '100', last_time: '2026-12-29' },
      { symbol: 'MSFT', name: 'Microsoft', last: '200', last_time: '2026-12-29T16:00:03-0500' },
    ] },
  })));
  const client = new StockNodeSDK({ retry: { maxRetries: 0 } });
  try {
    const result = await client.quotes.get(['US:AAPL', 'US:MSFT'], { source: 'cnbc' });
    expect(result.quotes[0]).toMatchObject({
      code: 'AAPL', price: 100, timestamp: null, stale: null, freshnessStatus: 'unknown',
    });
    expect(result.quotes[1]).toMatchObject({
      code: 'MSFT', timestamp: Date.parse('2026-12-29T21:00:03Z'),
    });
  } finally {
    await client.close();
  }
});
