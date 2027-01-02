import { formatInTz, MARKET_TZ, parseMarketTime } from '../core';
import { resolveDateRange } from '../dateRange';
import { valid } from '../research/common';
import type { MarketSymbol } from '../markets';
import type { SourceAdapter } from '../router';
import type { HistoryKlineInput } from '../sdk/klineService';
import { isAShareCode } from '../symbols/infer';
import { normalizeSymbol } from '../symbols';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { HistoryKline, HKHistoryKline, USHistoryKline } from '../types';
import { mainland } from './exchangeFiles';

interface Columns {
  symbol?: string;
  period?: string;
  adjust?: string;
  timestamp: number[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
  volume: number[];
  amount?: number[];
}

type Market = 'CN' | 'HK' | 'US';
type Bar = HistoryKline | HKHistoryKline | USHistoryKline;
type Query = HistoryKlineInput & { security?: MarketSymbol };

function equity(input: string, market: Market) {
  try {
    const ref = normalizeSymbol(input, { market });
    if (ref.assetType !== 'stock' || ref.market !== market) return null;
    if (market === 'CN') {
      return isAShareCode(ref.code, ref.exchange) ? mainland(ref.code) : null;
    }
    if (!(market === 'US' ? /^[A-Z]{1,6}$/ : /^\d{5}$/).test(ref.code)) return null;
    return { code: ref.code, symbol: ref.code + '.' + market };
  } catch {
    return null;
  }
}

export function tickflow(client: NodeHttpClient): SourceAdapter<Query, Bar[]>[] {
  return (['CN', 'HK', 'US'] as const).map((market) => {
    const tz = MARKET_TZ[market];
    const midnight = (day: string) => parseMarketTime(day + ' 00:00', tz);
    const capability = {
      CN: 'kline.cn.history',
      US: 'kline.us.history',
      HK: 'kline.hk.history',
    } as const;
    return {
      id: 'tickflow:' + capability[market],
      capability: capability[market],
      provider: 'tickflow',
      priority: 50,
      probeFallbackOnEmpty: true,
      providedFields: new Set([
        'open',
        'close',
        'high',
        'low',
        'volume',
        'amount',
        'change',
        'changePercent',
        'amplitude',
      ]),
      supports: ({ symbol, security }) =>
        (!security || security.assetType === 'stock') && !!equity(symbol, market),
      async fetch({ symbol, options }) {
        const ref = equity(symbol, market);
        valid(ref, 'Unsupported TickFlow symbol');
        const period = { daily: '1d', weekly: '1w', monthly: '1M' }[options.period ?? 'daily'];
        const adjust = { '': 'none', qfq: 'forward', hfq: 'backward' }[options.adjust ?? 'qfq'];
        const { startDate, endDate } = resolveDateRange(options);
        const params = new URLSearchParams({ symbol: ref.symbol, period, adjust, count: '10000' });
        if (startDate) params.set('start_time', String(midnight(startDate)));
        if (endDate)
          params.set('end_time', String(parseMarketTime(endDate + ' 23:59:59', tz) + 999));
        const result = await client.get<{ data?: Columns }>(
          'https://free-api.tickflow.org/v1/klines?' + params,
          { responseType: 'json', provider: 'tickflow', hostFallback: false }
        );
        const d = result?.data;
        valid(
          d &&
            Array.isArray(d.timestamp) &&
            (!d.symbol || d.symbol === ref.symbol) &&
            (!d.period || d.period === period) &&
            (!d.adjust || d.adjust === adjust),
          'Unexpected TickFlow series'
        );
        const n = d.timestamp.length;
        valid(
          [
            d.open,
            d.high,
            d.low,
            d.close,
            d.volume,
            ...(d.amount === undefined ? [] : [d.amount]),
          ].every((col) => Array.isArray(col) && col.length === n),
          'Misaligned TickFlow columns'
        );
        const days = new Set<string>();
        const rows = d.timestamp
          .map((ts, i): HistoryKline => {
            valid(
              Number.isSafeInteger(ts) && ts > 100_000_000_000 && ts < 10_000_000_000_000,
              'Invalid TickFlow time'
            );
            const date = formatInTz(ts, tz).slice(0, 10);
            const open = d.open[i],
              high = d.high[i],
              low = d.low[i],
              close = d.close[i],
              volume = d.volume[i],
              amount = d.amount?.[i] ?? null;
            valid(
              !days.has(date) &&
                [open, high, low, close, volume].every(Number.isFinite) &&
                low <= Math.min(open, close) &&
                high >= Math.max(open, close) &&
                volume >= 0 &&
                (amount === null || (Number.isFinite(amount) && amount >= 0)),
              'Invalid TickFlow candle'
            );
            days.add(date);
            return {
              date,
              timestamp: midnight(date),
              tz,
              code: ref.code,
              open,
              high,
              low,
              close,
              volume,
              amount,
              amplitude: null,
              changePercent: null,
              change: null,
              turnoverRate: null,
            };
          })
          .sort((a, b) => a.date.localeCompare(b.date));
        for (let i = 1; i < rows.length; i++) {
          const prev = rows[i - 1].close!,
            row = rows[i];
          if (prev <= 0) continue;
          row.change = Number((row.close! - prev).toFixed(4));
          row.changePercent = Number(((100 * row.change) / prev).toFixed(2));
          row.amplitude = Number(((100 * (row.high! - row.low!)) / prev).toFixed(2));
        }
        return rows
          .filter(
            (row) => (!startDate || row.date >= startDate) && (!endDate || row.date <= endDate)
          )
          .map((row): Bar => {
            if (market === 'CN') return row;
            return market === 'US'
              ? { ...row, name: ref.code, currency: 'USD' }
              : { ...row, name: ref.code, currency: 'HKD', lotSize: null };
          });
      },
    };
  });
}
