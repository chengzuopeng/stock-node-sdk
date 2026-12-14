import type { MarketInput } from '../markets';
import type { RouteOptions } from '../router';
import { isoDate } from '../dateRange';
import {
  Report,
  ResearchContext,
  check,
  choice,
  count,
  cutoff,
  list,
  previous,
  published,
  requireRows,
  unique,
  valid,
} from './common';
import {
  metricFields,
  type FactName,
  type FinancialFacts,
  type MetricField,
  type MetricPeriod,
  type MetricsOptions,
  type FinancialMetrics,
} from './types';

type Amount = { value: number; ids: string[]; revision?: string };
type Values = Partial<Record<FactName, Amount>>;
type Interval = {
  start: string;
  end: string;
  values: Values;
  currency: string;
  basis: string;
  sector: boolean;
  revision?: string;
};
export type FactRow = FinancialFacts & { ref: string; disclosedAt: number };
const length = (v: Interval) => (Date.parse(v.end) - Date.parse(v.start)) / 86400000 + 1;
function matches(days: number, period: MetricPeriod) {
  return period === 'quarter'
    ? days >= 77 && days <= 105
    : period === 'half'
      ? days >= 168 && days <= 196
      : days >= 350 && days <= 378;
}
function combine(values: Values, other: Values, sign: number) {
  const out: Values = {};
  for (const name of Object.keys(values) as FactName[]) {
    const a = values[name],
      b = other[name];
    if (!a || !b || a.revision !== b.revision) continue;
    out[name] = {
      value: a.value + sign * b.value,
      ids: unique([...a.ids, ...b.ids]),
      revision: a.revision,
    };
  }
  return out;
}
function compatible(a: Interval, b: Interval) {
  return a.basis === b.basis && a.currency === b.currency && a.revision === b.revision;
}
function fill(a: Values, b: Values) {
  for (const k of Object.keys(b) as FactName[]) a[k] ??= b[k];
}

/** No interpolation. Partition cumulative statements only where the start and basis agree. */
export function financialPeriods(raw: FactRow[], period: MetricPeriod, report: Report) {
  const byInterval = new Map<string, Interval>(),
    seen = new Map<string, { stamp: number; value: number | null }>();
  // Prefer the newest disclosed fact. An unresolved tie must stay unresolved even
  // when a third copy of the first value arrives later in the response.
  for (const f of [...raw].sort((a, b) => b.disclosedAt - a.disclosedAt)) {
    const start = f.periodStart ?? '';
    const key = [start, f.periodEnd, f.currency, f.basis ?? 'consolidated'].join('/');
    let row = byInterval.get(key);
    if (!row) {
      row = {
        start,
        end: f.periodEnd,
        currency: f.currency,
        basis: f.basis ?? 'consolidated',
        values: {},
        sector: false,
        revision: f.revision,
      };
      byInterval.set(key, row);
    }
    row.sector ||= !!f.financialSector;
    for (const k of Object.keys(f.values) as FactName[]) {
      const val = f.values[k];
      if (val == null || !Number.isFinite(val)) continue;
      const id = key + '/' + k,
        stamp = f.disclosedAt,
        prior = seen.get(id);
      if (prior && prior.stamp > stamp) continue;
      if (prior && prior.stamp === stamp && prior.value !== val) {
        if (prior.value === null) continue;
        prior.value = null;
        delete row.values[k];
        report.warn('revision_conflict', k);
        continue;
      }
      seen.set(id, { stamp, value: val });
      row.values[k] = { value: val, ids: [f.ref], revision: f.revision };
    }
  }
  const flows = [...byInterval.values()].filter((f) => f.start);
  const balances = [...byInterval.values()].filter((f) => !f.start);
  const balance = (v: Interval, date: string) =>
    balances.find((b) => b.end === date && b.basis === v.basis && b.currency === v.currency)?.values ??
    {};
  const segments = [...flows];
  for (const f of flows)
    for (const earlier of flows) {
      if (earlier.start !== f.start || earlier.end >= f.end || !compatible(f, earlier)) continue;
      if (period === 'half' && (!matches(length(f), 'annual') || !matches(length(earlier), 'half')))
        continue;
      const values = combine(f.values, earlier.values, -1);
      if (Object.keys(values).length)
        segments.push({
          ...f,
          start: new Date(Date.parse(earlier.end) + 86400000).toISOString().slice(0, 10),
          values,
        });
    }
  const merged = new Map<string, Interval>();
  function add(v: Interval) {
    const key = v.end + '/' + v.currency + '/' + v.basis;
    const prior = merged.get(key);
    if (!prior) merged.set(key, { ...v, values: { ...v.values } });
    else if (prior.start === v.start && compatible(prior, v)) fill(prior.values, v.values);
  }
  for (const v of period === 'annual' ? flows : segments) if (matches(length(v), period)) add(v);
  if (period === 'ttm') {
    // Four adjacent quarters, two halves, or prior FY remainder plus current YTD.
    const endings = new Map<string, Interval[]>();
    for (const v of segments) {
      const rows = endings.get(v.end) ?? [];
      rows.push(v);
      endings.set(v.end, rows);
    }
    function prepend(v: Interval, depth: number) {
      if (depth >= 4) return;
      for (const prev of endings.get(previous(v.start)) ?? []) {
        if (!compatible(prev, v)) continue;
        const next = { ...v, start: prev.start, values: combine(prev.values, v.values, 1) };
        if (!Object.keys(next.values).length) continue;
        if (matches(length(next), 'ttm')) add(next);
        else if (length(next) < 350) prepend(next, depth + 1);
      }
    }
    for (const seg of segments) if (length(seg) < 350) prepend(seg, 1);
  }
  return [...merged.values()]
    .sort((a, b) => b.end.localeCompare(a.end))
    .map((v) => ({ ...v, opening: balance(v, previous(v.start)), closing: balance(v, v.end) }));
}
type PeriodData = ReturnType<typeof financialPeriods>[number];
function metric(
  p: PeriodData,
  period: MetricPeriod,
  fields: MetricField[],
  report: Report
): FinancialMetrics {
  const row: FinancialMetrics = {
    period,
    periodStart: p.start,
    periodEnd: p.end,
    currency: p.currency,
    publishedDate: null,
    formulaVersion: 'v1',
    fieldEvidence: {},
    evidenceIds: [],
    reasons: {},
  };
  for (const field of fields) {
    const ids: string[] = [];
    function read(values: Values, k: FactName) {
      const fact = values[k];
      if (!fact) {
        row.reasons[field] ??= 'missing_' + k;
        return NaN;
      }
      ids.push(...fact.ids);
      return fact.value;
    }
    const flow = (k: FactName) => read(p.values, k);
    const invested = (v: Values) =>
      read(v, 'equity') + read(v, 'interestBearingDebt') - read(v, 'cashAndEquivalents');
    let value = NaN;
    if (field === 'fcf') {
      const capex = flow('capexCashOut');
      if (capex >= 0) value = flow('operatingCashFlow') - capex;
    } else if (field === 'cashConversion') {
      const profit = flow('netIncome');
      if (profit > 0) value = flow('operatingCashFlow') / profit;
    } else if (field === 'debtToAssetsPct') {
      const assets = read(p.closing, 'assets');
      if (assets > 0) value = (100 * read(p.closing, 'liabilities')) / assets;
    } else if (field === 'roicPct') {
      if (p.sector || !['annual', 'ttm'].includes(period)) row.reasons[field] = 'not_applicable';
      else {
        const pretax = flow('profitBeforeTax'),
          rate = flow('taxExpense') / pretax;
        const ebit = p.values.ebit ? flow('ebit') : pretax + flow('interestExpense');
        const avg = (invested(p.opening) + invested(p.closing)) / 2;
        if (pretax > 0 && rate >= 0 && rate <= 1 && avg > 0) value = (100 * ebit * (1 - rate)) / avg;
      }
    } else value = flow(field);
    row[field] = Number.isFinite(value) ? value : null;
    if (row[field] === null) row.reasons[field] ??= 'invalid_denominator';
    row.fieldEvidence[field] = unique(ids);
    row.evidenceIds.push(...ids);
  }
  row.evidenceIds = unique(row.evidenceIds);
  row.publishedDate =
    row.evidenceIds
      .map((id) => report.evidence.get(id)?.publishedDate ?? '')
      .sort()
      .at(-1) || null;
  return row;
}
export function normalizeFacts(
  facts: FinancialFacts[],
  provider: string,
  tz: string,
  report: Report,
  until: number,
  strict: boolean
) {
  return facts.flatMap((f) => {
    valid(
      isoDate(f.periodEnd) &&
        (!f.periodStart || (isoDate(f.periodStart) && f.periodStart <= f.periodEnd)) &&
        /^[A-Z]{3}$/.test(f.currency) &&
        f.values,
      'Invalid financial fact'
    );
    const known = published(f, tz);
    if (known > until || Date.parse(f.periodEnd) > until + 86400000) return [];
    if (!Number.isFinite(known) && strict) {
      report.warn('unknown_time', f.periodEnd);
      return [];
    }
    return [
      {
        ...f,
        disclosedAt: Number.isFinite(known) ? known : -Infinity,
        ref: report.cite(provider, f, tz),
      },
    ];
  });
}
export class FinanceService {
  constructor(private ctx: ResearchContext) {}
  async metrics(symbol: MarketInput, options: MetricsOptions = {}, route?: RouteOptions) {
    const security = this.ctx.stock(symbol),
      tz = this.ctx.zone(security),
      until = cutoff(options.asOf, tz);
    const fields = list(options.fields, metricFields, [
      'revenue',
      'netIncomeToParent',
      'fcf',
      'debtToAssetsPct',
    ]);
    const period = choice(options.period, ['annual', 'quarter', 'half', 'ttm'] as const, 'ttm'),
      limit = count(options.limit, 8, 40);
    check(
      route?.requiredFields?.every((f) => fields.includes(f as MetricField)) ?? true,
      'Select all required metrics'
    );
    let report = new Report('security', options),
      items: FinancialMetrics[] = [];
    await this.ctx.read<FinancialFacts>(
      'financial.facts',
      { security, market: security.market, limit, asOf: options.asOf, fields },
      route,
      (rows, provider) => {
        report = new Report('security', options);
        const facts = normalizeFacts(rows, provider, tz, report, until, !!options.asOf);
        const periods = financialPeriods(facts, period, report);
        items = periods.slice(0, limit).map((p) => metric(p, period, fields, report));
        requireRows(items, route);
        if (items.length < limit && facts.length) report.warn('report_gap', period);
        for (const row of items)
          for (const f of fields) if (row[f] == null) report.warn('missing_field', f);
      }
    );
    return report.finish(items);
  }
}
