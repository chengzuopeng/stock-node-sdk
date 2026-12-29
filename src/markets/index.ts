import { freshnessPolicy, quoteClock, type FreshnessOptions, type QuoteClockInput, type QuoteTiming } from './freshness';
export * from './freshness';
import { assertAdjustType, assertKlinePeriod, InvalidArgumentError } from '../core';
import { knownNoTradeQuotes } from '../quoteIdentity';
import { isFallbackableError, type RouteOptions, type SourceRouter } from '../router';
import { CN_EXCHANGES, routeQuoteBatch } from '../services/nodeQuoteService';
import type { KlineService } from '../sdk/klineService';
import type { HistoryKlineRequestOptions } from '../providers/eastmoney/historyKlineFactory';
import type { HistoryKline } from '../types/kline';
import { MarketRegistry, type MarketInput, type MarketSymbol } from './registry';

export * from './registry';
export interface MarketQuoteRow extends QuoteClockInput {
  market: string;
  code: string;
  marketId?: string;
  exchange?: string;
  assetType?: string;
  source: string;
  price: number;
  name: string;
  changePercent: number | null;
  timestamp: number | null;
  currency?: string;
}
export interface UnifiedQuote extends MarketSymbol, Partial<QuoteTiming> {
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
export interface MarketHistoryInput extends HistoryKlineRequestOptions, Partial<Omit<MarketSymbol, 'code'>> {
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
  constructor(private markets: MarketRegistry, private router: SourceRouter, private kline: KlineService) {}

  private check(symbol: MarketSymbol, capability: 'quotes' | 'history') {
    const market = this.markets.get(symbol.market);
    if (!market.capabilities.includes(capability)) {
      throw new InvalidArgumentError(`${symbol.market} does not support ${capability}`);
    }
    return market;
  }

  async get(inputs: readonly MarketInput[], route: RouteOptions & FreshnessOptions = {}): Promise<MarketQuotes> {
    if (!Array.isArray(inputs)) throw new InvalidArgumentError('Expected an array of symbols');
    const policy = freshnessPolicy(route);
    const now = Date.now();
    const requested = inputs.map(input => this.markets.resolve(input));
    const groups = new Map<string, Map<string, MarketSymbol>>();
    for (const symbol of requested) {
      this.check(symbol, 'quotes');
      const group = groups.get(symbol.market) ?? new Map<string, MarketSymbol>();
      group.set(identity(symbol), symbol);
      groups.set(symbol.market, group);
    }

    const hits = new Map<string, UnifiedQuote>();
    const failures: unknown[] = [];
    await Promise.all([...groups].map(async ([id, group]) => {
      const market = this.markets.get(id);
      const timing = quoteClock(market,policy.maxAge,now);
      const codes = new Map<string, string>();
      const byCode = new Map<string, MarketSymbol[]>();
      for (const [key, symbol] of group) {
        codes.set(key, wireCode(symbol));
        const candidates = byCode.get(symbol.code) ?? [];
        candidates.push(symbol);
        byCode.set(symbol.code, candidates);
      }
      const match = (row: MarketQuoteRow) => {
        if (!row || row.market !== id || !Number.isFinite(row.price) ||
            (row.price <= 0 && !(row.price === 0 && knownNoTradeQuotes.has(row)))) return;
        const exchange = row.exchange ?? (id === 'CN' ? CN_EXCHANGES[row.marketId ?? ''] : undefined);
        const parsed = market.normalizeSymbol(row.code, { market: id, exchange });
        if (!parsed) return;
        // An anonymous exchange or asset cannot disambiguate two listings.
        const candidates = byCode.get(parsed.code)?.filter(s =>
          (!exchange || exchange === s.exchange) &&
          (id !== 'CN' || parsed.exchange === s.exchange) &&
          (!row.assetType || row.assetType === s.assetType));
        return candidates?.length === 1 ? identity(candidates[0]) : undefined;
      };
      try {
        const rows = await routeQuoteBatch(this.router, 'quotes.' + id.toLowerCase(), codes, match, route, undefined, policy.strict ? {
          allowStale: policy.allowStale,
          assess(row) {
            const status=timing(row).freshnessStatus;
            return status==='fresh' ? 'accept' : status;
          },
        } : undefined);
        for (const row of rows) {
          const key = match(row)!;
          hits.set(key, { ...group.get(key)!, ...timing(row), name: row.name, price: row.price,
            changePercent: Number.isFinite(row.changePercent) ? row.changePercent : null,
            currency: row.currency || market.defaultCurrency, timezone: market.timezone,
            source: row.source, timestamp: row.timestamp ?? null });
        }
      } catch (error) {
        if (!isFallbackableError(error)) throw error;
        failures.push(error);
      }
    }));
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
    const { market, symbol, exchange, assetType, ...options } = input;
    const s = this.markets.resolve({ market, code: symbol, exchange, assetType });
    this.check(s, 'history');
    assertKlinePeriod(options.period ?? 'daily');
    assertAdjustType(options.adjust ?? 'qfq');
    const code = wireCode(s);
    if (s.market === 'CN') return this.kline.getHistoryKline(code, options, route);
    if (s.market === 'HK') return this.kline.getHKHistoryKline(code, options, route);
    if (s.market === 'US') return this.kline.getUSHistoryKline(code, options, route);
    return this.router.execute('kline.' + s.market.toLowerCase() + '.history',
      { symbol: code, options, security: s }, route);
  }
}
