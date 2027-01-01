import { HttpResponse, http } from 'msw';
import { expect, it } from 'vitest';
import { server } from '../mocks/server';
import { StockNodeSDK } from '../../src/sdk';

const ECB = 'https://data-api.ecb.europa.eu/service/data/EXR/:series';
it('calculates ECB cross rates only on shared observation dates', async () => {
  const requests: string[] = [];
  server.use(http.get(ECB, ({ params, request }) => {
    requests.push(String(params.series));
    expect(new URL(request.url).searchParams.get('startPeriod')).toBe('2026-12-01');
    const data = params.series === 'D.USD.EUR.SP00.A' ? '2026-12-02,1.08\r\n2026-12-03,1.0827' : '2026-12-03,173.61\r\n2026-12-04,173';
    return HttpResponse.text(`\uFEFF"TIME_PERIOD",OBS_VALUE\r\n${data}`);
  }));
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });
  const range = { startDate: '20261201', endDate: '2026-12-03' };
  expect(await sdk.macro.fx({ ...range, base: 'usd', quote: 'JPY' })).toEqual([
    { date: '2026-12-03', rate: 173.61 / 1.0827, base: 'USD', quote: 'JPY', source: 'ecb' },
  ]);
  await expect(sdk.macro.fx({ ...range, base: 'EUR', quote: 'USD' })).resolves.toMatchObject([{ rate: 1.08 }, { rate: 1.0827 }]);
  expect(requests).toEqual(['D.USD.EUR.SP00.A', 'D.JPY.EUR.SP00.A', 'D.USD.EUR.SP00.A']);
});
