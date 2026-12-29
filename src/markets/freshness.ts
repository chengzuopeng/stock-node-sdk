import { feedStatus } from '../quoteIdentity';
import { InvalidArgumentError } from '../core/errors';
import { addDays, todayInTz, type MarketTz } from '../core/time';
import type { MarketDefinition } from './registry';

export type TradingPhase = 'pre_market' | 'regular' | 'break' | 'post_market' | 'closed' | 'unknown';
export interface FreshnessOptions {
  /** 'any' preserves the first valid quote. 'latest' looks for a sufficiently recent quote. */
  freshness?: 'any' | 'latest';
  /** Milliseconds behind the latest expected market update. Default 60 seconds. */
  maxAge?: number;
  /** Use the best stale or unverified quote only after exhausting eligible providers. */
  allowStale?: boolean;
}
export interface QuoteTiming {
  freshnessStatus: 'fresh' | 'stale' | 'unknown' | 'suspended';
  stale: boolean | null;
  delaySeconds: number | null;
  session: TradingPhase;
  marketSession: TradingPhase;
  /** Provider disclosure. Never infer a real-time entitlement from a recent trade. */
  feedStatus: 'realtime' | 'delayed' | 'unknown';
}
export interface QuoteClockInput {
  timestamp: number | null;
  session?: TradingPhase;
  suspended?: boolean;
  tradingStatus?: 'trading' | 'suspended' | 'no_trade' | 'unknown';
  feedStatus?: QuoteTiming['feedStatus'];
}

export function freshnessPolicy(options: FreshnessOptions) {
  const { maxAge = 60_000, allowStale = false } = options;
  if (
    !Number.isFinite(maxAge) ||
    maxAge < 0 ||
    typeof allowStale !== 'boolean' ||
    (options.freshness !== undefined && !['any', 'latest'].includes(options.freshness))
  ) {
    throw new InvalidArgumentError('Invalid freshness policy or maxAge in milliseconds');
  }
  return {
    maxAge,
    allowStale,
    strict:
      options.freshness === 'latest' ||
      (options.freshness === undefined &&
        (options.maxAge !== undefined || options.allowStale !== undefined)),
  };
}

/** Evaluate the session only once per market per batch, including DST and half days. */
export function quoteClock(market: MarketDefinition, maxAge = 60_000, now = Date.now()) {
  const day = todayInTz(market.timezone as MarketTz, now);
  const today = market.calendar(day);
  const periods = today?.periods ?? [];
  const active = periods.find((p) => p.openTimestamp <= now && now < p.closeTimestamp);
  const phase: TradingPhase = !today
    ? 'unknown'
    : !periods.length
      ? 'closed'
      : active
        ? 'regular'
        : now < periods[0].openTimestamp
          ? 'pre_market'
          : now >= periods.at(-1)!.closeTimestamp
            ? 'post_market'
            : 'break';
  let anchor: number | undefined = active
    ? now
    : periods.filter((p) => p.closeTimestamp <= now).at(-1)?.closeTimestamp;
  if (today && anchor === undefined) {
    for (let n = 1; n <= 31; n++) {
      const previous = market.calendar(addDays(day, -n));
      if (!previous) break;
      anchor = previous.periods.at(-1)?.closeTimestamp;
      if (anchor !== undefined) break;
    }
  }
  const sessions = new Map([[day, today]]);
  return (row: QuoteClockInput): QuoteTiming => {
    const time = row.timestamp;
    const extended = row.session === 'pre_market' || row.session === 'post_market';
    const expected = extended && phase === row.session ? now : anchor;
    const valid = typeof time === 'number' && Number.isFinite(time) && time > 0 && time <= now;
    const delay = valid && expected !== undefined ? Math.max(0, expected - time) : null;
    const suspended = row.suspended || row.tradingStatus === 'suspended';
    const stale =
      suspended || delay === null
        ? null
        : delay > maxAge ||
          (active !== undefined && valid && time < active.openTimestamp && active === periods[0]);
    const quoteDay = valid ? todayInTz(market.timezone as MarketTz, time) : day;
    if (!sessions.has(quoteDay)) sessions.set(quoteDay, market.calendar(quoteDay));
    const quotePeriods = sessions.get(quoteDay)?.periods ?? [];
    return {
      session:
        row.session ??
        (valid && quotePeriods.some((p) => p.openTimestamp <= time && time <= p.closeTimestamp)
          ? 'regular'
          : 'unknown'),
      marketSession: phase,
      feedStatus: row.feedStatus ?? feedStatus.get(row) ?? 'unknown',
      freshnessStatus: suspended ? 'suspended' : stale === null ? 'unknown' : stale ? 'stale' : 'fresh',
      delaySeconds: delay === null ? null : Math.floor(delay / 1000),
      stale,
    };
  };
}
