import {
  addDays,
  assertAdjustType,
  assertMinutePeriod,
  InvalidArgumentError,
  UpstreamError,
} from '../core';
import { formatInTz, type MarketTz } from '../core/time';
import { requireDate, isoDate } from '../dateRange';
import type { SdkErrorCode } from '../core/errors';
import type { HistoryKlineRequestOptions } from '../providers/eastmoney/historyKlineFactory';
import type { MinuteKlineRequestOptions } from '../providers/eastmoney/minuteKlineFactory';
import type { MinuteKline, MinuteTimeline } from '../types/kline';
import type { MarketBar } from './index';
import type { MarketSymbol, MarketDefinition } from './registry';
import type { TradingPhase } from './freshness';

export interface MarketMinuteInput
  extends MinuteKlineRequestOptions,
    Partial<Omit<MarketSymbol, 'code'>> {
  symbol: string;
  /** US pre- and post-market bars. Never substituted with regular-only data. */
  extended?: boolean;
}
export type MarketMinuteBar = Omit<MinuteKline, 'tz'> &
  MarketSymbol & {
    tz: string;
    currency: string;
    source: string;
    session: TradingPhase;
    avgPrice: number | null;
    period: NonNullable<MarketMinuteInput['period']>;
    adjust: NonNullable<MarketMinuteInput['adjust']>;
  };
export interface MarketBatchOptions extends HistoryKlineRequestOptions {
  concurrency?: number;
}
export interface MarketBatchItem {
  security: MarketSymbol | null;
  input: string;
  bars: MarketBar[];
  error: SdkErrorCode | 'UNKNOWN' | null;
}
type HistoryRequest = { symbol: string; security: MarketSymbol; options: HistoryKlineRequestOptions };

/** Adjacent pages overlap by ten calendar days. Refuse to splice incompatible price bases. */
export async function historyPages(
  input: HistoryRequest,
  fetchPage: (page: HistoryRequest) => Promise<MarketBar[]>,
  provider: string
) {
  const { options } = input;
  const { startDate: start, endDate: end } = options;
  const read = (from?: string, to?: string) => {
    const wire = (date?: string) => (provider === 'eastmoney' ? date?.replaceAll('-', '') : date);
    return fetchPage({ ...input, options: { ...options, startDate: wire(from), endDate: wire(to) } });
  };
  if (
    !start ||
    !end ||
    (options.period ?? 'daily') !== 'daily' ||
    Date.parse(end) - Date.parse(start) <= 365 * 86400000
  )
    return read(start, end);
  const rows = new Map<string, MarketBar>();
  let from = start;
  let currency: string | undefined;
  for (;;) {
    const until: string = Date.parse(end) - Date.parse(from) > 365 * 86400000 ? addDays(from, 365) : end;
    const page = await read(from, until);
    for (const bar of page) {
      const date = isoDate(bar.date);
      if (!date) throw new UpstreamError('Invalid date within a history page');
      if (date < from || date > until) continue;
      if (bar.currency && currency && bar.currency !== currency)
        throw new UpstreamError('Currency changed between history pages');
      currency ??= bar.currency;
      const previous = rows.get(date);
      if (
        previous &&
        (['open', 'high', 'low', 'close'] as const).some((key) => previous[key] !== bar[key])
      ) {
        throw new UpstreamError('Inconsistent adjustment across overlapping history pages');
      }
      rows.set(date, bar);
    }
    if (until === end) break;
    from = addDays(until, -9);
  }
  return [...rows.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, bar]) => bar);
}

function minuteBound(input: string | undefined, end = false) {
  if (input === undefined) return;
  const parts =
    typeof input === 'string' &&
    /^(\d{4}-\d{2}-\d{2}|\d{8})(?:[ T]([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?)?$/.exec(input);
  if (!parts) throw new InvalidArgumentError('Expected local YYYY-MM-DD or YYYY-MM-DD HH:mm');
  const date = requireDate(parts[1], 'date');
  return date + ' ' + (parts[2] ? parts[2] + ':' + parts[3] : end ? '23:59' : '00:00');
}
export function minuteOptions(input: MarketMinuteInput, market: string) {
  const { period = '1', adjust = '', extended = false, ndays } = input;
  assertMinutePeriod(period);
  assertAdjustType(adjust);
  if (period === '1' && adjust !== '')
    throw new InvalidArgumentError('One-minute bars support unadjusted prices only');
  if (ndays !== undefined && (period !== '1' || !Number.isInteger(ndays) || ndays < 1 || ndays > 5))
    throw new InvalidArgumentError('ndays must be 1–5 for one-minute bars');
  if (typeof extended !== 'boolean' || (extended && (market !== 'US' || adjust !== '')))
    throw new InvalidArgumentError('Extended hours require unadjusted US data');
  const startDate = minuteBound(input.startDate),
    endDate = minuteBound(input.endDate, true);
  if (startDate && endDate && startDate > endDate)
    throw new InvalidArgumentError('startDate must be on or before endDate');
  return {
    period,
    adjust,
    extended,
    ndays: period === '1' ? (ndays ?? (startDate || endDate ? 5 : 1)) : undefined,
    startDate,
    endDate,
  };
}
export type MinuteRow = Omit<MinuteTimeline, 'tz'> | Omit<MinuteKline, 'tz'>;
export function normalizeMinutes(
  rows: MinuteRow[],
  security: MarketSymbol,
  market: MarketDefinition,
  options: ReturnType<typeof minuteOptions>,
  source: string
) {
  const byTime = new Map<number, MarketMinuteBar>();
  const sessions = new Map<string, ReturnType<MarketDefinition['calendar']>>();
  for (const row of rows) {
    const timestamp = row.timestamp;
    if (timestamp == null || !Number.isFinite(new Date(timestamp).getTime()))
      throw new UpstreamError('Invalid minute bar time');
    const time = formatInTz(timestamp, market.timezone as MarketTz);
    if ((options.startDate && time < options.startDate) || (options.endDate && time > options.endDate))
      continue;
    const day = time.slice(0, 10);
    if (!sessions.has(day)) sessions.set(day, market.calendar(day));
    const session = sessions.get(day);
    const periods = session?.periods ?? [];
    const phase: TradingPhase = !session
      ? 'unknown'
      : !periods.length
        ? 'closed'
        : periods.some((p) => timestamp >= p.openTimestamp && timestamp <= p.closeTimestamp)
          ? 'regular'
          : timestamp < periods[0].openTimestamp
            ? 'pre_market'
            : timestamp > periods.at(-1)!.closeTimestamp
              ? 'post_market'
              : 'break';
    if (
      phase === 'closed' ||
      phase === 'break' ||
      (!options.extended && phase !== 'regular' && phase !== 'unknown')
    )
      continue;
    if (
      ![row.open, row.high, row.low, row.close].every(Number.isFinite) ||
      row.high! < Math.max(row.open!, row.close!, row.low!) ||
      row.low! > Math.min(row.open!, row.close!) ||
      (row.volume != null && (!Number.isFinite(row.volume) || row.volume < 0))
    )
      throw new UpstreamError('Invalid minute bar OHLCV');
    const addon =
      'avgPrice' in row
        ? { amplitude: null, changePercent: null, change: null, turnoverRate: null }
        : { avgPrice: null };
    const volume =
      row.volume == null
        ? null
        : row.volume *
          (market.id === 'CN' && ['sina', 'tencent', 'eastmoney'].includes(source) ? 100 : 1);
    byTime.set(timestamp, {
      ...row,
      ...addon,
      ...security,
      source,
      volume,
      time,
      timestamp,
      period: options.period,
      adjust: options.adjust,
      tz: market.timezone,
      session: phase,
      currency: market.defaultCurrency,
    } as MarketMinuteBar);
  }
  const sorted = [...byTime.values()].sort((a, b) => a.timestamp! - b.timestamp!);
  if (!options.ndays || options.startDate || options.endDate) return sorted;
  const days = new Set([...new Set(sorted.map((b) => b.time.slice(0, 10)))].slice(-options.ndays));
  return sorted.filter((row) => days.has(row.time.slice(0, 10)));
}
