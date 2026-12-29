import {
  assertPositiveInteger, asyncPool, chunkArray, DEFAULT_BATCH_SIZE, DEFAULT_CONCURRENCY, getSdkErrorCode, MAX_BATCH_SIZE,
} from '../core';
import type { GetAllAShareQuotesOptions } from '../providers/tencent/batch';
import type { ProviderId, RouteOptions, SourceRouter } from '../router';
import { normalizeSymbol, type NormalizedSymbol } from '../symbols';
import { canonicalUsQuoteCode, knownNoTradeQuotes } from '../quoteIdentity';
import type { QuoteBatchInput } from '../adapters/quotes';
import type { FullQuote, HKQuote, SimpleQuote, USQuote } from '../quoteTypes';

type QuoteMarket = 'CN' | 'HK' | 'US';
type QuoteRow = FullQuote | HKQuote | USQuote | SimpleQuote;
export const CN_EXCHANGES: Readonly<Record<string, string>> = { '1': 'SSE', '51': 'SZSE', '62': 'BSE' };

function symbolKey(symbol: NormalizedSymbol): string {
  if (symbol.market === 'CN') return `${symbol.exchange}:${symbol.code}`;
  return symbol.market === 'US' && symbol.assetType === 'stock'
    ? canonicalUsQuoteCode(symbol.code)
    : symbol.code;
}

function requestedSymbols(codes: string[], market: QuoteMarket): Map<string, string> {
  const requested = new Map<string, string>();
  for (const code of codes) {
    let key: string;
    try {
      key = symbolKey(normalizeSymbol(code, { market }));
    } catch {
      key = `invalid:${code}`;
    }
    if (!requested.has(key)) requested.set(key, code);
  }
  return requested;
}

function isValidQuoteRow(row: QuoteRow): boolean {
  if (!Number.isFinite(row.price)) return false;
  if (row.price > 0) return true;
  return row.price === 0 && knownNoTradeQuotes.has(row);
}

function quoteKey(row: QuoteRow, market: QuoteMarket): string | undefined {
  if (!row || (row.market && row.market !== market) || !isValidQuoteRow(row)) return;
  try {
    const symbol = normalizeSymbol(row.code, { market });
    return market === 'CN' ? `${CN_EXCHANGES[row.marketId] ?? symbol.exchange}:${symbol.code}` : symbolKey(symbol);
  } catch {
    return undefined;
  }
}

/** Routes requested quotes while preserving the first valid row for each symbol. */
export class NodeQuoteService {
  constructor(private readonly router: SourceRouter) {}

  cn(codes: string[], route?: RouteOptions): Promise<FullQuote[]> {
    return this.fetch('quotes.cn', 'CN', codes, route);
  }

  cnSimple(codes: string[], route?: RouteOptions): Promise<SimpleQuote[]> {
    return this.fetch('quotes.cnSimple', 'CN', codes, route);
  }

  hk(codes: string[], route?: RouteOptions): Promise<HKQuote[]> {
    return this.fetch('quotes.hk', 'HK', codes, route);
  }

  us(codes: string[], route?: RouteOptions): Promise<USQuote[]> {
    return this.fetch('quotes.us', 'US', codes, route);
  }

  async byCodes(codes: string[], options: GetAllAShareQuotesOptions = {}, route?: RouteOptions): Promise<FullQuote[]> {
    const { batchSize = DEFAULT_BATCH_SIZE, concurrency = DEFAULT_CONCURRENCY, onProgress } = options;
    assertPositiveInteger(batchSize, 'batchSize');
    assertPositiveInteger(concurrency, 'concurrency');
    const uniqueCodes = [...requestedSymbols(codes, 'CN').values()];
    const chunks = chunkArray(uniqueCodes, Math.min(batchSize, MAX_BATCH_SIZE));
    let completed = 0;
    const results = await asyncPool(chunks.map((chunk) => async () => {
      const quotes = await this.cn(chunk, route).catch((error: unknown) => {
        if (getSdkErrorCode(error) === 'UPSTREAM_EMPTY') return [];
        throw error;
      });
      onProgress?.(++completed, chunks.length);
      return quotes;
    }), concurrency, true);
    return results.flat();
  }

  private fetch<Q extends QuoteRow>(capability: string, market: QuoteMarket, codes: string[], route?: RouteOptions): Promise<Q[]> {
    if (codes.length === 0) return Promise.resolve([]);
    const requested = requestedSymbols(codes, market);
    return routeQuoteBatch(this.router, capability, requested, row => quoteKey(row, market), route, codes);
  }
}

/** One pending set for legacy queries and registered markets. */
export interface BatchAcceptance<Q> {
  assess(row: Q): 'accept' | 'stale' | 'unknown' | 'suspended';
  allowStale: boolean;
}
export function routeQuoteBatch<Q extends { code: string; timestamp?: number | null }>(
  router: SourceRouter,
  capability: string,
  requested: Map<string, string>,
  keyFor: (row: Q) => string | undefined,
  route?: RouteOptions,
  codes = [...requested.values()],
  policy?: BatchAcceptance<Q>
): Promise<Q[]> {
  const pending = new Map(requested);
  const provisional = new Map<string, { row: Q; provider: ProviderId }>();
  const rejected = new Map<string, string>();
  const answered = new Map<string, { row: Q; provider: ProviderId }>();
  return router.execute<QuoteBatchInput, Q[]>(capability, { codes }, route, undefined, {
    get size() {
      return answered.size;
    },
    pendingInput: () => ({ codes: [...pending.values()] }),
    collect: (rows, provider) => {
      for (const row of rows) {
        const key = keyFor(row);
        if (key === undefined || !pending.has(key)) continue;
        const status = policy?.assess(row) ?? 'accept';
        if (status !== 'accept') {
          const prev = provisional.get(key);
          if (!prev || (row.timestamp ?? 0) > (prev.row.timestamp ?? 0)) {
            rejected.set(key, status);
            if (
              policy?.allowStale &&
              (row.timestamp == null || (row.timestamp > 0 && row.timestamp <= Date.now()))
            ) {
              provisional.set(key, { row, provider });
            }
          }
          continue;
        }
        pending.delete(key);
        rejected.delete(key);
        answered.set(key, { row, provider });
      }
      return pending.size === 0;
    },
    finalize: !policy?.allowStale
      ? undefined
      : () => {
          for (const [key, fallback] of provisional) {
            if (pending.delete(key)) answered.set(key, fallback);
          }
        },
    result: () =>
      [...requested.keys()].flatMap((key) => {
        const hit = answered.get(key);
        return hit ? [hit.row] : [];
      }),
    coverage: () => ({
      quotes: Array.from(requested).flatMap(([key, symbol]) => {
        const hit = answered.get(key);
        if (!hit) return [];
        const timestamp = hit.row.timestamp ?? null;
        return [{ symbol, provider: hit.provider, timestamp }];
      }),
      missingSymbols: [...pending.values()],
      ...(rejected.size
        ? {
            freshnessIssues: [...rejected].map(([key, reason]) => ({
              symbol: requested.get(key)!,
              reason,
              returned: answered.has(key),
            })),
          }
        : {}),
    }),
  });
}
