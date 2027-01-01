import type { StockNodeSDK } from '../../src/sdk';

// The same payloads are passed to both SDKs. Keep live HTTP out of this comparison.
async function fixture(input: string | URL | Request): Promise<Response> {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname === 'qt.gtimg.cn') {
    function row(key: string, code: string) {
      const fields = Array(38).fill('1');
      fields[0] = '200';
      fields[1] = 'Example';
      fields[2] = code;
      fields[30] = '2026-12-29 16:00:01';
      return 'v_us' + key + '="' + fields.join('~') + '";';
    }
    return new Response([
      row('AAPL', 'AAPL.OQ'), row('BABA', 'BABA.N'), row('BRK.B', 'BRK.B.N'),
      row('AMD', 'OTHER.OQ'),
    ].join('\n'));
  }
  if (url.hostname === 'money.finance.sina.com.cn') {
    return Response.json([{ day: '2024-05-10', open: 10, close: 11, high: 12, low: 9, volume: 100 }]);
  }
  if (url.hostname.endsWith('.gtimg.cn')) {
    return Response.json({ data: { sh600519: { day: [['2024-05-10', '10', '11', '12', '9', '100']] } } });
  }
  return new Response('unavailable', { status: 502 });
}

async function closes(load: () => Promise<unknown[]>) {
  try {
    return (await load()).map(bar => {
      if (!bar || typeof bar !== 'object' || !('close' in bar)) throw new Error('Expected OHLC bars');
      return bar.close;
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error) return error.code;
    throw error;
  }
}

export async function observeMarkets(SDK: typeof StockNodeSDK) {
  const sdk = new SDK({ fetchImpl: fixture, retry: { maxRetries: 0 } });
  try {
    const status = (market: 'A' | 'HK' | 'US', ...dates: string[]) =>
      dates.map(date => sdk.calendar.marketStatus(market, new Date(date)));
    const us = await sdk.quotes.us(['AAPL', 'BABA', 'BRK.B', 'AMD'], { source: 'tencent' });
    return {
      usTickers: us.map(q => q.code),
      cnHoliday: status('A', '2027-01-01T02:00Z', '2027-01-04T02:00Z', '2027-02-12T02:00Z'),
      hkHalfDay: status('HK', '2027-02-05T03:59Z', '2027-02-05T04:00Z'),
      usHalfDay: status('US', '2026-11-27T17:59Z', '2026-11-27T18:00Z', '2028-07-04T14:00Z'),
      adjusted: await closes(() => sdk.kline.cn('600519')),
      backward: await closes(() => sdk.kline.cn('600519', { adjust: 'hfq' })),
      raw: await closes(() => sdk.kline.cn('600519', { adjust: '' })),
      adjustedMinute: await closes(() => sdk.kline.cnMinute('600519', { period: '5' })),
    };
  } finally {
    await sdk.close?.();
  }
}
