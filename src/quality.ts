import type { RouteTrace } from './router';
import type { MarketQuotes } from './markets';

export interface QualityMeta {
  /** Counts refer to input instruments when known. Array lengths otherwise count rows. */
  requested: number | null;
  returned: number | null;
  missingSymbols: string[];
  partial: boolean;
  degraded: boolean;
  truncated: boolean;
  /** True when at least one routed dataset came from the result cache. */
  cacheHit: boolean | null;
  sources: string[];
  /** Completion time in UTC. Never used to infer market data freshness. */
  fetchedAt: string;
  /** Range of observed quote timestamps. An unknown timestamp stays null. */
  asOf: { earliest: string; latest: string } | null;
  /** Sanitized diagnostics. No URLs, raw exception text or request headers. */
  routes: {
    capability: string;
    provider?: string;
    attempts: { provider: string; status: string; errorCode?: string; skipReason?: string }[];
  }[];
}

export interface QualityResult<T> {
  data: T;
  meta: QualityMeta;
}

function isMarketQuotes(data: unknown): data is MarketQuotes {
  return (
    !!data &&
    typeof data === 'object' &&
    'quotes' in data &&
    Array.isArray(data.quotes) &&
    'missing' in data &&
    Array.isArray(data.missing)
  );
}

export function describeQuality(data: unknown, traces: RouteTrace[]): QualityMeta {
  const sources = new Set<string>();
  let missingSymbols: string[] = [];
  let requested: number | null = null;
  let returned = Array.isArray(data) ? data.length : null;
  let min = Infinity,
    max = -Infinity;
  for (const trace of traces) {
    if (trace.selectedProvider) sources.add(trace.selectedProvider);
    if (!trace.coverage) continue;
    const { quotes, missingSymbols: missing } = trace.coverage;
    requested = (requested ?? 0) + quotes.length + missing.length;
    missingSymbols.push(...missing);
    for (const { provider, timestamp } of quotes) {
      sources.add(provider);
      if (timestamp === null || !Number.isFinite(new Date(timestamp).getTime())) continue;
      min = Math.min(min, timestamp);
      max = Math.max(max, timestamp);
    }
  }
  if (requested != null) returned = requested - missingSymbols.length;
  // The router deduplicates and uses provider codes. The public response retains
  // duplicates and disambiguates exchanges and markets in the original order.
  if (isMarketQuotes(data)) {
    returned = data.quotes.length;
    missingSymbols = data.missing.map((s) => s.market + ':' + s.code);
    requested = returned + missingSymbols.length;
  }
  const coverage =
    data &&
    typeof data === 'object' &&
    'coverage' in data &&
    data.coverage &&
    typeof data.coverage === 'object'
      ? data.coverage
      : {};
  if ('returned' in coverage && typeof coverage.returned === 'number') returned = coverage.returned;
  if ('requested' in coverage && typeof coverage.requested === 'number') requested = coverage.requested;
  if (data && typeof data === 'object' && 'source' in data && typeof data.source === 'string') {
    sources.add(data.source);
  }
  if (data && typeof data === 'object' && 'missing' in data && Array.isArray(data.missing)) {
    missingSymbols = data.missing.map((s) => (typeof s === 'string' ? s : s.market + ':' + s.code));
  }
  return {
    requested,
    returned,
    missingSymbols,
    partial: missingSymbols.length > 0 || ('partial' in coverage && coverage.partial === true),
    degraded: traces.some((t) => t.degraded),
    truncated: 'truncated' in coverage && coverage.truncated === true,
    cacheHit: traces.length ? traces.some((t) => t.selectedAdapterId?.endsWith('#cache')) : null,
    sources: [...sources],
    fetchedAt: new Date().toISOString(),
    asOf: Number.isFinite(min)
      ? { earliest: new Date(min).toISOString(), latest: new Date(max).toISOString() }
      : null,
    routes: traces.map((t) => ({
      capability: t.capability,
      provider: t.selectedProvider,
      attempts: t.attempts.map(({ provider, status, errorCode, skipReason }) => ({
        provider,
        status,
        errorCode,
        skipReason,
      })),
    })),
  };
}
