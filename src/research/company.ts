import { getSdkErrorCode } from '../core';
import { isoDate } from '../dateRange';
import type { MarketInput } from '../markets';
import type { RouteOptions } from '../router';
import {
  eventKinds,
  type CompanyOptions,
  type CompanyProfile,
  type CompanyData,
  type Publication,
  type CompanySection,
  type EventsOptions,
  type CompanyEvent,
  type EventRecord,
} from './types';
import {
  choice,
  count,
  check,
  cutoff,
  link,
  list,
  published,
  range,
  Report,
  ResearchContext,
  requireRows,
  stop,
  symbolKey,
  unique,
  valid,
} from './common';
const groups: Record<CompanySection, (keyof CompanyData)[]> = {
  identity: [
    'issuerId',
    'legalName',
    'shortName',
    'listingDate',
    'listingStatus',
    'aliases',
    'website',
    'tradingCurrency',
    'actualLanguage',
  ],
  business: [
    'description',
    'mainBusiness',
    'reportingCurrency',
    'fiscalYearEnd',
    'updatedOn',
    'actualLanguage',
  ],
  industry: ['industry'],
  management: ['management'],
};
export class CompanyService {
  constructor(private ctx: ResearchContext) {}
  async profile(input: MarketInput, options: CompanyOptions = {}, route?: RouteOptions) {
    check(!('asOf' in options), 'Company profiles only support current data');
    const security = this.ctx.stock(input),
      limit = count(options.managementLimit, 10, 50);
    const sections = list(options.sections, Object.keys(groups) as CompanySection[], [
      'identity',
      'business',
      'industry',
    ]);
    const report = new Report('security');
    const item: CompanyProfile = { security, evidenceIds: [], fieldEvidence: {}, conflicts: [] };
    let error: unknown,
      success = 0;
    for (const section of sections) {
      try {
        const { rows, provider } = await this.ctx.read<CompanyData & Publication>(
          'company.profile',
          { market: security.market, security, section, language: options.language },
          route,
          (rows) => {
            if (rows.length)
              valid(
                rows.some((r) => groups[section].some((k) => k !== 'actualLanguage' && r[k] != null)),
                'Profile group is missing: ' + section
              );
          }
        );
        success++;
        for (const row of rows.sort((a, b) => (b.updatedOn ?? '').localeCompare(a.updatedOn ?? ''))) {
          const id = report.cite(provider, row, this.ctx.zone(security));
          for (const key of groups[section]) {
            const value =
              key === 'website'
                ? link(row.website)
                : key === 'management'
                  ? row.management?.slice(0, limit)
                  : row[key];
            if (value == null || (key === 'listingDate' && !isoDate(value))) continue;
            const refs = (item.fieldEvidence[key] ??= []);
            refs.push(id);
            if (item[key] == null) Object.assign(item, { [key]: value });
            else if (JSON.stringify(value) !== JSON.stringify(item[key])) {
              item.conflicts.push(key);
              report.warn('revision_conflict', key, 'warning');
            }
          }
        }
        report.partition(section, rows.length ? 'ok' : 'empty');
      } catch (e) {
        stop(e, route);
        error ??= e;
        report.partition(section, getSdkErrorCode(e) === 'INVALID_ARGUMENT' ? 'unsupported' : 'failed');
      }
    }
    if (!success) throw error;
    item.evidenceIds = unique(Object.values(item.fieldEvidence).flat());
    const result = item.evidenceIds.length ? [item] : [];
    requireRows(result, route);
    const { coverage, evidence } = report.finish(result);
    return { item: result[0] ?? null, coverage, evidence };
  }
  async events(q: EventsOptions, route?: RouteOptions) {
    range(q, 366);
    check(
      Array.isArray(q.symbols) && q.symbols.length > 0 && q.symbols.length <= 20,
      'Expected 1–20 symbols'
    );
    const securities = new Map(
      q.symbols.map((v) => {
        const s = this.ctx.stock(v);
        cutoff(q.asOf, this.ctx.zone(s));
        return [symbolKey(s), s];
      })
    );
    const kinds = list(q.kinds, eventKinds),
      role = choice(
        q.dateRole,
        ['occurrence', 'announcement', 'record', 'payment'] as const,
        'occurrence'
      );
    return this.ctx.page('calendar.events', q, q, route, async () => {
      const report = new Report('sample', q),
        items: CompanyEvent[] = [];
      let success = 0,
        error: unknown;
      for (const [key, security] of securities)
        for (const kind of kinds) {
          const partition = key + '/' + kind;
          if (['payment', 'record'].includes(role) && kind !== 'dividend') {
            report.partition(partition, 'empty');
            continue;
          }
          const tz = this.ctx.zone(security),
            until = cutoff(q.asOf, tz);
          try {
            const { provider, rows } = await this.ctx.read<EventRecord>(
              'calendar.events',
              {
                security,
                market: security.market,
                kind,
                dateRole: role,
                includeEstimated: q.includeEstimated,
                startDate: q.startDate,
                endDate: q.endDate,
                asOf: q.asOf,
              },
              route,
              (rows) => {
                valid(
                  rows.every((r) => r.kind === kind && r.eventId),
                  'Event kind or ID mismatch'
                );
              }
            );
            const versions = new Map<string, EventRecord>();
            for (const row of rows) {
              const r = { ...row, publishedDate: row.publishedDate ?? row.announcementDate };
              const stamp = published(r, tz);
              if (stamp > until) continue;
              if (!Number.isFinite(stamp) && q.asOf) {
                report.warn('unknown_time', partition);
                continue;
              }
              const old = versions.get(r.eventId);
              if (
                !old ||
                (r.supersedes && r.supersedes === old.revisionId) ||
                stamp > published(old, tz) ||
                (Number.isFinite(stamp) && !Number.isFinite(published(old, tz)))
              )
                versions.set(r.eventId, r);
            }
            const before = items.length;
            for (const r of versions.values()) {
              if (
                (r.status === 'estimated' && !q.includeEstimated) ||
                (r.status === 'cancelled' && !q.includeCancelled)
              )
                continue;
              const d =
                role === 'occurrence'
                  ? r.effectiveDate
                  : role === 'payment'
                    ? r.paymentDate
                    : role === 'record'
                      ? r.recordDate
                      : r.announcementDate;
              if (!d || !isoDate(d) || d < q.startDate || d > q.endDate) continue;
              items.push({
                ...r,
                security,
                date: d,
                url: link(r.url),
                evidenceIds: [report.cite(provider, r, tz)],
              });
            }
            report.partition(partition, items.length > before ? 'ok' : 'empty');
            success++;
          } catch (e) {
            stop(e, route);
            error ??= e;
            report.partition(
              partition,
              getSdkErrorCode(e) === 'INVALID_ARGUMENT' ? 'unsupported' : 'failed'
            );
          }
        }
      if (!success && error) throw error;
      requireRows(items, route);
      return report.finish(
        items.sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId))
      );
    });
  }
}
