import { addDays, formatInTz, MARKET_TZ, parseMarketTime, todayInTz, UpstreamError } from '../core';
import { normalizeMinuteWindow } from '../providers/eastmoney/utils';
import type { SourceAdapter } from '../router';
import type { ForeignMinuteInput } from '../sdk/klineService';
import { normalizeSymbol } from '../symbols';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { getPublishedSession } from './exchangeSchedules';

type Market = 'HK' | 'US';
interface ChartResponse {
  chart?: {
    error?: unknown;
    result?: Array<{
      meta?: {
        symbol?: string;
        currency?: string;
        dataGranularity?: string;
        exchangeTimezoneName?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<Record<'open' | 'close' | 'high' | 'low' | 'volume', Array<number | null>>>;
      };
    }>;
  };
}

export function yahooTicker(market: Market, symbol: string) {
  const { code, assetType } = normalizeSymbol(symbol, { market });
  if (assetType === 'index') return;
  if (market === 'HK')
    return /^\d{5}$/.test(code)
      ? { code, key: String(Number(code)).padStart(4, '0') + '.HK' }
      : undefined;
  if (/^[A-Z][A-Z0-9.-]*$/.test(code)) return { code, key: code.replaceAll('.', '-') };
}

function canQuery(market: Market, { symbol, options }: ForeignMinuteInput) {
  const period = options.period ?? '1';
  if ((period !== '1' && options.adjust !== '') || (options.extended && market !== 'US')) return false;
  try {
    if (!yahooTicker(market, symbol)) return false;
  } catch {
    return false;
  }
  const { start, end } = normalizeMinuteWindow(options.startDate ?? '', options.endDate ?? '');
  if (start) {
    const today = todayInTz(MARKET_TZ[market]);
    if (start < addDays(today, period === '1' ? -30 : period === '60' ? -730 : -59)) return false;
    if (period === '1' && end && addDays(start.slice(0, 10), 6) < end.slice(0, 10)) return false;
  }
  return true;
}

async function fetchChart(
  client: NodeHttpClient,
  market: Market,
  input: ForeignMinuteInput,
  signal?: AbortSignal
) {
  const { options } = input;
  const { code, key } = yahooTicker(market, input.symbol)!;
  const period = options.period ?? '1';
  const tz = MARKET_TZ[market],
    currency = market === 'HK' ? 'HKD' : 'USD';
  const interval = period + 'm';
  const params = new URLSearchParams({
    interval,
    includePrePost: String(!!options.extended),
    includeAdjustedClose: 'false',
  });
  const { start, end } = normalizeMinuteWindow(options.startDate ?? '', options.endDate ?? '');
  if (start || end) {
    const last = end.slice(0, 10) || todayInTz(tz);
    const first = start.slice(0, 10) || addDays(last, period === '1' ? -6 : -29);
    params.set('period1', String(parseMarketTime(first + ' 00:00', tz) / 1000));
    params.set('period2', String(parseMarketTime(addDays(last, 1) + ' 00:00', tz) / 1000));
  } else params.set('range', period === '1' && (options.ndays ?? 1) === 1 ? '1d' : '5d');
  const result = await client.get<ChartResponse>(
    'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(key) + '?' + params,
    {
      provider: 'yahoo',
      responseType: 'json',
      signal,
      hostFallback: false,
    }
  );
  const chart = result?.chart?.result?.[0];
  const q = chart?.indicators?.quote?.[0];
  const meta = chart?.meta;
  if (
    result?.chart?.error ||
    !chart ||
    meta?.symbol !== key ||
    meta?.currency !== currency ||
    (meta.dataGranularity &&
      meta.dataGranularity !== interval &&
      !(period === '60' && meta.dataGranularity === '1h')) ||
    (meta.exchangeTimezoneName && meta.exchangeTimezoneName !== tz)
  ) {
    throw new UpstreamError('Unexpected Yahoo minute chart metadata', 'yahoo');
  }
  if (chart.timestamp == null) return [];
  if (
    !Array.isArray(chart.timestamp) ||
    !q ||
    ![q.open, q.close, q.high, q.low, q.volume].every(Array.isArray)
  )
    throw new UpstreamError('Malformed Yahoo minute series', 'yahoo');
  const sessions = new Map<string, ReturnType<typeof getPublishedSession>>();
  const seen = new Set<number>();
  const rows = [];
  for (const [i, epoch] of chart.timestamp.entries()) {
    if (!Number.isSafeInteger(epoch) || epoch <= 0 || epoch > 8.64e12)
      throw new UpstreamError('Invalid minute timestamp', 'yahoo');
    const timestamp = epoch * 1000;
    const time = formatInTz(timestamp, tz);
    if ((start && time < start) || (end && time > end) || seen.has(timestamp)) continue;
    const open = q.open[i],
      close = q.close[i],
      high = q.high[i],
      low = q.low[i],
      volume = q.volume[i];
    if ([open, close, high, low].every((n) => n === null)) continue;
    if (
      open == null ||
      close == null ||
      high == null ||
      low == null ||
      ![open, close, high, low].every(Number.isFinite) ||
      high < Math.max(open, close, low) ||
      low > Math.min(open, close) ||
      (volume != null && (!Number.isFinite(volume) || volume < 0))
    ) {
      throw new UpstreamError('Invalid Yahoo minute OHLCV', 'yahoo');
    }
    const date = time.slice(0, 10);
    if (!sessions.has(date)) sessions.set(date, getPublishedSession(market, date));
    const session = sessions.get(date);
    if (
      session &&
      !options.extended &&
      !session.periods.some((p) => timestamp >= p.openTimestamp && timestamp <= p.closeTimestamp)
    )
      continue;
    if (session?.kind === 'closed') continue;
    seen.add(timestamp);
    const base = {
      code,
      currency,
      time,
      timestamp,
      tz,
      open,
      high,
      low,
      close,
      volume: volume ?? null,
      amount: null,
    };
    rows.push(
      period === '1'
        ? { ...base, avgPrice: null }
        : { ...base, amplitude: null, change: null, changePercent: null, turnoverRate: null }
    );
  }
  rows.sort((a, b) => a.timestamp - b.timestamp);
  if (period !== '1' || start || end) return rows;
  const days = [...new Set(rows.map((row) => row.time.slice(0, 10)))].slice(-(options.ndays ?? 1));
  return rows.filter((row) => days.includes(row.time.slice(0, 10)));
}

export function createYahooMinuteAdapters(client: NodeHttpClient): SourceAdapter[] {
  return (['HK', 'US'] as const).map((market) => {
    const capability = 'kline.' + market.toLowerCase() + '.minute';
    const adapter: SourceAdapter<ForeignMinuteInput, unknown> = {
      id: 'yahoo:' + capability,
      provider: 'yahoo',
      capability,
      priority: 20,
      providedFields: new Set(['open', 'close', 'high', 'low', 'volume']),
      supports: (input) => canQuery(market, input),
      fetch: (input, ctx) => fetchChart(client, market, input, ctx.signal),
    };
    return adapter as SourceAdapter;
  });
}
