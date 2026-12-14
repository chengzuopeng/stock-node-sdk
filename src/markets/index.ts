import { parseFields, projectFields, type QuoteDetails, type QuoteFieldOptions } from './fields';
export * from './fields';
import {
  freshnessPolicy,
  quoteClock,
  type FreshnessOptions,
  type QuoteClockInput,
  type QuoteTiming,
} from './freshness';
export * from './freshness';
import { assertAdjustType, assertKlinePeriod, InvalidArgumentError } from '../core';
import { knownNoTradeQuotes } from '../quoteIdentity';
import { isFallbackableError, type RouteOptions, type SourceRouter } from '../router';
import { CN_EXCHANGES, routeQuoteBatch } from '../services/nodeQuoteService';
import { asyncPool, getSdkErrorCode, UpstreamError } from '../core';
import { AbortedError } from '../core/errors';
import { resolveDateRange } from '../dateRange';
import {
  historyPages,
  minuteOptions,
  normalizeMinutes,
  type MarketMinuteInput,
  type MarketMinuteBar,
  type MarketBatchOptions,
  type MarketBatchItem,
} from './bars';
import type { MinuteRow } from './bars';
import type { HistoryKlineRequestOptions } from '../providers/eastmoney/historyKlineFactory';
import type { HistoryKline } from '../types/kline';
import { MarketRegistry, type MarketInput, type MarketSymbol } from './registry';

export * from './registry';
export interface MarketQuoteRow extends QuoteClockInput, Omit<QuoteDetails, 'bid' | 'ask'> {
  market: string;
  code: string;
  marketId?: string;
  bid?: number | null | { price: number; volume: number }[];
  ask?: number | null | { price: number; volume: number }[];
  exchange?: string;
  assetType?: string;
  source: string;
  price: number;
  name: string;
  changePercent: number | null;
  timestamp: number | null;
  currency?: string;
}
export interface UnifiedQuote extends MarketSymbol, Partial<QuoteTiming>, QuoteDetails {
  price: number;
  name: string;
  changePercent: number | null;
  timestamp: number | null;
  timezone: string;
  currency: string;
  source: string;
}
export interface MarketQuotes {
  quotes: UnifiedQuote[];
  missing: MarketSymbol[];
}
export interface MarketHistoryInput
  extends HistoryKlineRequestOptions,
    Partial<Omit<MarketSymbol, 'code'>> {
  symbol: string;
}
export type MarketBar = Omit<HistoryKline, 'tz'> & { tz: string; currency?: string };

function identity(s: MarketSymbol): string {
  return JSON.stringify([s.market, s.exchange, s.assetType, s.code]);
}

function wireCode(s: MarketSymbol): string {
  const prefixes: Record<string, string> = { SSE: 'sh', SZSE: 'sz', BSE: 'bj' };
  return s.market === 'CN' && prefixes[s.exchange] ? prefixes[s.exchange] + s.code : s.code;
}

export class MarketService {
  constructor(
    private markets: MarketRegistry,
    private router: SourceRouter,
    private fallback = true
  ) {}

  private check(symbol: MarketSymbol, capability: 'quotes' | 'history' | 'minute') {
    const market = this.markets.get(symbol.market);
    if (!market.capabilities.includes(capability)) {
      throw new InvalidArgumentError(`${symbol.market} does not support ${capability}`);
    }
    return market;
  }

  async get(
    inputs: readonly MarketInput[],
    route: RouteOptions & FreshnessOptions & QuoteFieldOptions = {}
  ): Promise<MarketQuotes> {
    if (!Array.isArray(inputs)) throw new InvalidArgumentError('Expected an array of symbols');
    const policy = freshnessPolicy(route);
    const fields = parseFields(route.fields);

    const requested = inputs.map((input) => this.markets.resolve(input));
    const groups = new Map<string, Map<string, MarketSymbol>>();
    for (const symbol of requested) {
      this.check(symbol, 'quotes');
      const group = groups.get(symbol.market) ?? new Map<string, MarketSymbol>();
      group.set(identity(symbol), symbol);
      groups.set(symbol.market, group);
    }

    const hits = new Map<string, UnifiedQuote>();
    const failures: unknown[] = [];
    await Promise.all(
      [...groups].map(async ([id, group]) => {
        const market = this.markets.get(id);
        let at = Date.now();
        let clock = quoteClock(market, policy.maxAge, at);
        const timing = (row: MarketQuoteRow) => {
          const now = Date.now();
          if (now - at >= 1000 || (row.timestamp != null && row.timestamp > at && row.timestamp <= now)) {
            at = now;
            clock = quoteClock(market, policy.maxAge, at);
          }
          return clock(row);
        };
        const codes = new Map<string, string>();
        const byCode = new Map<string, MarketSymbol[]>();
        for (const [key, symbol] of group) {
          codes.set(key, wireCode(symbol));
          const candidates = byCode.get(symbol.code) ?? [];
          candidates.push(symbol);
          byCode.set(symbol.code, candidates);
        }
        const match = (row: MarketQuoteRow) => {
          if (
            !row ||
            row.market !== id ||
            !Number.isFinite(row.price) ||
            (row.price <= 0 && !(row.price === 0 && knownNoTradeQuotes.has(row)))
          )
            return;
          const exchange = row.exchange ?? (id === 'CN' ? CN_EXCHANGES[row.marketId ?? ''] : undefined);
          const parsed = market.normalizeSymbol(row.code, { market: id, exchange });
          if (!parsed) return;
          // An anonymous exchange or asset cannot disambiguate two listings.
          const candidates = byCode
            .get(parsed.code)
            ?.filter(
              (s) =>
                (!exchange || exchange === s.exchange) &&
                (id !== 'CN' || parsed.exchange === s.exchange) &&
                (!row.assetType || row.assetType === s.assetType)
            );
          return candidates?.length === 1 ? identity(candidates[0]) : undefined;
        };
        try {
          const rows = await routeQuoteBatch(
            this.router,
            'quotes.' + id.toLowerCase(),
            codes,
            match,
            route,
            undefined,
            policy.strict
              ? {
                  allowStale: policy.allowStale,
                  assess(row) {
                    const status = timing(row).freshnessStatus;
                    return status === 'fresh' ? 'accept' : status;
                  },
                }
              : undefined
          );
          for (const row of rows) {
            const key = match(row)!;
            hits.set(key, {
              ...group.get(key)!,
              ...timing(row),
              ...projectFields(row, fields),
              name: row.name,
              price: row.price,
              changePercent: Number.isFinite(row.changePercent) ? row.changePercent : null,
              currency: row.currency || market.defaultCurrency,
              timezone: market.timezone,
              source: row.source,
              timestamp: row.timestamp ?? null,
            });
          }
        } catch (error) {
          if (!isFallbackableError(error)) throw error;
          failures.push(error);
        }
      })
    );
    if (!hits.size && failures.length) throw failures[0];
    const quotes: UnifiedQuote[] = [];
    const missing: MarketSymbol[] = [];
    for (const s of requested) {
      const hit = hits.get(identity(s));
      if (hit) quotes.push(hit);
      else missing.push(s);
    }
    return { quotes, missing };
  }

  async history(input: MarketHistoryInput, route?: RouteOptions): Promise<MarketBar[]> {
    return this.historyWithTrace(input, route);
  }

  /** Keep the selected price source for composite research queries. */
  async historyWithTrace(
    input: MarketHistoryInput,
    route?: RouteOptions,
    onTrace?: (trace: import('../router').RouteTrace) => void
  ): Promise<MarketBar[]> {
    const { market, symbol, exchange, assetType, ...options } = input;
    const s = this.markets.resolve({ market, code: symbol, exchange, assetType });
    this.check(s, 'history');
    assertKlinePeriod(options.period ?? 'daily');
    assertAdjustType(options.adjust ?? 'qfq');
    const range = resolveDateRange(options);
    if (
      range.startDate &&
      range.endDate &&
      Date.parse(range.endDate) - Date.parse(range.startDate) > 150 * 366 * 86400000
    )
      throw new InvalidArgumentError('Requested history exceeds 150 years');
    const request = { symbol: wireCode(s), options: range, security: s };
    return this.router.execute<typeof request, MarketBar[]>(
      'kline.' + s.market.toLowerCase() + '.history',
      request,
      this.barRoute(s, route),
      onTrace,
      undefined,
      (fetchPage, provider) => historyPages(request, fetchPage, provider)
    );
  }

  private barRoute(s: MarketSymbol, route?: RouteOptions) {
    const source =
      route?.source ??
      (!this.fallback && ['CN', 'HK', 'US'].includes(s.market) ? 'eastmoney' : undefined);
    return { ...route, source, strictCapabilities: true };
  }

  async minute(input: MarketMinuteInput, route?: RouteOptions): Promise<MarketMinuteBar[]> {
    const { market, symbol, exchange, assetType } = input;
    const security = this.markets.resolve({ market, code: symbol, exchange, assetType });
    const definition = this.check(security, 'minute');
    const options = minuteOptions(input, security.market);
    const request = { symbol: wireCode(security), options, security };
    const rows = await this.router.execute<typeof request, MinuteRow[]>(
      'kline.' + security.market.toLowerCase() + '.minute',
      request,
      this.barRoute(security, route),
      undefined,
      undefined,
      async (fetchPage, provider) => {
        const raw = await fetchPage(request);
        if (!Array.isArray(raw)) throw new UpstreamError('Expected minute bars');
        return normalizeMinutes(raw, security, definition, options, provider);
      }
    );
    return rows as MarketMinuteBar[];
  }

  async intraday(input: Omit<MarketMinuteInput, 'period' | 'adjust'>, route?: RouteOptions) {
    return this.minute({ ...input, period: '1', adjust: '' }, route);
  }

  async batch(inputs: readonly MarketInput[], options: MarketBatchOptions = {}, route?: RouteOptions) {
    const { concurrency = 4, ...history } = options;
    if (
      !Array.isArray(inputs) ||
      inputs.length < 1 ||
      inputs.length > 100 ||
      !Number.isInteger(concurrency) ||
      concurrency < 1 ||
      concurrency > 8
    )
      throw new InvalidArgumentError('Expected 1–100 symbols and concurrency 1–8');
    assertKlinePeriod(history.period ?? 'daily');
    assertAdjustType(history.adjust ?? 'qfq');
    resolveDateRange(history);
    const pending = new Map<string, Promise<MarketBar[]>>();
    const items = await asyncPool<MarketBatchItem>(
      inputs.map((input) => async () => {
        if (route?.signal?.aborted) throw new AbortedError();
        let security: MarketSymbol | null = null;
        const code = typeof input === 'string' ? input : (input?.code ?? '');
        try {
          security = this.markets.resolve(input);
          const key = identity(security);
          const promise =
            pending.get(key) ?? this.history({ ...history, ...security, symbol: security.code }, route);
          pending.set(key, promise);
          const bars = await promise;
          return { input: code, security, bars, error: bars.length ? null : 'UPSTREAM_EMPTY' };
        } catch (error) {
          if (getSdkErrorCode(error) === 'ABORTED') throw error;
          return { input: code, security, bars: [], error: getSdkErrorCode(error) ?? 'UNKNOWN' };
        }
      }),
      concurrency,
      true
    );
    const missing = items
      .filter((i) => i.error)
      .map((i) => (i.security ? i.security.market + ':' + i.security.code : i.input));
    return {
      items,
      missing,
      coverage: {
        requested: items.length,
        returned: items.length - missing.length,
        partial: !!missing.length,
      },
    };
  }
}
