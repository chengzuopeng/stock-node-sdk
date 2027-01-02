import { setTimeout as sleep } from 'node:timers/promises';
import { SdkError } from '../../src/core/errors';

function retryReason(error: unknown) {
  if (!(error instanceof SdkError)) return;
  const details = error.details;
  // Retry a connection that never opened. Do not replay an interrupted
  // download, a failed archive validation or an abort.
  if (
    error.provider === 'tdx' &&
    error.code === 'NETWORK_ERROR' &&
    Array.isArray(details?.routeAttempts) &&
    details.routeAttempts.some(
      (attempt) => attempt?.provider === 'tdx' && attempt.networkCode === 'UND_ERR_CONNECT_TIMEOUT'
    )
  )
    return 'TDX connect timeout';

  const code = details?.upstreamCode;
  if (
    error.provider === 'nasdaq' &&
    error.code === 'UPSTREAM_ERROR' &&
    details?.reason === 'null_option_chain' &&
    (code === undefined || code === 200 || (typeof code === 'number' && code >= 500 && code < 600))
  )
    return 'Nasdaq null option chain';
}

/** Only for live probes. Assertions run outside this function. */
export async function retryLiveRead<T>(
  read: () => Promise<T>,
  wait: (ms: number) => Promise<unknown> = sleep
): Promise<T> {
  const delays = [2000, 5000];
  for (let i = 0; ; i++) {
    try {
      return await read();
    } catch (error) {
      const reason = retryReason(error);
      if (!reason || i >= delays.length) throw error;
      console.warn(reason + ' • retry ' + (i + 1) + '/' + delays.length);
      await wait(delays[i]);
    }
  }
}
