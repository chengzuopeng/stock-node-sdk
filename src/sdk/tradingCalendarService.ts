import { addDays, InvalidArgumentError, MARKET_TZ, todayInTz, UpstreamError } from '../core';
import type { RouteOptions, SourceRouter } from '../router';
import { buildTradingSession, getPublishedSession, hasPublishedSchedule, marketTimeZone } from '../adapters/exchangeSchedules';
import type { TradingSession, TradingSessionsOptions } from '../dataTypes';
import { requireDate } from '../dateRange';

/**
 * 市场实时状态。
 *
 * - `'pre_market'` 盘前(含集合竞价)
 * - `'open'` 连续竞价交易中
 * - `'lunch_break'` 午间休市(港股 12:00-13:00,A 股 11:30-13:00;美股无)
 * - `'after_hours'` 盘后
 * - `'closed'` 非交易日 / 周末 / 凌晨等远离交易时段的时间
 */
export type MarketStatus =
  | 'pre_market'
  | 'open'
  | 'lunch_break'
  | 'after_hours'
  | 'closed';

/** 支持的市场枚举,用于 `getMarketStatus`。 */
export type SupportedMarket = 'A' | 'HK' | 'US';

export interface CalendarInput {
  market: SupportedMarket;
  dates: string[];
}

function shanghaiDate(value?: string | Date): string {
  if (value == null) return todayInTz(MARKET_TZ.CN);
  if (typeof value === 'string') {
    const date = value.trim();
    if (/^(\d{8}|\d{4}-\d{2}-\d{2})$/.test(date)) return requireDate(date, 'date');
    // Preserve timestamp strings accepted by the original calendar helpers.
    value = new Date(date);
  }
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new InvalidArgumentError('Unsupported date input. Expected YYYY-MM-DD, YYYYMMDD, or Date.');
  }
  return todayInTz(MARKET_TZ.CN, value.getTime());
}

/** Cash-equity sessions and A-share trading dates using the SDK's configured sources. */
export class TradingCalendarService {
  constructor(private readonly router: SourceRouter) {}

  /** One entry per local day, including closures. The inclusive range is limited to 366 days. */
  async sessions(options: TradingSessionsOptions, route?: RouteOptions): Promise<TradingSession[]> {
    const { market = 'A' } = options;
    if (market !== 'A' && market !== 'HK' && market !== 'US') {
      throw new InvalidArgumentError('market must be A, HK or US');
    }
    const start = requireDate(options.startDate, 'startDate');
    const end = requireDate(options.endDate ?? start, 'endDate');
    if (end < start) throw new InvalidArgumentError('startDate must be on or before endDate');
    const length = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
    if (length > 366) throw new InvalidArgumentError('calendar.sessions supports up to 366 days per request');
    const dates = Array.from({ length }, (_, index) => addDays(start, index));
    // A range can straddle the boundary of the published schedule. Route each
    // contiguous part separately so a stale historical list cannot override it.
    const rows: TradingSession[] = [];
    for (let i = 0; i < dates.length;) {
      const published = hasPublishedSchedule(market, dates[i]);
      let j = i + 1;
      while (j < dates.length && hasPublishedSchedule(market, dates[j]) === published) j++;
      const part = await this.router.execute<CalendarInput, TradingSession[]>(
        'calendar.sessions', { market, dates: dates.slice(i, j) }, route
      );
      if (
        !Array.isArray(part) ||
        part.length !== j - i ||
        part.some((row, k) => row?.date !== dates[i + k] || row.market !== market ||
          !['regular', 'half_day', 'closed'].includes(row.kind))
      ) {
        throw new UpstreamError('Incomplete or mismatched trading calendar');
      }
      rows.push(...part);
      i = j;
    }
    return rows;
  }

  /** The Shanghai calendar day of a timestamp, or an explicit mainland date. */
  async isTradingDay(date?: string | Date): Promise<boolean> {
    const [session] = await this.sessions({ startDate: shanghaiDate(date) });
    return session.kind !== 'closed';
  }

  /** First mainland trading date strictly after the supplied Shanghai date. */
  nextTradingDay(date?: string | Date): Promise<string> {
    return this.adjacentDay(date, 1);
  }

  /** Last mainland trading date strictly before the supplied Shanghai date. */
  prevTradingDay(date?: string | Date): Promise<string> {
    return this.adjacentDay(date, -1);
  }

  private async adjacentDay(date: string | Date | undefined, direction: 1 | -1): Promise<string> {
    let cursor = shanghaiDate(date);
    // Query only as far as needed. A fixed window can cross the last known
    // trading date even when the very next day is available.
    for (let i = 0; i < 366; i++) {
      cursor = addDays(cursor, direction);
      if (await this.isTradingDay(cursor)) return cursor;
    }
    throw new UpstreamError('No trading day found within 366 days');
  }

  /** Synchronous, using regular weekday hours only outside published years. */
  getMarketStatus(market: SupportedMarket = 'A', now: Date = new Date()): MarketStatus {
    const date = todayInTz(marketTimeZone(market), now.getTime());
    const weekday = new Date(date).getUTCDay();
    const session = getPublishedSession(market, date) ?? buildTradingSession(
      market, date, weekday === 0 || weekday === 6 ? 'closed' : 'regular', 'weekday'
    );
    const { periods } = session;
    if (periods.length === 0) return 'closed';
    const time = now.getTime();
    if (time < periods[0].openTimestamp) return 'pre_market';
    if (time >= periods[periods.length - 1].closeTimestamp) return 'after_hours';
    return periods.some(({ openTimestamp, closeTimestamp }) => openTimestamp <= time && time < closeTimestamp) ? 'open' : 'lunch_break';
  }
}
