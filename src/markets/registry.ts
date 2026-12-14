import { InvalidArgumentError } from '../core/errors';
import { getPublishedSession, marketTimeZone } from '../adapters/exchangeSchedules';
import type { TradingSession } from '../dataTypes';
import { normalizeSymbol, type AssetType } from '../symbols';
import { canonicalUsQuoteCode } from '../quoteIdentity';

export interface MarketSymbol {
  code: string;
  market: string;
  exchange: string;
  assetType: AssetType;
}
export type MarketInput = string | (Pick<MarketSymbol, 'code'> & Partial<MarketSymbol>);
export type MarketSession = Omit<TradingSession, 'market' | 'tz'> & { market: string; tz: string };
export interface MarketDefinition {
  id: string;
  name: string;
  timezone: string;
  defaultCurrency: string;
  exchanges: readonly string[];
  capabilities: readonly ('quotes' | 'history' | 'minute')[];
  /** Return undefined if this market does not recognize the input. */
  normalizeSymbol(code: string, hint: Partial<MarketSymbol>): Omit<MarketSymbol, 'market'> | undefined;
  /** Return undefined outside published calendar coverage. */
  calendar(date: string): MarketSession | undefined;
}

function builtin(id: 'CN' | 'HK' | 'US', name: string, defaultCurrency: string, exchanges: string[]): MarketDefinition {
  const legacy = id === 'CN' ? 'A' : id;
  return {
    id, name, defaultCurrency, exchanges, timezone: marketTimeZone(legacy),
    capabilities: ['quotes', 'history', 'minute'],
    normalizeSymbol(code, hint) {
      try {
        const s = normalizeSymbol(code, {
          market: hint.market || hint.exchange ? id : undefined,
          exchange: hint.exchange, assetType: hint.assetType,
        });
        if (s.market !== id || !exchanges.includes(s.exchange)) return;
        return { code: id === 'US' ? canonicalUsQuoteCode(s.code) : s.code,
          exchange: s.exchange, assetType: s.assetType };
      } catch { return undefined; }
    },
    calendar(date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date) {
        throw new InvalidArgumentError('Expected a valid local date YYYY-MM-DD');
      }
      const session = getPublishedSession(legacy, date);
      return session && { ...session, market: id };
    },
  };
}

const upper = (value: string) => value.trim().toUpperCase();
const canonical = (value: string) => upper(value) === 'A' ? 'CN' : upper(value);

export class MarketRegistry {
  private definitions = new Map<string, MarketDefinition>();

  constructor() {
    this.register(builtin('CN', '中国大陆', 'CNY', ['SSE', 'SZSE', 'BSE', 'CSI']));
    this.register(builtin('HK', '中国香港', 'HKD', ['HKEX', 'HSI']));
    this.register(builtin('US', '美国', 'USD', ['US', 'NASDAQ', 'NYSE', 'AMEX']));
  }

  register(def: MarketDefinition): this {
    if (!/^[A-Z][A-Z0-9_]{1,15}$/.test(def.id) || this.definitions.has(def.id) ||
        !def.exchanges.length || !/^[A-Z]{3}$/.test(def.defaultCurrency)) {
      throw new InvalidArgumentError(`Invalid or duplicate market definition: ${def.id}`);
    }
    // Verify the IANA zone even when no live adapter has been installed yet.
    try { new Intl.DateTimeFormat('en', { timeZone: def.timezone }); }
    catch { throw new InvalidArgumentError('Invalid market timezone'); }
    this.definitions.set(def.id, Object.freeze({
      ...def, exchanges: Object.freeze([...def.exchanges]), capabilities: Object.freeze([...def.capabilities]),
    }));
    return this;
  }

  list(): MarketDefinition[] { return Array.from(this.definitions.values()); }

  get(id: string): MarketDefinition {
    const market = this.definitions.get(canonical(id));
    if (!market) throw new InvalidArgumentError(`Unknown market: ${id}`);
    return market;
  }

  resolve(input: MarketInput): MarketSymbol {
    const ref = typeof input === 'string' ? { code: input } : input;
    if (typeof ref?.code !== 'string' || !ref.code.trim()) throw new InvalidArgumentError('Expected a symbol');
    const parts = ref.code.trim().split(':');
    const prefix = parts.length === 2 ? canonical(parts[0]) : undefined;
    const market = ref.market ? canonical(ref.market) : prefix;
    const exchange = ref.exchange && upper(ref.exchange);
    const code = parts.at(-1)!.trim();
    if (!code || parts.length > 2 || (parts.length === 2 && prefix !== market) || prefix === '') {
      throw new InvalidArgumentError('Invalid market prefix');
    }
    const matches: MarketSymbol[] = [];
    for (const def of market ? [this.get(market)] : this.list()) {
      if (exchange && !def.exchanges.includes(exchange)) continue;
      const found = def.normalizeSymbol(code, { market, exchange, assetType: ref.assetType });
      if (found?.code && def.exchanges.includes(found.exchange) &&
          (!exchange || found.exchange === exchange) && (!ref.assetType || ref.assetType === found.assetType)) {
        matches.push({ ...found, market: def.id });
      }
    }
    if (matches.length !== 1) throw new InvalidArgumentError(
      matches.length ? `Ambiguous symbol ${code}. Specify market or exchange.` : `Unsupported symbol: ${code}`
    );
    return matches[0];
  }
}
