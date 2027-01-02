import { afterEach, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { SdkError, UpstreamError } from '../../src/core/errors';
import { StockNodeSDK } from '../../src/sdk';
import { retryLiveRead } from '../integration/retryLiveRead';
import { server } from '../mocks/server';

const nasdaq = 'https://api.nasdaq.com/api/quote/AAPL/option-chain';
const clients: StockNodeSDK[] = [];
function chain() {
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });
  clients.push(sdk);
  return () => sdk.options.usChain('AAPL', { expiration: '2027-01-15' }, { source: 'nasdaq' });
}
afterEach(async () => {
  vi.restoreAllMocks();
  for (const sdk of clients.splice(0)) await sdk.close();
});

it('retries an explicit Nasdaq null and accepts an actual empty array without retrying it', async () => {
  const wait = vi.fn(async (_: number) => {});
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  server.use(
    http.get(nasdaq, () => HttpResponse.json({ data: null, status: { rCode: 503 } }), {
      once: true,
    }),
    http.get(nasdaq, () => HttpResponse.json({ data: { table: { rows: [] } } }))
  );
  await expect(retryLiveRead(chain(), wait)).resolves.toEqual([]);
  expect(wait.mock.calls).toEqual([[2000]]);
  expect(log).toHaveBeenCalledOnce();
});

it.each([
  { body: { data: null, status: { rCode: 403 } }, reason: 'null_option_chain' },
  { body: { data: { table: { records: [] } } }, reason: 'invalid_option_chain' },
  { body: { data: { table: { rows: {} } } }, reason: 'invalid_option_chain' },
])('fails on a non-retriable response %# with sanitized diagnostics', async ({ body, reason }) => {
  const wait = vi.fn(async () => {});
  server.use(http.get(nasdaq, () => HttpResponse.json({ ...body, message: 'not for logging' })));
  await expect(retryLiveRead(chain(), wait)).rejects.toMatchObject({
    provider: 'nasdaq',
    code: 'UPSTREAM_ERROR',
    details: { reason },
  });
  expect(wait).not.toHaveBeenCalled();
});

function networkError(networkCode: string) {
  return new SdkError({
    provider: 'tdx',
    code: 'NETWORK_ERROR',
    message: 'fetch failed',
    details: { routeAttempts: [{ provider: 'tdx', networkCode }] },
  });
}

it('limits TDX connection retries and rethrows the last error', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const error = networkError('UND_ERR_CONNECT_TIMEOUT');
  const wait = vi.fn(async (_: number) => {});
  const read = vi.fn(async () => {
    throw error;
  });
  await expect(retryLiveRead(read, wait)).rejects.toBe(error);
  expect(read).toHaveBeenCalledTimes(3);
  expect(wait.mock.calls).toEqual([[2000], [5000]]);
});

it('never retries failed field checks, interrupted downloads, cancellations or access denials', async () => {
  const wait = vi.fn(async () => {});
  for (const error of [
    networkError('ECONNRESET'),
    new Error('wrong close'),
    new UpstreamError('Nasdaq strike mismatch', 'nasdaq'),
    new SdkError({ provider: 'tdx', code: 'ABORTED', message: 'cancelled' }),
    new SdkError({ provider: 'tdx', code: 'HTTP_ERROR', status: 403, message: 'denied' }),
  ]) {
    await expect(
      retryLiveRead(async () => {
        throw error;
      }, wait)
    ).rejects.toBe(error);
  }
  expect(wait).not.toHaveBeenCalled();
});
