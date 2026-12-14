import { addDays, todayInTz, type MarketTz } from './core/time';
import { isoDate, requireDate } from './dateRange';
import type { MarketDefinition } from './markets';
import type { RouteTrace } from './router';

export interface IntegrityIssue {
  code:
    | 'insufficient_history'
    | 'invalid_date'
    | 'invalid_bar'
    | 'duplicate'
    | 'out_of_order'
    | 'non_trading_day'
    | 'missing_session'
    | 'before_listing'
    | 'suspended'
    | 'calendar_unknown'
    | 'missing_field'
    | 'report_gap'
    | 'revision_conflict'
    | 'budget_exhausted'
    | 'amendment_unresolved'
    | 'limited_scope'
    | 'mapping_unavailable'
    | 'page_gap'
    | 'empty'
    | 'stale'
    | 'unknown_time'
    | 'upstream_error'
    | 'missing_credentials';
  count: number;
  /** A bounded sample of dates, symbols or field names. */
  examples: string[];
  severity: 'warning' | 'partial';
}
export interface QualityOptions {
  /** Optional reference facts. Gaps are never interpreted as suspensions without evidence. */
  listedOn?: string;
  suspendedDates?: readonly string[];
  minBars?: number;
  /** Known expected size of this page, excluding the next page. */
  expectedRows?: number;
}
export function issue(
  code: IntegrityIssue['code'],
  count = 1,
  examples: string[] = [],
  severity: IntegrityIssue['severity'] = 'partial'
): IntegrityIssue {
  return { code, count, examples: examples.slice(0, 5), severity };
}
function collector() {
  const byCode = new Map<string, IntegrityIssue>();
  return {
    add(code: IntegrityIssue['code'], value: string, severity?: IntegrityIssue['severity']) {
      const row = byCode.get(code) ?? issue(code, 0, [], severity);
      row.count++;
      if (row.examples.length < 5) row.examples.push(value);
      byCode.set(code, row);
    },
    values: () => [...byCode.values()],
  };
}

type Row = Record<string, unknown>;
export function inspectHistory(
  rows: readonly unknown[],
  market: MarketDefinition,
  query: RouteTrace['query'] = {},
  options: QualityOptions = {}
): IntegrityIssue[] {
  const findings = collector(),
    seen = new Set<string>();
  let first = '',
    last = '',
    previous = '',
    valid = 0;
  const daily = !query.period || query.period === 'daily';
  for (const raw of rows) {
    const row = (raw ?? {}) as Row;
    const date = isoDate(row.date);
    if (!date) {
      findings.add('invalid_date', String(seen.size));
      continue;
    }
    if (seen.has(date)) {
      findings.add('duplicate', date);
      continue;
    }
    seen.add(date);
    if (date < previous) findings.add('out_of_order', date);
    previous = date;
    if (!first || first > date) first = date;
    if (last < date) last = date;
    const { open, high, low, close } = row;
    if (
      ![open, high, low, close].every(Number.isFinite) ||
      Number(high) < Math.max(Number(low), Number(open), Number(close)) ||
      Number(low) > Math.min(Number(open), Number(close)) ||
      (row.volume != null && (!Number.isFinite(row.volume) || Number(row.volume) < 0))
    ) {
      findings.add('invalid_bar', date);
    } else valid++;
    if (daily && market.calendar(date)?.kind === 'closed') findings.add('non_trading_day', date);
  }
  const result: IntegrityIssue[] = [];
  if (options.minBars && valid < options.minBars)
    result.push(issue('insufficient_history', options.minBars - valid));
  if (!daily) return result.concat(findings.values());
  const start = isoDate(query.startDate) ?? first;
  const end = isoDate(query.endDate) ?? last;
  const listed = options.listedOn && requireDate(options.listedOn, 'listedOn');
  const suspended = new Set(options.suspendedDates?.map((d) => requireDate(d, 'suspendedDate')));
  const now = Date.now();
  const today = todayInTz(market.timezone as MarketTz, now);
  // Only completed, published sessions count. Skip whole uncovered years.
  if (start && end)
    for (let date = start; date <= end && date <= today; date = addDays(date, 1)) {
      const session = market.calendar(date);
      if (!session) {
        findings.add('calendar_unknown', date, 'warning');
        if (['CN', 'HK', 'US'].includes(market.id)) date = date.slice(0, 4) + '-12-31';
        continue;
      }
      if (
        seen.has(date) ||
        session.kind === 'closed' ||
        (session.periods.at(-1)?.closeTimestamp ?? Infinity) > now
      )
        continue;
      if (listed && date < listed) findings.add('before_listing', date, 'warning');
      else if (suspended.has(date)) findings.add('suspended', date, 'warning');
      else findings.add('missing_session', date);
    }
  return result.concat(findings.values());
}

const coreFields: Record<string, string[]> = {
  'financial.income': ['totalRevenue', 'netProfit'],
  'financial.balance': ['totalAssets', 'totalLiabilities'],
  'financial.cashflow': ['operatingCashFlow'],
  'financial.indicators': ['eps', 'netProfit'],
};
export function inspectStatements(rows: unknown[], trace: RouteTrace): IntegrityIssue[] {
  const fields = coreFields[trace.capability];
  if (!Array.isArray(fields)) return [];
  const findings = collector();
  const groups = new Map<string, Set<string>>();
  for (const raw of rows) {
    const row = (raw ?? {}) as Row;
    const date = isoDate(row.reportDate);
    if (!date) {
      findings.add('invalid_date', 'reportDate');
      continue;
    }
    const period = (row.filing as Row | undefined)?.period ?? trace.query?.period ?? 'unknown';
    const key = String(period);
    const dates = groups.get(key) ?? new Set<string>();
    if (dates.has(date)) findings.add('duplicate', date);
    dates.add(date);
    groups.set(key, dates);
    for (const field of fields)
      if (!Number.isFinite(row[field])) findings.add('missing_field', date + ' ' + field);
  }
  for (const [period, set] of groups) {
    const dates = [...set].sort();
    // A 52/53-week fiscal calendar can shift period end dates. Do not impose
    // a quarterly cadence on half-year, cumulative or unspecified statements.
    const maxDays = period === 'quarterly' ? 110 : 380;
    for (let i = 1; i < dates.length; i++) {
      if (Date.parse(dates[i]) - Date.parse(dates[i - 1]) > maxDays * 86400000)
        findings.add('report_gap', dates[i]);
    }
  }
  return findings.values();
}
