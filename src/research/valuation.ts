import { addDays, UpstreamError } from '../core';
import type { MarketInput, MarketSymbol } from '../markets';
import type { RouteOptions } from '../router';
import type { TradingSession } from '../dataTypes';
import { isoDate } from '../dateRange';
import {
  check,
  choice,
  count,
  cutoff,
  date,
  list,
  localDate,
  published,
  range,
  Report,
  ResearchContext,
  requireRows,
  stop,
  unique,
  valid,
  yearsAgo,
} from './common';
import { financialPeriods, normalizeFacts } from './finance';
import {
  valuationFields,
  type ValuationOptions,
  type PercentileOptions,
  type ValuationField,
  type ValuationRow,
  type ValuationPoint,
  type ValuationPercentile,
  type FinancialFacts,
  type HistoricalShares,
} from './types';

function monthly<T>(rows: T[], day: (r: T) => string) {
  return [...new Map(rows.map((r) => [day(r).slice(0, 7), r])).values()];
}
type Calendar = { dates: string[] | null; closes: Map<string, number>; latest: string | null };
async function sessions(
  ctx: ResearchContext,
  s: MarketSymbol,
  q: ValuationOptions,
  route?: RouteOptions
): Promise<Calendar> {
  const market = ctx.markets.get(s.market),
    unknown: string[] = [],
    closes = new Map<string, number>();
  const collect = (d: string, session: ReturnType<typeof market.calendar>) => {
    if (!session) {
      unknown.push(d);
      return;
    }
    const close = session.periods.at(-1)?.closeTimestamp;
    if (close && close <= Date.now()) closes.set(d, close);
  };
  for (let d = q.startDate; d <= q.endDate; d = addDays(d, 1)) collect(d, market.calendar(d));
  if (unknown.length && ['CN', 'HK', 'US'].includes(s.market)) {
    try {
      const rows = await ctx.router.execute<unknown, TradingSession[]>(
        'calendar.sessions',
        { market: s.market === 'CN' ? 'A' : s.market, dates: unknown },
        { source: route?.source, signal: route?.signal }
      );
      if (rows.length === unknown.length && rows.every((v, i) => v.date === unknown[i])) {
        for (const v of rows) collect(v.date, v);
        unknown.length = 0;
      }
    } catch (e) {
      stop(e, route);
    }
  }
  const dates = [...closes.keys()].sort(),
    latest = dates.at(-1) ?? null;
  return {
    dates: unknown.length ? null : q.frequency === 'monthly' ? monthly(dates, (v) => v) : dates,
    closes,
    latest: latest && (!unknown.length || latest > unknown.at(-1)!) ? latest : null,
  };
}
function positive(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}
export function midrank(values: number[], value: number) {
  let less = 0,
    equal = 0;
  for (const v of values) {
    if (v < value) less++;
    else if (v === value) equal++;
  }
  return (100 * (less + equal / 2)) / values.length;
}
export class ValuationService {
  constructor(private ctx: ResearchContext) {}
  private async derived(
    s: MarketSymbol,
    q: ValuationOptions,
    cal: Calendar,
    fields: ValuationField[],
    report: Report,
    route?: RouteOptions
  ) {
    const common = {
      security: s,
      market: s.market,
      startDate: q.startDate,
      endDate: q.endDate,
      asOf: q.asOf,
    };
    const inner = { source: route?.source, signal: route?.signal };
    const { rows: shares, provider } = await this.ctx.read<HistoricalShares>(
      'valuation.shares',
      common,
      inner
    );
    const tz = this.ctx.zone(s);
    const lots = shares.filter(
      (x) =>
        x.scope === 'single_class' &&
        positive(x.shares) &&
        isoDate(x.from) &&
        isoDate(x.to) &&
        x.from <= x.to
    );
    valid(lots.length, 'Historical single-class shares unavailable');
    const needFacts = fields.some((f) => f !== 'marketCap');
    const data = needFacts
      ? await this.ctx.read<FinancialFacts>(
          'financial.facts',
          { ...common, startDate: yearsAgo(q.startDate, 2), asOf: q.asOf ?? q.endDate },
          inner
        )
      : null;
    const facts = data
      ? normalizeFacts(data.rows, data.provider, tz, report, cutoff(q.asOf, tz), true).sort(
          (a, b) => published(a, tz) - published(b, tz)
        )
      : [];
    let priceProvider = 'kline';
    const prices = await this.ctx.prices.historyWithTrace(
      {
        symbol: s.code,
        market: s.market,
        exchange: s.exchange,
        adjust: '',
        period: 'daily',
        startDate: q.startDate,
        endDate: q.endDate,
      },
      inner,
      (trace) => {
        priceProvider = trace.selectedProvider ?? 'kline';
      }
    );
    valid(
      prices.every(
        (bar) =>
          isoDate(bar.date) &&
          bar.date >= q.startDate &&
          bar.date <= q.endDate &&
          (!('adjust' in bar) || bar.adjust === '')
      ),
      'Expected unadjusted prices in the requested range'
    );
    prices.sort((a, b) => a.date.localeCompare(b.date));
    valid(new Set(prices.map((p) => p.date)).size === prices.length, 'Duplicate price dates');
    let cursor = 0,
      financial: ReturnType<typeof financialPeriods> = [],
      balance: (typeof facts)[number] | undefined;
    return prices.flatMap((bar): ValuationPoint[] => {
      const close = cal.closes.get(bar.date);
      if (!close || !positive(bar.close)) return [];
      const available = lots.filter(
        (l) => l.from <= bar.date && bar.date <= l.to && published(l, tz) <= close
      );
      if (available.length !== 1) {
        report.warn('missing_field', 'verified_shares');
        return [];
      }
      const lot = available[0],
        currency = bar.currency ?? this.ctx.markets.get(s.market).defaultCurrency;
      const evidenceIds = [
        report.cite(provider, lot, tz),
        report.cite(priceProvider, { nativeId: s.code + ':unadjusted' }, tz),
      ];
      const before = cursor;
      while (cursor < facts.length && published(facts[cursor], tz) <= close) cursor++;
      if (cursor !== before) {
        const visible = facts.slice(0, cursor);
        financial = financialPeriods(visible, 'ttm', report);
        balance = visible
          .filter((f) => !f.periodStart && f.periodEnd <= bar.date && f.values.equityToParent != null)
          .sort(
            (a, b) => b.periodEnd.localeCompare(a.periodEnd) || published(b, tz) - published(a, tz)
          )[0];
      }
      const p = financial.find((f) => f.end <= bar.date),
        cap = bar.close * lot.shares;
      valid(Number.isFinite(cap), 'Invalid derived market value');
      const row: ValuationPoint = {
        tradeDate: bar.date,
        currency,
        priceBasis: 'unadjusted',
        method: 'derived',
        financialPeriodEnd: p?.end ?? balance?.periodEnd ?? null,
        knownAt: new Date(close).toISOString(),
        evidenceIds,
        reasons: {},
      };
      for (const k of fields) {
        if (k === 'marketCap') {
          row[k] = cap;
          continue;
        }
        const denominator =
          k === 'peTTM'
            ? p?.values.netIncomeToParent
            : k === 'psTTM'
              ? p?.values.revenue
              : balance
                ? { value: balance.values.equityToParent!, ids: [balance.ref] }
                : undefined;
        const reportCurrency = k === 'pb' ? balance?.currency : p?.currency;
        const fx =
          reportCurrency === currency
            ? 1
            : lot.fx?.base === reportCurrency &&
                lot.fx?.quote === currency &&
                lot.fx?.date === bar.date &&
                published(lot.fx, tz) <= close
              ? lot.fx.rate
              : null;
        if (denominator) evidenceIds.push(...denominator.ids);
        if (!positive(denominator?.value) || !positive(fx)) {
          row[k] = null;
          row.reasons[k] = !denominator
            ? 'missing_facts'
            : !positive(fx)
              ? 'fx_unavailable'
              : 'non_positive_denominator';
        } else {
          row[k] = cap / (denominator.value * fx);
          if (lot.fx && reportCurrency !== currency) evidenceIds.push(report.cite(provider, lot.fx, tz));
        }
      }
      row.evidenceIds = unique(evidenceIds);
      return [row];
    });
  }
  private async series(symbol: MarketInput, q: ValuationOptions, route?: RouteOptions) {
    const s = this.ctx.stock(symbol),
      tz = this.ctx.zone(s),
      until = cutoff(q.asOf, tz);
    range(q, 3661);
    check(
      q.startDate >= yearsAgo(q.endDate, 10) && q.endDate <= (q.asOf ?? localDate(tz)),
      'Invalid valuation window'
    );
    const fields = list(q.fields, valuationFields),
      basis = choice(q.basis, ['provider', 'auto', 'derived'] as const, 'auto');
    check(
      route?.requiredFields?.every((k) => fields.includes(k as ValuationField)) ?? true,
      'Select all required fields'
    );
    const frequency = choice(q.frequency, ['daily', 'monthly'] as const, 'daily');
    const cal = await sessions(this.ctx, s, q, route);
    let points: ValuationPoint[] = [],
      best = -1,
      error: unknown;
    const report = new Report('security', q);
    function consider(rows: ValuationPoint[]) {
      const sorted = rows.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
      const series = frequency === 'monthly' ? monthly(sorted, (r) => r.tradeDate) : sorted;
      valid(new Set(series.map((r) => r.currency)).size <= 1, 'Currency changed within the window');
      requireRows(series, route);
      // Score complete fields first, then the number of dates. One window is at most ten years.
      const score =
        series.reduce((n, row) => n + fields.filter((k) => positive(row[k])).length, 0) * 3662 +
        series.length;
      if (score > best) {
        best = score;
        points = series;
      }
      const dates = new Set(series.map((v) => v.tradeDate));
      return !cal.dates || cal.dates.every((d) => dates.has(d));
    }
    let complete = false;
    if (basis !== 'derived') {
      try {
        await this.ctx.read<ValuationRow>(
          'valuation.history',
          {
            market: s.market,
            security: s,
            startDate: q.startDate,
            endDate: q.endDate,
            asOf: q.asOf,
            fields,
          },
          route,
          (rows, provider) => {
            const uniqueDates = new Map<string, ValuationPoint>();
            for (const item of rows) {
              const d = item.tradeDate;
              valid(
                isoDate(d) && d >= q.startDate && d <= q.endDate && /^[A-Z]{3}$/.test(item.currency),
                'Invalid valuation record'
              );
              if (q.asOf && !(published(item, tz) <= until)) continue;
              if (cal.dates && !cal.closes.has(d)) continue;
              const row: ValuationPoint = {
                tradeDate: d,
                currency: item.currency,
                method: 'provider',
                financialPeriodEnd: item.financialPeriodEnd ?? null,
                knownAt: item.knownAt ?? item.publishedAt ?? null,
                priceBasis: item.priceBasis ?? 'provider',
                reasons: {},
                evidenceIds: [report.cite(provider, item, tz)],
              };
              for (const k of fields) {
                row[k] = positive(item[k]) ? item[k] : null;
                if (row[k] == null) row.reasons[k] = item[k] == null ? 'missing_field' : 'non_positive';
              }
              const previous = uniqueDates.get(d);
              valid(
                !previous || fields.every((f) => previous[f] === row[f]),
                'Conflicting historical valuation rows'
              );
              uniqueDates.set(d, row);
            }
            valid(!rows.length || uniqueDates.size, 'No verifiable valuation versions');
            valid(
              new Set([...uniqueDates.values()].map((p) => p.currency)).size <= 1,
              'Mixed valuation currencies'
            );
            complete = consider([...uniqueDates.values()]);
            if (
              uniqueDates.size &&
              (!complete ||
                fields.some((k) =>
                  [...uniqueDates.values()].every((r) => r.reasons[k] === 'missing_field')
                ))
            )
              throw new UpstreamError('Incomplete valuation date range or field');
          }
        );
      } catch (e) {
        stop(e, route);
        error = e;
      }
    }
    if (
      basis === 'derived' ||
      (basis === 'auto' &&
        (!complete ||
          !points.length ||
          points.some((p) => fields.some((k) => p.reasons[k] === 'missing_field'))))
    ) {
      try {
        const rows = await this.derived(s, q, cal, fields, report, route);
        if (rows.length || best < 0) consider(rows);
      } catch (e) {
        stop(e, route);
        error ??= e;
      }
    }
    if (best < 0) throw error ?? new UpstreamError('Valuation unavailable');
    const days = new Set(points.map((p) => p.tradeDate));
    report.coverage.expected = cal.dates?.length ?? null;
    if (!cal.dates) report.warn('calendar_unknown', s.market);
    else for (const d of cal.dates) if (!days.has(d)) report.warn('missing_session', d);
    for (const r of points) for (const k of fields) if (r[k] == null) report.warn('missing_field', k);
    return { report, points, cal, fields };
  }
  async history(symbol: MarketInput, q: ValuationOptions, route?: RouteOptions) {
    return this.ctx.page('valuation.history', { symbol, ...q }, q, route, async () => {
      const { report, points } = await this.series(symbol, q, route);
      return report.finish(points);
    });
  }
  async percentiles(symbol: MarketInput, q: PercentileOptions = {}, route?: RouteOptions) {
    const s = this.ctx.stock(symbol);
    check(
      !(q.years !== undefined && q.startDate !== undefined) && [1, 3, 5, 10].includes(q.years ?? 5),
      'Specify a startDate or years (1, 3, 5, 10)'
    );
    const endDate = date(q.endDate ?? q.asOf ?? localDate(this.ctx.zone(s)));
    const startDate = q.startDate ?? addDays(yearsAgo(endDate, q.years ?? 5), 1);
    const min = count(q.minSamples, q.frequency === 'monthly' ? 12 : 252, 3661);
    const { report, points, cal, fields } = await this.series(
      s,
      { ...q, startDate, endDate, fields: q.fields ?? ['peTTM', 'pb'] },
      route
    );
    report.coverage.expected = fields.length;
    const latest = points.find((r) => r.tradeDate === cal.latest);
    const items = fields.map((field): ValuationPercentile => {
      const validRows = points.filter((r) => positive(r[field])),
        values = validRows.map((r) => r[field]!);
      const ratio = cal.dates?.length ? values.length / cal.dates.length : null;
      const excludedByReason: Record<string, number> = {};
      for (const p of points)
        if (!positive(p[field])) {
          const why = p.reasons[field] ?? 'missing_field';
          excludedByReason[why] = (excludedByReason[why] ?? 0) + 1;
        }
      if (cal.dates && cal.dates.length > points.length)
        excludedByReason.missing_session = cal.dates.length - points.length;
      const value = latest?.[field] ?? null;
      const short = ratio === null || ratio < 0.8 || points[0]?.tradeDate !== cal.dates?.[0];
      const reason = !positive(value)
        ? 'latest_missing'
        : values.length < min
          ? 'insufficient_history'
          : short && !q.allowPartialWindow
            ? 'incomplete_window'
            : null;
      if (reason || short) report.warn('insufficient_history', field);
      return {
        field,
        value,
        valueDate: latest?.tradeDate ?? null,
        validCount: values.length,
        percentilePct: reason ? null : midrank(values, value!),
        coverageRatio: ratio,
        reason,
        windowStart: startDate,
        windowEnd: endDate,
        actualStart: validRows[0]?.tradeDate ?? null,
        actualEnd: validRows.at(-1)?.tradeDate ?? null,
        excludedByReason,
        method: points[0]?.method ?? 'unknown',
        formulaVersion: 'midrank-v1',
        evidenceIds: unique(points.flatMap((p) => p.evidenceIds)),
      };
    });
    return report.finish(items);
  }
}
