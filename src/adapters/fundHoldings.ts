import { toNumberSafe } from '../core';
import { adapter, day } from './research';
import { parseEquity } from './tushare';
import type { TushareClient } from './tushareClient';
import type { HoldingFiling, HoldingPosition } from '../research/types';
import { valid } from '../research/common';

const id = /^CN:TS:(\d{6}):(\d{8}):(\d{8})$/;
const compact = (d: string) => d.replaceAll('-', '');
export function fundHoldings(api: TushareClient) {
  async function portfolio(code: string, period?: string) {
    const ts_code = code + '.OF';
    const rows = await api.query('fund_portfolio', { ts_code, ...(period ? { period } : {}) }, [
      'ts_code',
      'ann_date',
      'end_date',
      'symbol',
      'mkv',
      'amount',
      'stk_mkv_ratio',
    ]);
    valid(
      rows.every((r) => r.ts_code === ts_code && day(r.ann_date) && day(r.end_date)),
      'Fund portfolio mismatch'
    );
    return rows;
  }
  return [
    adapter<HoldingFiling>(
      'tushare',
      'holdings.filings',
      ['periodEnd', 'filingId'],
      (q) => q.market === 'CN' && /^CN:FUND:\d{6}$/.test(q.holderId ?? ''),
      async (q) => {
        const code = q.holderId!.split(':')[2],
          rows = await portfolio(code, q.periodEnd && compact(q.periodEnd));
        const results = new Map<string, HoldingFiling>();
        for (const r of rows) {
          const periodEnd = day(r.end_date)!,
            publishedDate = day(r.ann_date)!,
            filingId = ['CN', 'TS', code, compact(periodEnd), compact(publishedDate)].join(':');
          results.set(filingId, {
            filingId,
            holderId: q.holderId!,
            holderType: 'fund',
            periodEnd,
            publishedDate,
            scope: /-(03-31|09-30)$/.test(periodEnd) ? 'top10' : 'unknown',
            form: 'fund_portfolio',
            nativeId: filingId,
          });
        }
        return [...results.values()];
      }
    ),
    adapter<HoldingPosition>(
      'tushare',
      'holdings.positions',
      ['quantity', 'marketValue', 'weightPct'],
      (q) => q.market === 'CN' && id.test(q.filingId ?? ''),
      async (q) => {
        const [, code, period, ann] = id.exec(q.filingId!)!;
        const rows = (await portfolio(code, period)).filter(
          (r) => r.end_date === period && r.ann_date === ann
        );
        valid(rows.length, 'Fund portfolio version unavailable');
        return rows.map((r, i) => {
          const asset = parseEquity(r.symbol);
          return {
            filingId: q.filingId!,
            periodEnd: day(period)!,
            publishedDate: day(ann),
            nativeId: q.filingId,
            line: i + 1,
            security: asset
              ? { market: 'CN', exchange: asset.exchange, assetType: 'stock', code: asset.code }
              : null,
            nativeSecurityId: String(r.symbol),
            securityClass: 'equity',
            quantity: toNumberSafe(r.amount),
            quantityUnit: 'SH',
            marketValue: toNumberSafe(r.mkv),
            currency: 'CNY',
            weightPct: toNumberSafe(r.stk_mkv_ratio),
            weightBasis: 'fund_equity_value',
            mappingStatus: asset ? 'verified' : 'unmapped',
          };
        });
      }
    ),
  ];
}
