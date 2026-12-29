import type { RouteTrace } from './router';
import {
  inspectHistory,
  inspectStatements,
  issue,
  type IntegrityIssue,
  type QualityOptions,
} from './integrity';
import type { MarketRegistry, MarketQuotes } from './markets';

export interface QualityMeta {
  status: 'ok' | 'partial' | 'empty';
  issues: IntegrityIssue[];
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

export function describeQuality(
  data: unknown,
  traces: RouteTrace[],
  markets?: MarketRegistry,
  options: QualityOptions = {}
): QualityMeta {
  const issues: IntegrityIssue[] = [];
  const sources = new Set<string>();
  let missingSymbols: string[] = [];
  let requested: number | null = null;
  let returned = Array.isArray(data) ? data.length : null;
  let min = Infinity,
    max = -Infinity;
  for (const trace of traces) {
    if (trace.selectedProvider) sources.add(trace.selectedProvider);
    if (!trace.coverage) continue;
    for (const detail of trace.coverage.freshnessIssues ?? []) {
      const code =
        detail.reason === 'unknown'
          ? 'unknown_time'
          : detail.reason === 'suspended'
            ? 'suspended'
            : 'stale';
      const previous = issues.find((i) => i.code === code);
      if (!previous) issues.push(issue(code, 1, [detail.symbol]));
      else {
        previous.count++;
        if (previous.examples.length < 5) previous.examples.push(detail.symbol);
      }
    }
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
  // The ranking and its optional quotes have separate provenance. A disabled
  // or unavailable quote provider must not appear as a successful data source.
  if (Array.isArray(data) && traces.some((trace) => trace.capability === 'sentiment.popularity')) {
    for (const row of data) {
      if (typeof row?.quoteSource === 'string') sources.add(row.quoteSource);
    }
  }
  if (requested != null) returned = requested - missingSymbols.length;
  // The router deduplicates and uses provider codes. The public response retains
  // duplicates and disambiguates exchanges and markets in the original order.
  if (isMarketQuotes(data)) {
    returned = data.quotes.length;
    missingSymbols = data.missing.map((s) => s.market + ':' + s.code);
    requested = returned + missingSymbols.length;
    if (!traces.some((t) => t.coverage?.freshnessIssues)) {
      const stale = data.quotes.filter((q) => q.stale);
      if (stale.length)
        issues.push(
          issue(
            'stale',
            stale.length,
            stale.map((q) => q.market + ':' + q.code),
            'warning'
          )
        );
    }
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
  const snapshot = data && typeof data === 'object' && 'snapshot' in data ? data.snapshot : data;
  if (
    snapshot &&
    typeof snapshot === 'object' &&
    'expiresAt' in snapshot &&
    'asOf' in snapshot &&
    'sources' in snapshot &&
    Array.isArray(snapshot.sources)
  ) {
    for (const source of snapshot.sources) if (typeof source === 'string') sources.add(source);
    const range = snapshot.asOf;
    if (
      range &&
      typeof range === 'object' &&
      'earliest' in range &&
      'latest' in range &&
      typeof range.earliest === 'string' &&
      typeof range.latest === 'string'
    ) {
      min = Date.parse(range.earliest);
      max = Date.parse(range.latest);
    }
    if (returned === null && 'observed' in snapshot && typeof snapshot.observed === 'number')
      returned = snapshot.observed;
  }
  if ('scope' in coverage && data && typeof data === 'object' && 'evidence' in data && Array.isArray(data.evidence)) {
    for (const e of data.evidence) if (typeof e?.provider === 'string') sources.add(e.provider);
    if ('expected' in coverage && typeof coverage.expected === 'number') requested = coverage.expected;
  }
  if ('issues' in coverage && Array.isArray(coverage.issues)) issues.push(...coverage.issues);
  const trace = traces.at(-1);
  // Parallel tasks finish in arbitrary order. Use the item's own security, never
  // the last selected provider, to choose the calendar.
  if (
    markets &&
    trace?.capability.endsWith('.history') &&
    data &&
    typeof data === 'object' &&
    'items' in data &&
    Array.isArray(data.items)
  ) {
    const inspected = new Set<string>();
    for (const item of data.items) {
      if (!item?.security || !Array.isArray(item.bars) || !item.bars.length) continue;
      const identity = JSON.stringify([
        item.security.market,
        item.security.exchange,
        item.security.assetType,
        item.security.code,
      ]);
      if (inspected.has(identity)) continue;
      const market = markets.list().find((m) => m.id === item.security.market);
      if (!market) continue;
      inspected.add(identity);
      const query = traces.find(
        (t) => t.capability === 'kline.' + market.id.toLowerCase() + '.history'
      )?.query;
      for (const finding of inspectHistory(item.bars, market, query, options)) {
        const example = market.id + ':' + item.security.code;
        issues.push({ ...finding, examples: [example, ...finding.examples].slice(0, 5) });
      }
    }
  }
  if (Array.isArray(data) && trace) {
    const id = /^kline\.([a-z0-9_]+)\.history$/.exec(trace.capability)?.[1].toUpperCase();
    const market = id && markets?.list().find((m) => m.id === id);
    if (market) issues.push(...inspectHistory(data, market, trace.query, options));
    if (trace.capability.startsWith('financial.')) issues.push(...inspectStatements(data, trace));
  }
  if (returned != null && options.expectedRows != null && returned < options.expectedRows) {
    issues.push(issue('page_gap', options.expectedRows - returned));
  }
  if (returned === 0 && !missingSymbols.length) issues.push(issue('empty', 1, [], 'warning'));
  const partial =
    missingSymbols.length > 0 ||
    ('partial' in coverage && coverage.partial === true) ||
    issues.some((i) => i.severity === 'partial');
  return {
    status: partial ? 'partial' : returned === 0 ? 'empty' : 'ok',
    issues,
    requested,
    returned,
    missingSymbols,
    partial,
    degraded: traces.some((t) => t.degraded),
    truncated: 'truncated' in coverage && coverage.truncated === true,
    cacheHit:
      'cacheHit' in coverage && typeof coverage.cacheHit === 'boolean'
        ? coverage.cacheHit
        : traces.length
          ? traces.some((t) => t.selectedAdapterId?.endsWith('#cache'))
          : null,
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
