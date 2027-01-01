import { toNumberSafe } from '../core';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { DividendAction } from '../dataTypes';
import type { EventRecord, ResearchInput } from '../research/types';
import { hash, localDate } from '../research/common';
import type { ActionInput } from './corporateActions';
import { adapter, day, emRows, secGet } from './research';
import { resolveSecCompany } from './secCompany';
import { valid } from '../research/common';
import type { MarketSymbol } from '../markets';
export const cnCode = (s: MarketSymbol) =>
  s.code + '.' + (s.exchange === 'SSE' ? 'SH' : s.exchange === 'SZSE' ? 'SZ' : 'BJ');
const wire = (s: MarketSymbol) => (s.market === 'CN' ? cnCode(s) : s.code);
/** Query the full corporate action before choosing the business date to filter. */
export function dividendEvents(
  source: SourceAdapter<ActionInput, DividendAction[]>
): SourceAdapter<ResearchInput, EventRecord[]> {
  return {
    id: source.id + ':events',
    capability: 'calendar.events',
    provider: source.provider,
    priority: source.priority,
    providedFields: source.providedFields,
    supports: (q) =>
      !!q.security &&
      q.kind === 'dividend' &&
      !(source.provider === 'sina' && q.dateRole === 'payment') &&
      source.supports({ symbol: wire(q.security), options: { type: 'dividend' } }),
    async fetch(q, ctx) {
      const rows = await source.fetch(
        { symbol: wire(q.security!), options: { type: 'dividend' } },
        ctx
      );
      return rows.map((r) => {
        const id = hash([r.symbol, r.announcementDate, r.recordDate, r.effectiveDate]);
        return {
          kind: 'dividend',
          eventId: id,
          nativeId: id,
          announcementDate: r.announcementDate,
          publishedDate: r.announcementDate,
          effectiveDate: r.effectiveDate,
          recordDate: r.recordDate,
          paymentDate: r.paymentDate,
          cashPerShare: r.cashPerShare,
          currency: r.currency,
          status: /取消|否决|终止/.test(r.status ?? '')
            ? 'cancelled'
            : !r.effectiveDate
              ? 'estimated'
              : r.effectiveDate <=
                  localDate(q.market === 'US' ? 'America/New_York' : 'Asia/Shanghai')
                ? 'occurred'
                : 'confirmed',
        };
      });
    },
  };
}
export function eventAdapters(client: NodeHttpClient) {
  const events = [
    adapter<EventRecord>(
      'sec',
      'calendar.events',
      ['earnings'],
      (q) => q.market === 'US' && q.kind === 'earnings',
      async (q) => {
        const { cik10 } = await resolveSecCompany(client, q.security!.code),
          path = 'submissions/CIK' + cik10 + '.json';
        const s = await secGet<{ filings: { recent: Record<string, string[]> } }>(client, path);
        const rows = s.filings.recent;
        return rows.form.flatMap((form, i) => {
          const d = day(rows.filingDate[i]),
            period = day(rows.reportDate[i]),
            id = rows.accessionNumber[i];
          if (!d || !period || !/^(10-K|10-Q|20-F|40-F)$/.test(form)) return [];
          return [
            {
              eventId: cik10 + ':' + period,
              nativeId: id,
              kind: 'earnings' as const,
              revisionId: id,
              status: 'occurred' as const,
              periodEnd: period,
              effectiveDate: d,
              announcementDate: d,
              publishedDate: d,
              url: 'https://data.sec.gov/' + path,
            },
          ];
        });
      }
    ),
    adapter<EventRecord>(
      'eastmoney',
      'calendar.events',
      ['earnings', 'unlock', 'suspension', 'resumption'],
      (q) =>
        !q.asOf &&
        ((q.market === 'HK' && q.kind === 'earnings') ||
          (q.market === 'CN' && !!q.kind && q.kind !== 'dividend')),
      async (q) => {
        const code = q.security!.code;
        if (q.market === 'CN' && q.kind !== 'earnings') return mainlandEvents(client, q);
        if (q.market === 'CN' && q.includeEstimated && q.dateRole !== 'announcement') {
          const planned = await emRows(
            client,
            'RPT_PUBLIC_BS_APPOIN',
            code,
            '',
            'FIRST_APPOINT_DATE'
          );
          if (planned.length)
            return planned.map((r) => {
              const end = day(r.REPORT_DATE),
                actual = day(r.ACTUAL_PUBLISH_DATE);
              const effectiveDate =
                actual ??
                day(r.THIRD_CHANGE_DATE) ??
                day(r.SECOND_CHANGE_DATE) ??
                day(r.FIRST_CHANGE_DATE) ??
                day(r.FIRST_APPOINT_DATE);
              valid(
                r.SECURITY_CODE === code && end && effectiveDate,
                'Invalid disclosure schedule'
              );
              return {
                eventId: code + ':' + end,
                kind: 'earnings' as const,
                status: actual ? ('occurred' as const) : ('estimated' as const),
                periodEnd: end,
                effectiveDate,
                announcementDate: actual,
                publishedDate: actual,
                nativeId: code + ':' + end,
              };
            });
        }
        const rows = await emRows(
          client,
          q.market === 'CN' ? 'RPT_LICO_FN_CPD' : 'RPT_HKF10_FN_MAININDICATOR',
          code
        );
        return rows.flatMap((r) => {
          const end = day(r.REPORT_DATE),
            d = day(r.NOTICE_DATE);
          return !end || !d
            ? []
            : [
                {
                  eventId: code + ':' + end,
                  kind: 'earnings' as const,
                  status: 'occurred' as const,
                  periodEnd: end,
                  effectiveDate: d,
                  announcementDate: d,
                  publishedDate: d,
                  nativeId: code + ':' + end,
                },
              ];
        });
      },
      20
    ),
  ];
  return events;
}

async function mainlandEvents(client: NodeHttpClient, q: ResearchInput): Promise<EventRecord[]> {
  const code = q.security!.code,
    kind = q.kind!;
  const unlock = kind === 'unlock';
  const rows = await emRows(
    client,
    unlock ? 'RPT_LIFT_STAGE' : 'RPT_CUSTOM_SUSPEND_DATA_INTERFACE',
    code,
    '',
    unlock ? 'FREE_DATE' : 'SUSPEND_START_DATE'
  );
  const today = localDate('Asia/Shanghai');
  const events = new Map<string, EventRecord>();
  for (const r of rows) {
    valid(r.SECURITY_CODE === code, 'Unexpected event security');
    const announcementDate = day(r.NOTICE_DATE);
    if (unlock) {
      const effectiveDate = day(r.FREE_DATE);
      valid(effectiveDate, 'Missing unlock date');
      const actual = toNumberSafe(r.CURRENT_FREE_SHARES);
      const occurred = effectiveDate <= today && actual !== null && actual > 0;
      const eventId = hash([code, effectiveDate, r.FREE_SHARES_TYPE]);
      events.set(eventId, {
        kind,
        eventId,
        effectiveDate,
        announcementDate,
        status: occurred ? 'occurred' : 'estimated',
        shares: occurred ? actual : toNumberSafe(r.ABLE_FREE_SHARES),
        ratioPct: toNumberSafe(r.TOTAL_RATIO),
      });
    } else {
      const start = day(r.SUSPEND_START_DATE);
      valid(start, 'Missing suspension date');
      const actual = day(r.RESUME_DATE);
      const effectiveDate = kind === 'suspension' ? start : (actual ?? day(r.EXPECTED_RESUME_DATE));
      if (!effectiveDate) continue;
      const estimated = kind === 'resumption' && !actual;
      const eventId = hash([code, kind, r.SUSPEND_START_DATE]);
      events.set(eventId, {
        kind,
        eventId,
        effectiveDate,
        announcementDate,
        status: estimated ? 'estimated' : effectiveDate <= today ? 'occurred' : 'confirmed',
      });
    }
  }
  return [...events.values()];
}
