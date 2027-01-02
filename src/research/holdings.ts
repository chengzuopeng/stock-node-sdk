import type { MarketInput, MarketSymbol } from '../markets';
import type { RouteOptions } from '../router';
import { isoDate } from '../dateRange';
import {
  check,
  cutoff,
  date,
  localDate,
  published,
  range,
  Report,
  ResearchContext,
  requireRows,
  stop,
  symbolKey,
  valid,
  yearsAgo,
} from './common';
import type {
  HoldingFiling,
  HoldingPosition,
  BySecurityOptions,
  PositionsOptions,
  FilingsOptions,
  Referenced,
} from './types';

export type HoldingResolver = (
  nativeId: string,
  periodEnd: string,
  securityClass: string
) => MarketSymbol | null;
function holder(id: string) {
  check(
    /^(CN:FUND:\d{6}|US:CIK:\d{10}|HK:CCASS:[A-Z0-9]{3,12})$/.test(id),
    'Expected a qualified fund, manager or participant ID'
  );
  return id.split(':')[0];
}
function effective(files: (HoldingFiling & Referenced)[]) {
  // When both a quarterly summary and a subsequent annual/interim report
  // exist, select the latter only after its publication passed the cutoff.
  if (files.some((f) => f.holderType === 'fund' && ['annual', 'interim'].includes(f.form)))
    files = files.filter((f) => f.form !== 'quarterly');
  const ordered = files
    .filter((f) => f.scope !== 'notice')
    .sort((a, b) => (a.version ?? 0) - (b.version ?? 0));
  const selected: (HoldingFiling & Referenced)[] = [];
  for (const f of ordered) {
    if (f.amendment === 'unknown' || (f.form.endsWith('/A') && !f.amendment)) return null;
    if (f.amendment) {
      if (!f.version || !selected.length || f.version !== (selected.at(-1)!.version ?? 0) + 1)
        return null;
      if (f.amendment === 'restatement') selected.length = 0;
    } else if (selected.length) return null;
    selected.push(f);
  }
  return selected;
}
export class HoldingsService {
  constructor(
    private ctx: ResearchContext,
    private resolve?: HoldingResolver
  ) {}
  private async reports(
    holderId: string,
    q: FilingsOptions,
    report: Report,
    route?: RouteOptions,
    periodEnd?: string
  ) {
    const market = holder(holderId),
      tz = this.ctx.zone(market),
      until = cutoff(q.asOf, tz);
    const { rows, provider } = await this.ctx.read<HoldingFiling>(
      'holdings.filings',
      { holderId, market, periodEnd, startDate: q.startDate, endDate: q.endDate, asOf: q.asOf },
      route,
      (rows) =>
        valid(
          rows.every((f) => f.holderId === holderId && f.filingId && isoDate(f.periodEnd)),
          'Invalid holder or filing period'
        )
    );
    const out = new Map<string, HoldingFiling & Referenced>();
    for (const f of rows) {
      const stamp = published(f, tz),
        d = f.publishedDate ?? (Number.isFinite(stamp) ? localDate(tz, stamp) : null);
      if (!d) {
        report.warn('unknown_time', f.filingId);
        continue;
      }
      if (
        d < q.startDate ||
        d > q.endDate ||
        stamp > until ||
        (q.form && q.form !== f.form) ||
        (periodEnd && periodEnd !== f.periodEnd)
      )
        continue;
      out.set(f.filingId, { ...f, evidenceIds: [report.cite(provider, f, tz)] });
    }
    return [...out.values()].sort(
      (a, b) => published(b, tz) - published(a, tz) || b.filingId.localeCompare(a.filingId)
    );
  }
  async filings(holderId: string, q: FilingsOptions, route?: RouteOptions) {
    range(q, 1097);
    check(q.startDate >= yearsAgo(q.endDate, 3), 'Maximum filing window is three years');
    return this.ctx.page('holdings.filings', { holderId, ...q }, q, route, async () => {
      const report = new Report('filing', q),
        items = await this.reports(holderId, q, report, route);
      requireRows(items, route);
      return report.finish(items);
    });
  }
  private async readFile(
    filingId: string,
    report: Report,
    route?: RouteOptions,
    periodEnd?: string
  ) {
    check(/^[A-Z]{2,}:[A-Za-z0-9_.:-]{2,180}$/.test(filingId), 'Invalid filingId');
    const market = this.ctx.markets.get(filingId.split(':')[0]).id;
    const { provider, rows } = await this.ctx.read<HoldingPosition>(
      'holdings.positions',
      { market, filingId },
      route,
      (rows) =>
        valid(
          rows.every(
            (r) =>
              r.filingId === filingId && (!periodEnd || !r.periodEnd || r.periodEnd === periodEnd)
          ),
          'Filing or period mismatch'
        )
    );
    return rows.map((r) => {
      const end = r.periodEnd ?? periodEnd;
      const mapped =
        r.security ??
        (market === 'US' && end ? this.resolve?.(r.nativeSecurityId, end, r.securityClass) : null);
      const security = mapped ? this.ctx.stock(mapped) : null;
      if (r.valueUnit === 'unknown' || r.marketValue === null || r.quantity === null)
        report.warn('missing_field', r.nativeSecurityId);
      if (r.confidential) report.warn('missing_field', 'confidential');
      return {
        ...r,
        security,
        mappingStatus: security ? ('verified' as const) : ('unmapped' as const),
        evidenceIds: [report.cite(provider, r, this.ctx.zone(market))],
      };
    });
  }
  async positions(filingId: string, q: PositionsOptions = {}, route?: RouteOptions) {
    return this.ctx.page(
      'holdings.positions',
      { filingId, ...q },
      q,
      route,
      async () => {
        const report = new Report('filing'),
          rows = await this.readFile(filingId, report, route);
        if (rows.some((r) => r.scope === 'top10' || r.scope === 'unknown'))
          report.warn('limited_scope', filingId);
        if (rows.some((r) => r.mappingStatus === 'unmapped'))
          report.warn('mapping_unavailable', filingId, 'warning');
        const items = rows.filter((r) => !q.securityClass || r.securityClass === q.securityClass);
        requireRows(items, route);
        return report.finish(items);
      },
      true
    );
  }
  async bySecurity(symbol: MarketInput, q: BySecurityOptions, route?: RouteOptions) {
    const s = this.ctx.stock(symbol),
      tz = this.ctx.zone(s);
    check(
      Array.isArray(q.holderIds) &&
        q.holderIds.length &&
        q.holderIds.length <= 20 &&
        q.holderIds.every((id) => holder(id) === s.market),
      'Specify 1–20 comparable holder IDs'
    );
    const endDate = q.asOf ?? localDate(tz);
    cutoff(q.asOf, tz);
    check(date(q.periodEnd) <= endDate, 'Report period must precede cutoff');
    return this.ctx.page('holdings.bySecurity', { symbol, ...q }, q, route, async () => {
      const report = new Report('sample', { startDate: q.periodEnd, endDate, asOf: q.asOf }),
        items: (HoldingPosition & Referenced & { holderId: string; scope: string })[] = [];
      let success = 0,
        error: unknown;
      for (const holderId of new Set(q.holderIds)) {
        try {
          const files = await this.reports(
            holderId,
            { startDate: q.periodEnd, endDate, asOf: q.asOf },
            report,
            route,
            q.periodEnd
          );
          const selected = effective(files);
          if (!selected || !selected.length) {
            if (!selected) report.warn('amendment_unresolved', holderId);
            report.partition(holderId, 'undisclosed');
            success++;
            continue;
          }
          const matches: typeof items = [];
          let unmapped = false;
          for (const f of selected) {
            const positions = await this.readFile(f.filingId, report, route, q.periodEnd);
            for (const p of positions) {
              if (!p.security) {
                unmapped = true;
                continue;
              }
              if (symbolKey(p.security) === symbolKey(s))
                matches.push({
                  ...p,
                  holderId,
                  scope: f.scope,
                  evidenceIds: [...f.evidenceIds, ...p.evidenceIds],
                });
            }
          }
          if (unmapped) report.warn('mapping_unavailable', holderId);
          items.push(...matches);
          report.partition(
            holderId,
            unmapped
              ? 'unmapped'
              : matches.length
                ? 'ok'
                : selected.some((r) => r.scope !== 'full')
                  ? 'undisclosed'
                  : 'empty'
          );
          success++;
        } catch (e) {
          stop(e, route);
          error ??= e;
          report.partition(holderId, 'failed');
        }
      }
      if (!success) throw error;
      requireRows(items, route);
      return report.finish(items);
    });
  }
}
