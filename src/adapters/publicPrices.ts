import { formatInTz, MARKET_TZ, toNumberSafe } from '../core';
import { isoDate } from '../dateRange';
import type {
  AdjustmentFactor,
  CnDailySnapshot,
  CnDailySnapshotOptions,
  DateRangeOptions,
} from '../dataTypes';
import type { HistoryKline } from '../types';
import type { HistoryKlineInput } from '../sdk/klineService';
import type { SourceAdapter, SourceRouter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { check, valid } from '../research/common';
import { CN_MARKET_FS, fetchEmClistAllPages } from './batch';
import { mainland } from './exchangeFiles';

const universes = { SSE: 'sh', SZSE: 'sz', BSE: 'bj' } as const;

// Only a fully paginated, dated, post-close universe can answer this request.
// f9 is dynamic PE, not trailing PE. f5 is lots; f6, f20 and f21 are yuan.
export function closeAdapter(
  client: NodeHttpClient
): SourceAdapter<CnDailySnapshotOptions, CnDailySnapshot[]> {
  return {
    id: 'eastmoney:batch.cnDaily',
    capability: 'batch.cnDaily',
    provider: 'eastmoney',
    priority: 10,
    providedFields: new Set([
      'open',
      'high',
      'low',
      'close',
      'volume',
      'amount',
      'turnoverRate',
      'peTtm',
      'pb',
      'totalMarketCap',
      'circulatingMarketCap',
    ]),
    supports: () => true,
    async fetch({ tradeDate, exchange, includeValuation = true }) {
      check(
        tradeDate + ' 15:00' <= formatInTz(Date.now(), MARKET_TZ.CN),
        'The requested trading day has not closed',
        'unsupported'
      );
      const data = await fetchEmClistAllPages(
        client,
        CN_MARKET_FS[exchange ? universes[exchange] : 'all']
      );
      const rows: CnDailySnapshot[] = [];
      for (const r of data) {
        const id = mainland(r.f12);
        valid(!exchange || exchange === id.exchange, 'Exchange mismatch');
        const lots = toNumberSafe(r.f5),
          amount = toNumberSafe(r.f6);
        const close = toNumberSafe(r.f2),
          open = toNumberSafe(r.f17),
          high = toNumberSafe(r.f15),
          low = toNumberSafe(r.f16);
        if (!lots && !amount && !open && !high && !low && !close) continue; // no trades (suspension)
        const stamp = toNumberSafe(r.f124);
        valid(stamp !== null && stamp > 0, 'Missing close timestamp');
        const local = formatInTz(stamp * 1000, MARKET_TZ.CN);
        check(
          local.slice(0, 10) === tradeDate,
          'Only the latest close is available, not ' + tradeDate,
          'unsupported'
        );
        valid(
          local.slice(11) >= '15:00' &&
            close !== null &&
            open !== null &&
            high !== null &&
            low !== null &&
            low > 0 &&
            low <= Math.min(close, open) &&
            high >= Math.max(close, open) &&
            lots !== null &&
            lots >= 0 &&
            amount !== null &&
            amount >= 0,
          'Incomplete or intraday A-share close'
        );
        rows.push({
          ...id,
          tradeDate,
          open,
          high,
          low,
          close,
          volume: lots * 100,
          amount,
          prevClose: toNumberSafe(r.f18),
          turnoverRate: includeValuation ? toNumberSafe(r.f8) : null,
          peTtm: includeValuation ? toNumberSafe(r.f115) : null,
          pb: includeValuation ? toNumberSafe(r.f23) : null,
          totalMarketCap: includeValuation ? toNumberSafe(r.f20) : null,
          circulatingMarketCap: includeValuation ? toNumberSafe(r.f21) : null,
          currency: 'CNY',
          source: 'eastmoney',
        });
      }
      valid(
        rows.length && new Set(rows.map((r) => r.symbol)).size === rows.length,
        'Empty or duplicate market close'
      );
      return rows.sort((a, b) => a.symbol.localeCompare(b.symbol));
    },
  };
}

export function factorAdapter(
  client: NodeHttpClient,
  router: SourceRouter
): SourceAdapter<{ symbol: string; options: DateRangeOptions }, AdjustmentFactor[]> {
  return {
    id: 'sina:corporate.adjustmentFactors',
    capability: 'corporate.adjustmentFactors',
    provider: 'sina',
    priority: 10,
    providedFields: new Set(['symbol', 'tradeDate', 'factor']),
    supports: ({ symbol }) => /^\d{6}\.(SH|SZ|BJ)$/.test(symbol),
    async fetch({ symbol, options }, { signal }) {
      const [code, venue] = symbol.split('.');
      const key = venue.toLowerCase() + code;
      const raw = await client.get<string>(
        'https://finance.sina.com.cn/realstock/company/' + key + '/hfq.js',
        { provider: 'sina', hostFallback: false }
      );
      const match = /^\s*(?:var\s+)?[\w$]+\s*=\s*(\{[^\n]*\})\s*;?\s*$/.exec(raw);
      valid(match, 'Invalid Sina adjustment data');
      const data = JSON.parse(match[1]).data;
      valid(Array.isArray(data) && data.length, 'Missing cumulative factors');
      const changes = data
        .map((item) => {
          const date = isoDate(item.date ?? item.d ?? item[0]);
          const factor = toNumberSafe(item.hfq_factor ?? item.f ?? item.factor ?? item[1]);
          valid(date && factor !== null && factor > 0, 'Invalid cumulative factor');
          return { date, factor };
        })
        .sort((a, b) => a.date.localeCompare(b.date));
      valid(new Set(changes.map((r) => r.date)).size === changes.length, 'Duplicate factor date');
      const prices = await router.execute<HistoryKlineInput, HistoryKline[]>(
        'kline.cn.history',
        {
          symbol: code,
          options: {
            period: 'daily',
            adjust: '',
            startDate: options.startDate?.replaceAll('-', ''),
            endDate: options.endDate?.replaceAll('-', ''),
          },
        },
        { signal, strictCapabilities: true }
      );
      let i = 0;
      const dates = new Set<string>();
      for (const price of prices) {
        const d = isoDate(price.date);
        valid(d && price.code === code && !dates.has(d), 'Invalid trading day');
        if (
          (!options.startDate || d >= options.startDate) &&
          (!options.endDate || d <= options.endDate)
        )
          dates.add(d);
      }
      return [...dates].sort().map((tradeDate) => {
        while (i + 1 < changes.length && changes[i + 1].date <= tradeDate) i++;
        valid(changes[i].date <= tradeDate, 'No factor anchor before trade date');
        return { symbol, tradeDate, factor: changes[i].factor, source: 'sina' };
      });
    },
  };
}
