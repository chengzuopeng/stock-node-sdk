import { addDays } from '../core';
import { isoDate } from '../dateRange';
import type { RouteOptions } from '../router';
import {
  check,
  choice,
  count,
  cutoff,
  date,
  localDate,
  published,
  range,
  Report,
  ResearchContext,
  requireRows,
  valid,
  yearsAgo,
} from './common';
import type {
  IndexListOptions,
  ConstituentOptions,
  IndexChangeOptions,
  IndexEntry,
  IndexSnapshot,
  IndexChange,
  Referenced,
} from './types';
function usable(s: IndexSnapshot, id: string, weighted = false) {
  valid(s.indexId === id && isoDate(s.snapshotDate) && s.members.length, 'Invalid index snapshot');
  valid(
    s.complete && (s.expectedCount === undefined || s.members.length === s.expectedCount),
    'Incomplete membership snapshot'
  );
  valid(new Set(s.members.map((r) => r.nativeSecurityId)).size === s.members.length, 'Duplicate member');
  const weights = s.members.map((m) => m.weightPct);
  valid(
    s.members.every(
      (m) =>
        m.nativeSecurityId &&
        (m.weightPct === null || (Number.isFinite(m.weightPct) && m.weightPct >= 0))
    ),
    'Invalid weight'
  );
  if (weighted)
    valid(
      s.members.every((m) => m.weightPct != null && m.weightDate === s.snapshotDate),
      'Exact weights unavailable'
    );
  if (s.totalWeightPct === 100 && weights.every((w) => w !== null))
    valid(Math.abs(weights.reduce((a, b) => a + b, 0) - 100) <= 0.5, 'Incomplete weight total');
}
export class IndexService {
  constructor(private ctx: ResearchContext) {}
  private market(id: string) {
    check(
      /^[A-Z][A-Z0-9_]+:[A-Z0-9_]+:[A-Za-z0-9_.-]+$/.test(id),
      'Use a qualified index ID, e.g. CN:CSI:000300'
    );
    return this.ctx.markets.get(id.split(':')[0]).id;
  }
  async list(q: IndexListOptions, route?: RouteOptions) {
    const market = this.ctx.markets.get(q.market).id;
    return this.ctx.page('indices.list', q, q, route, async () => {
      const { rows, provider } = await this.ctx.read<IndexEntry>('indices.list', { market }, route);
      const report = new Report('market'),
        term = q.query?.trim().toLowerCase();
      if (provider === 'builtin') report.warn('limited_scope', 'builtin_directory', 'warning');
      const items = rows
        .filter(
          (r) =>
            r.market === market &&
            (!q.family || r.indexId.split(':')[1] === q.family.toUpperCase()) &&
            (!term || [r.indexId, r.name, ...r.aliases].some((n) => n.toLowerCase().includes(term)))
        )
        .map((r) => ({ ...r, evidenceIds: [report.cite(provider, r)] }))
        .sort((a, b) => a.indexId.localeCompare(b.indexId));
      requireRows(items, route);
      return report.finish(items);
    });
  }
  async constituents(indexId: string, q: ConstituentOptions = {}, route?: RouteOptions) {
    const market = this.market(indexId),
      tz = this.ctx.zone(market),
      until = cutoff(q.asOf, tz);
    const weights = choice(q.weights, ['optional', 'omit', 'required'] as const, 'optional'),
      match = choice(q.match, ['exact', 'previous'] as const, 'exact');
    const on = q.on === undefined ? (q.asOf ?? localDate(tz)) : date(q.on);
    check(on <= localDate(tz), 'Future snapshot requested');
    check(
      match !== 'previous' || (q.on && q.maxLagDays !== undefined),
      'Previous matching requires on and maxLagDays'
    );
    const maxLagDays = match === 'previous' ? count(q.maxLagDays, 1, 31) : q.on ? 0 : 90;
    return this.ctx.page('indices.constituents', { indexId, ...q }, q, route, async () => {
      const report = new Report('index', { asOf: q.asOf, startDate: on, endDate: on });
      let selected: IndexSnapshot | undefined;
      const { provider } = await this.ctx.read<IndexSnapshot>(
        'indices.constituents',
        {
          market,
          indexId,
          on: q.on,
          asOf: q.asOf,
          startDate: addDays(on, -maxLagDays),
          endDate: on,
          weights,
          match,
          maxLagDays,
        },
        route,
        (rows) => {
          selected = rows
            .filter(
              (s) =>
                s.indexId === indexId &&
                s.snapshotDate <= on &&
                s.snapshotDate >= addDays(on, -maxLagDays) &&
                (!q.asOf || published(s, tz) <= until)
            )
            .sort((a, b) => b.snapshotDate.localeCompare(a.snapshotDate))[0];
          if (rows.length) valid(selected, 'No snapshot for requested date or publication cutoff');
          if (selected) usable(selected, indexId, weights === 'required');
        }
      );
      const snap = selected as IndexSnapshot | undefined;
      report.coverage.expected = snap?.expectedCount ?? null;
      if (snap && weights !== 'omit' && snap.members.some((m) => m.weightPct === null))
        report.warn('missing_field', 'weightPct', 'warning');
      const items = (snap?.members ?? []).map((m) => ({
        ...m,
        indexId,
        snapshotDate: snap!.snapshotDate,
        lagDays: (Date.parse(on) - Date.parse(snap!.snapshotDate)) / 86400000,
        weightDate: weights === 'omit' ? null : (m.weightDate ?? null),
        weightPct: weights === 'omit' ? null : m.weightPct,
        evidenceIds: [report.cite(provider, snap, tz)],
      }));
      requireRows(items, route);
      return report.finish(items);
    });
  }
  async changes(indexId: string, q: IndexChangeOptions, route?: RouteOptions) {
    const market = this.market(indexId),
      tz = this.ctx.zone(market),
      until = cutoff(q.asOf, tz);
    range(q, 1831);
    check(q.startDate >= yearsAgo(q.endDate, 5), 'Maximum range is five years');
    const mode = choice(q.mode, ['announced', 'observed'] as const, 'announced');
    const request = { market, indexId, startDate: q.startDate, endDate: q.endDate, mode, asOf: q.asOf };
    return this.ctx.page('indices.changes', { indexId, ...q }, q, route, async () => {
      const report = new Report('index', q);
      const items: (IndexChange & Referenced)[] = [];
      if (mode === 'announced') {
        const { rows, provider } = await this.ctx.read<IndexChange>('indices.changes', request, route);
        if ('sourceTruncated' in rows && rows.sourceTruncated) {
          report.warn('limited_scope', indexId);
          report.coverage.truncated = true;
        }
        for (const row of rows) {
          const d = row.effectiveDate;
          if (
            row.indexId !== indexId ||
            !d ||
            d < q.startDate ||
            d > q.endDate ||
            (q.asOf && !(published(row, tz) <= until))
          )
            continue;
          items.push({
            ...row,
            status: row.status ?? (d > localDate(tz, until) ? 'planned' : 'effective'),
            evidenceIds: [report.cite(provider, row, tz)],
          });
        }
      } else {
        const { rows, provider } = await this.ctx.read<IndexSnapshot>(
          'indices.constituents',
          request,
          route,
          (rows) => {
            for (const r of rows) usable(r, indexId);
          }
        );
        const snaps = rows
          .filter(
            (s) =>
              s.snapshotDate >= q.startDate &&
              s.snapshotDate <= q.endDate &&
              (!q.asOf || published(s, tz) <= until)
          )
          .sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
        if (snaps.length < 2) report.warn('insufficient_history', indexId);
        for (let i = 1; i < snaps.length; i++) {
          const a = snaps[i - 1],
            b = snaps[i];
          valid(a.snapshotDate !== b.snapshotDate, 'Conflicting index snapshots');
          const x = new Set(a.members.map((m) => m.nativeSecurityId)),
            y = new Set(b.members.map((m) => m.nativeSecurityId));
          const added = [...y].filter((v) => !x.has(v)),
            removed = [...x].filter((v) => !y.has(v));
          if (added.length || removed.length)
            items.push({
              indexId,
              effectiveDate: null,
              from: a.snapshotDate,
              to: b.snapshotDate,
              added,
              removed,
              evidenceIds: [report.cite(provider, a, tz), report.cite(provider, b, tz)],
            });
        }
      }
      requireRows(items, route);
      return report.finish(
        items.sort((a, b) => (a.effectiveDate ?? a.to!).localeCompare(b.effectiveDate ?? b.to!))
      );
    });
  }
}
