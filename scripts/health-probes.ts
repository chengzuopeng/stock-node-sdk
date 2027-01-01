import type { StockNodeSDK } from '../src/sdk';
import type { MarketQuoteRow, UnifiedQuote } from '../src/markets';
import { quoteClock } from '../src/markets/freshness';
import { hasPublishedSchedule, marketTimeZone, getPublishedSession } from '../src/adapters/exchangeSchedules';
import { addDays, todayInTz } from '../src/core/time';
import { getSdkErrorCode, isSdkError } from '../src/core/errors';
import { isoDate } from '../src/dateRange';
import type { Check } from './health-report';

type Market = 'CN' | 'HK' | 'US';
type Result = Omit<Check, 'key' | 'durationMs'>;
const MAX_AGE = 20 * 60_000;
const exchange = (market: Market) => market === 'CN' ? 'A' : market;

function classifyError(error: unknown): Result {
  const code = getSdkErrorCode(error);
  const httpStatus = isSdkError(error) ? error.status : undefined;
  let status: string = code ?? 'unknown';
  if (code === 'PARSE_ERROR') status = 'schema';
  else if (httpStatus === 401 || httpStatus === 403) status = 'access_denied';
  else if (httpStatus === 429 || code === 'RATE_LIMITED') status = 'rate_limited';
  else if (httpStatus === 408 || code === 'TIMEOUT' || code === 'NETWORK_ERROR' || code === 'CIRCUIT_OPEN') status = 'network';
  else if (httpStatus && httpStatus >= 500) status = 'server_error';
  else if (code === 'UPSTREAM_EMPTY') status = 'empty';
  return { status, httpStatus };
}

async function timed(key: string, run: () => Promise<Result>): Promise<Check> {
  const start = Date.now();
  const result = await run().catch(classifyError);
  return { key, ...result, durationMs: Date.now() - start };
}

// Match only a complete date literal, never an unparseable time or a missing field.
function dateOnly(value?: string): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  const us = /^([a-z]{3}) (\d{1,2}), (\d{4})$/i.exec(raw);
  if (!us) return isoDate(raw);
  const month = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(us[1].toLowerCase()) + 1;
  return isoDate(us[3] + '-' + String(month).padStart(2, '0') + '-' + us[2].padStart(2, '0'));
}

function lastSessionDate(market: Market, now: number) {
  const id = exchange(market);
  const day = todayInTz(marketTimeZone(id), now);
  for (let i = 0; i <= 31; i++) {
    const session = getPublishedSession(id, addDays(day, -i));
    if (!session) break;
    if (session.periods.some(p => p.closeTimestamp <= now)) return session.date;
  }
}

function validQuote(row: UnifiedQuote | MarketQuoteRow, market: Market, symbol: string) {
  return row?.market === market && row.code === symbol && typeof row.name === 'string' &&
    row.name.trim().length > 0 && Number.isFinite(row.price) && row.price > 0 && !!row.source;
}

function checkTime(stale: boolean | null | undefined, timestamp: number | null): Result {
  const date = timestamp && Number.isFinite(new Date(timestamp).getTime())
    ? new Date(timestamp).toISOString() : undefined;
  return { status: stale === false ? 'ok' : stale ? 'stale' : 'unverified', date };
}

async function automatic(sdk: StockNodeSDK, market: Market, symbol: string): Promise<Result> {
  // Capture failed attempts too, but never persist error messages, URLs or payloads.
  const { data, trace } = await sdk.withMeta(async (): Promise<Result> => {
    try {
      const { quotes } = await sdk.quotes.get([market + ':' + symbol], {
        freshness: 'latest', maxAge: MAX_AGE, allowStale: false,
      });
      if (quotes.length === 0) return { status: 'empty' };
      const [row] = quotes;
      if (quotes.length !== 1 || !validQuote(row, market, symbol)) return { status: 'schema' };
      return { ...checkTime(row.stale, row.timestamp), source: row.source };
    } catch (error) {
      return classifyError(error);
    }
  });
  return { ...data, attempted: trace?.attempts.filter(a => a.status !== 'skipped').map(a => a.provider) };
}

export async function checkMarket(sdk: StockNodeSDK, market: Market, symbol: string): Promise<Check[]> {
  const id = exchange(market);
  const year = Number(todayInTz(marketTimeZone(id)).slice(0, 4));
  const checks: Check[] = [year, year + 1].map(y => ({
    key: market + '.calendar.' + y,
    status: hasPublishedSchedule(id, String(y)) ? 'ok' : y === year ? 'expired' : 'renew',
    durationMs: 0,
  }));

  // Exercise the public route before individual probes can affect source health.
  checks.push(await timed(market + '.market.auto', () => automatic(sdk, market, symbol)));
  const capability = 'quotes.' + market.toLowerCase();
  for (const { provider } of sdk.router.getAdapters(capability)) {
    checks.push(await timed(market + '.quotes.' + provider, async () => {
      // Inspect normalized adapter output before quotes.get filters wrong symbols or invalid prices.
      const rows = await sdk.router.execute<{ codes: string[] }, (MarketQuoteRow & { time?: string })[]>(
        capability, { codes: [symbol] }, { source: provider }
      );
      if (!Array.isArray(rows)) return { status: 'schema' };
      if (!rows.length) return { status: 'empty' };
      const [row] = rows;
      if (rows.length !== 1 || !validQuote(row, market, symbol) || row.source !== provider) {
        return { status: 'schema' };
      }
      const now = Date.now();
      const timing = quoteClock(sdk.markets.get(market), MAX_AGE, now)(row);
      if (row.timestamp == null && timing.freshnessStatus === 'unknown' &&
          timing.marketSession !== 'regular' && timing.marketSession !== 'unknown') {
        const date = dateOnly(row.time);
        if (date && date === lastSessionDate(market, now)) return { status: 'date_only', date };
      }
      return checkTime(timing.stale, row.timestamp);
    }));
  }
  return checks;
}
