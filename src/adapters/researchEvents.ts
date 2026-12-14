import { toNumberSafe } from '../core';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { DividendAction } from '../dataTypes';
import type { EventRecord, ResearchInput } from '../research/types';
import { hash, localDate } from '../research/common';
import type { ActionInput } from './corporateActions';
import { adapter, day, emRows, secGet, type Raw } from './research';
import { resolveSecCompany } from './secCompany';
import type { TushareClient } from './tushareClient';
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
      const rows = await source.fetch({ symbol: wire(q.security!), options: { type: 'dividend' } }, ctx);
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
              : r.effectiveDate <= localDate(q.market === 'US' ? 'America/New_York' : 'Asia/Shanghai')
                ? 'occurred'
                : 'confirmed',
        };
      });
    },
  };
}
export function eventAdapters(client: NodeHttpClient, api?: TushareClient) {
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
      ['earnings'],
      (q) => ['CN', 'HK'].includes(q.market) && q.kind === 'earnings' && !q.asOf,
      async (q) => {
        const code = q.security!.code,
          rows = await emRows(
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
  if (api)
    events.push(
      adapter<EventRecord>(
        'tushare',
        'calendar.events',
        ['earnings', 'unlock', 'suspension', 'resumption'],
        (q) => q.market === 'CN' && !!q.kind && q.kind !== 'dividend' && !q.asOf,
        async (q) => {
          const kind = q.kind!,
            ts_code = cnCode(q.security!),
            params = {
              ts_code,
              start_date: q.startDate!.replaceAll('-', ''),
              end_date: q.endDate!.replaceAll('-', ''),
            };
          if (kind === 'earnings') {
            const rows = await api.query('disclosure_date', { ts_code }, [
              'ts_code',
              'ann_date',
              'end_date',
              'pre_date',
              'actual_date',
            ]);
            return rows
              .filter((r) => r.ts_code === ts_code)
              .map((r) => ({
                kind,
                eventId: ts_code + ':' + r.end_date,
                periodEnd: day(r.end_date),
                announcementDate: day(r.ann_date),
                effectiveDate: day(r.actual_date) ?? day(r.pre_date),
                status: day(r.actual_date) ? 'occurred' : 'confirmed',
              }));
          }
          if (kind === 'unlock') {
            const rows = await api.query('share_float', { ts_code }, [
              'ts_code',
              'ann_date',
              'float_date',
              'float_share',
              'float_ratio',
              'holder_name',
            ]);
            return rows
              .filter((r) => r.ts_code === ts_code)
              .map((r) => {
                const n = toNumberSafe(r.float_share);
                return {
                  kind,
                  eventId: hash([ts_code, r.holder_name, r.float_date]),
                  status: 'confirmed',
                  announcementDate: day(r.ann_date),
                  effectiveDate: day(r.float_date),
                  shares: n == null ? null : n * 10000,
                  ratioPct: toNumberSafe(r.float_ratio),
                };
              });
          }
          const rows = await api.query('suspend_d', params, [
            'ts_code',
            'trade_date',
            'suspend_type',
            'suspend_timing',
          ]);
          return rows
            .filter(
              (r: Raw) => r.ts_code === ts_code && r.suspend_type === (kind === 'suspension' ? 'S' : 'R')
            )
            .map((r) => ({
              kind,
              eventId: hash(r),
              status: 'occurred',
              effectiveDate: day(r.trade_date),
              time: typeof r.suspend_timing === 'string' ? r.suspend_timing : null,
            }));
        }
      )
    );
  return events;
}
