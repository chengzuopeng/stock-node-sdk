import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { StockNodeSDK } from '../src/sdk';
import { getSdkErrorCode, isSdkError } from '../src/core/errors';
import { todayInTz, MARKET_TZ } from '../src/core/time';
import { hasPublishedSchedule } from '../src/adapters/exchangeSchedules';

type Check = { key: string; status: string; httpStatus?: number; date?: string; durationMs: number };
type Report = { at: string; checks: Check[] };
const sdk = new StockNodeSDK({ timeout: 6000 });
const report: Report = { at: new Date().toISOString(), checks: [] };
const year = Number(todayInTz(MARKET_TZ.CN).slice(0, 4));
const checks = report.checks;
try {
  for (const [market, symbol] of Object.entries({ CN: '600519', HK: '00700', US: 'AAPL' })) {
    for (const y of [year, year + 1]) {
      const available = hasPublishedSchedule(market === 'CN' ? 'A' : (market as 'HK' | 'US'), String(y));
      checks.push({
        key: market + '.calendar.' + y,
        status: available ? 'ok' : y === year ? 'expired' : 'renew',
        durationMs: 0,
      });
    }
    for (const { provider } of sdk.router.getAdapters('quotes.' + market.toLowerCase())) {
      const key = market + '.quotes.' + provider;
      const start = Date.now();
      try {
        const row = (
          await sdk.quotes.get([market + ':' + symbol], {
            source: provider,
            maxAge: 20 * 60000,
            freshness: 'any',
          })
        ).quotes[0];
        const status = !row
          ? 'empty'
          : row.code !== symbol || row.market !== market || row.price <= 0 || !row.name?.trim()
            ? 'schema'
            : row.stale === null
              ? 'unverified'
              : row.stale
                ? 'stale'
                : 'ok';
        checks.push({
          key,
          status,
          date: row?.timestamp ? new Date(row.timestamp).toISOString() : undefined,
          durationMs: Date.now() - start,
        });
      } catch (error) {
        const code = getSdkErrorCode(error);
        const httpStatus = isSdkError(error) ? error.status : undefined;
        const status =
          httpStatus === 403 || httpStatus === 401
            ? 'access_denied'
            : httpStatus === 429 || code === 'RATE_LIMITED'
              ? 'rate_limited'
              : code === 'NETWORK_ERROR' || code === 'TIMEOUT'
                ? 'network'
                : code === 'PARSE_ERROR'
                  ? 'schema'
                  : code === 'UPSTREAM_EMPTY'
                    ? 'empty'
                    : (code ?? 'unknown');
        checks.push({ key, status, httpStatus, durationMs: Date.now() - start });
      }
    }
  }
} finally {
  await sdk.close();
}
await mkdir('.health', { recursive: true });
const previous: Report[] = JSON.parse(await readFile('.health/history.json', 'utf8').catch(() => '[]'));
const history = [...previous.slice(-29), report];
await writeFile('.health/history.json', JSON.stringify(history));
const summary = checks.map((check) => {
  const samples = history.flatMap((r) => r.checks.filter((c) => c.key === check.key));
  return {
    ...check,
    successes: samples.filter((c) => c.status === 'ok').length,
    samples: samples.length,
  };
});
await writeFile('.health/latest.json', JSON.stringify({ at: report.at, summary }, null, 2));
console.table(summary);
for (const c of checks) if (c.status !== 'ok') console.warn('::warning::' + c.key + ' ' + c.status);
if (checks.some((c) => !['ok', 'renew'].includes(c.status))) process.exitCode = 1;
