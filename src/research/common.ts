import { createHash, randomUUID } from 'node:crypto';
import { InvalidArgumentError, UpstreamError, AbortedError, addDays } from '../core';
import { parseMarketTime, type MarketTz } from '../core/time';
import { budgetExhausted } from './budget';
import { isoDate } from '../dateRange';
import type { MarketInput, MarketSymbol, MarketRegistry, MarketService } from '../markets';
import type { RouteOptions, SourceRouter } from '../router';
import { issue, type IntegrityIssue } from '../integrity';
import type {
  ResearchList,
  ResearchPage,
  ResearchCoverage,
  ResearchInput,
  Referenced,
  Evidence,
  Publication,
} from './types';

export function check(ok: unknown, message: string, reason?: string): asserts ok {
  if (!ok) throw new InvalidArgumentError(message, reason ? { reason } : undefined);
}
export function valid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new UpstreamError(message);
}
export function choice<T extends string>(input: unknown, choices: readonly T[], fallback: T): T {
  const v = input === undefined ? fallback : input;
  check(choices.includes(v as T), 'Expected one of ' + choices.join(', '));
  return v as T;
}
export function list<T extends string>(
  input: T[] | undefined,
  choices: readonly T[],
  defaults: readonly T[] = choices
): T[] {
  const vals = input === undefined ? defaults : input;
  check(
    Array.isArray(vals) && vals.length && vals.every((v) => choices.includes(v)),
    'Expected non-empty list of ' + choices.join(', ')
  );
  return [...new Set(vals)];
}
export function count(n: number | undefined, fallback: number, max: number) {
  const v = n === undefined ? fallback : n;
  check(Number.isSafeInteger(v) && v > 0 && v <= max, 'Expected integer between 1 and ' + max);
  return v;
}
export function date(v: unknown) {
  check(typeof v === 'string' && v.length === 10 && isoDate(v), 'Expected YYYY-MM-DD');
  return v;
}
export function range(q: { startDate?: string; endDate?: string }, maxDays: number) {
  const a = date(q.startDate),
    b = date(q.endDate);
  check(b >= a && Date.parse(b) - Date.parse(a) < maxDays * 86400000, 'Invalid or excessive date range');
  return [a, b] as const;
}
export function yearsAgo(d: string, n: number) {
  const stamp = Date.parse(d),
    t = new Date(stamp);
  t.setUTCFullYear(t.getUTCFullYear() - n);
  if (t.getUTCDate() !== Number(d.slice(-2))) t.setUTCDate(0);
  return t.toISOString().slice(0, 10);
}
export function localDate(tz: string, instant = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(instant);
  return ['year', 'month', 'day'].map((k) => parts.find((p) => p.type === k)?.value).join('-');
}
export function cutoff(asOf: string | undefined, tz: string) {
  if (asOf === undefined) return Date.now();
  check(date(asOf) <= localDate(tz), 'asOf cannot be in the future');
  return Math.min(Date.now(), parseMarketTime(asOf + ' 23:59:59', tz as MarketTz) + 999);
}
export function published(row: Publication, tz: string) {
  if (row.publishedAt && /(Z|[+-]\d\d:\d\d)$/.test(row.publishedAt)) return Date.parse(row.publishedAt);
  if (!row.publishedDate || !isoDate(row.publishedDate)) return NaN;
  return parseMarketTime(row.publishedDate + ' 23:59:59', (row.sourceTimezone ?? tz) as MarketTz) + 999;
}
export const hash = (input: unknown) =>
  createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 24);
export function link(url?: string | null) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return null;
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_.*|fbclid|gclid|ref_src)$|key|token|auth|signature|secret/i.test(k))
        u.searchParams.delete(k);
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}
export const unique = (ids: string[]) => [...new Set(ids)];
export function requireRows(rows: object[], route?: RouteOptions) {
  for (const field of route?.requiredFields ?? [])
    valid(
      rows.every((row) => Object.hasOwn(row, field) && row[field as keyof typeof row] != null),
      'Required research field unavailable: ' + field
    );
}
export function stop(error: unknown, route?: RouteOptions) {
  if (route?.signal?.aborted || (error as { code?: string })?.code === 'ABORTED')
    throw new AbortedError();
}
export class Report {
  evidence = new Map<string, Evidence>();
  coverage: ResearchCoverage;
  constructor(
    scope: ResearchCoverage['scope'],
    q: { startDate?: string; endDate?: string; asOf?: string } = {}
  ) {
    this.coverage = {
      scope,
      start: q.startDate ?? null,
      end: q.endDate ?? null,
      cutoff: q.asOf ?? null,
      observed: 0,
      expected: null,
      returned: 0,
      partial: false,
      truncated: false,
      hasNext: false,
      issues: [],
    };
  }
  cite(provider: string, row: Publication = {}, tz?: string) {
    const publishedAt = row.publishedAt ?? null,
      publishedDate = row.publishedDate ?? publishedAt?.slice(0, 10) ?? null;
    const ref = {
      provider,
      nativeId: row.nativeId ?? null,
      url: link(row.url),
      publishedAt,
      publishedDate,
      sourceTimezone: row.sourceTimezone ?? tz ?? null,
    };
    const id = hash(ref);
    if (!this.evidence.has(id))
      this.evidence.set(id, {
        id,
        ...ref,
        timePrecision: publishedAt ? 'instant' : publishedDate ? 'date' : 'unknown',
        fetchedAt: new Date().toISOString(),
      });
    return id;
  }
  warn(
    code: IntegrityIssue['code'],
    example: string,
    severity: IntegrityIssue['severity'] = 'partial',
    n = 1
  ) {
    const found = this.coverage.issues.find((v) => v.code === code && v.severity === severity);
    if (found) {
      found.count += n;
      if (found.examples.length < 5 && !found.examples.includes(example)) found.examples.push(example);
    } else this.coverage.issues.push(issue(code, n, [example], severity));
    if (severity === 'partial') this.coverage.partial = true;
  }
  partition(id: string, value: NonNullable<ResearchCoverage['partitions']>[string]) {
    (this.coverage.partitions ??= {})[id] = value;
    if (value !== 'ok' && value !== 'empty')
      this.warn(value === 'failed' ? 'upstream_error' : 'missing_field', id);
  }
  finish<T extends Referenced>(items: T[]): ResearchList<T> {
    if (budgetExhausted()) this.warn('budget_exhausted', 'request_limit');
    const ids = new Set(items.flatMap((i) => i.evidenceIds));
    for (const row of items)
      if ('url' in row) row.url = link(typeof row.url === 'string' ? row.url : null);
    return {
      items,
      coverage: { ...this.coverage, observed: items.length, returned: items.length },
      evidence: [...this.evidence.values()].filter((r) => ids.has(r.id)),
      nextPageToken: null,
    };
  }
}

export class ResearchContext {
  private snapshots = new Map<
    string,
    { expires: number; fingerprint: string; offset: number; data: ResearchList<Referenced> }
  >();
  constructor(
    readonly router: SourceRouter,
    readonly markets: MarketRegistry,
    readonly prices: MarketService
  ) {}
  stock(symbol: MarketInput) {
    const s = this.markets.resolve(symbol);
    check(s.assetType === 'stock', 'Expected a listed stock');
    return s;
  }
  zone(s: MarketSymbol | string) {
    return this.markets.get(typeof s === 'string' ? s : s.market).timezone;
  }
  async read<T>(
    cap: string,
    input: ResearchInput,
    route?: RouteOptions,
    validate?: (rows: T[], provider: string) => void
  ) {
    let provider = '';
    // Validate within a provider attempt so a corrupt page invalidates the entire set.
    const rows = await this.router.execute<ResearchInput, T[]>(
      cap,
      input,
      { ...route, strictCapabilities: true, requiredFields: undefined },
      undefined,
      undefined,
      async (fetch, p) => {
        const values = await fetch(input);
        valid(Array.isArray(values), 'Malformed ' + cap + ' response');
        validate?.(values, p);
        provider = p;
        return values;
      }
    );
    return { rows, provider };
  }
  async page<T extends Referenced>(
    name: string,
    query: object,
    options: ResearchPage,
    route: RouteOptions | undefined,
    load: () => Promise<ResearchList<T>>,
    fixed = false
  ): Promise<ResearchList<T>> {
    const size = count(options.pageSize, 50, 200),
      token = options.pageToken;
    if (route?.signal?.aborted) throw new AbortedError();
    const fingerprint = hash([
      name,
      Object.entries(query)
        .filter(([k, v]) => k !== 'pageToken' && v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
      this.router.getCacheScope(name, route),
      route?.requiredFields,
    ]);
    for (const [id, s] of this.snapshots) if (s.expires <= Date.now()) this.snapshots.delete(id);
    let data: ResearchList<T>,
      offset = 0;
    if (token !== undefined && !fixed) {
      const s = this.snapshots.get(token);
      check(s, 'Unknown or expired research cursor', 'cursor_expired');
      check(s.fingerprint === fingerprint, 'Cursor does not match query', 'cursor_mismatch');
      data = s.data as ResearchList<T>;
      offset = s.offset;
    } else data = await load();
    const version = fixed ? hash([fingerprint, data.items]) : '';
    if (fixed && token !== undefined) {
      check(
        typeof token === 'string' && /^\d+\.[a-f0-9]{24}$/.test(token),
        'Invalid cursor',
        'cursor_mismatch'
      );
      offset = Number(token.split('.')[0]);
      check(
        token === offset + '.' + hash([version, offset]) && offset < data.items.length,
        'File version or query changed',
        'cursor_mismatch'
      );
    }
    let end = Math.min(offset + size, data.items.length),
      items = data.items.slice(offset, end);
    const refs = () => {
      const ids = new Set(items.flatMap((r) => r.evidenceIds));
      return data.evidence.filter((e) => ids.has(e.id));
    };
    let evidence = refs();
    while (items.length && JSON.stringify([items, evidence]).length > 68000) {
      if (items.length === 1) throw new InvalidArgumentError('Result too large. Select fewer fields.');
      items = items.slice(0, Math.ceil(items.length / 2));
      end = offset + items.length;
      evidence = refs();
    }
    const more = end < data.items.length;
    let nextPageToken: string | null = null;
    if (more) {
      if (fixed) nextPageToken = end + '.' + hash([version, end]);
      else {
        nextPageToken = randomUUID();
        if (this.snapshots.size >= 32) this.snapshots.delete(this.snapshots.keys().next().value!);
        this.snapshots.set(nextPageToken, {
          expires: Date.now() + 120000,
          fingerprint,
          offset: end,
          data,
        });
      }
    }
    return {
      items: structuredClone(items),
      evidence: structuredClone(evidence),
      coverage: {
        ...structuredClone(data.coverage),
        returned: items.length,
        truncated: more || data.coverage.truncated,
        hasNext: more || data.coverage.hasNext,
      },
      nextPageToken,
    };
  }
}
export function symbolKey(s: MarketSymbol) {
  return s.market + ':' + s.code;
}
export const previous = (d: string) => addDays(d, -1);
