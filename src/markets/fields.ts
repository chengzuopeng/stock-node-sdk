import { InvalidArgumentError } from '../core/errors';
import { knownNoTradeQuotes, quoteDetails } from '../quoteIdentity';
import type { MarketQuoteRow } from './index';

export const numericFields = [
  'prevClose',
  'open',
  'high',
  'low',
  'change',
  'volume',
  'amount',
  'turnoverRate',
  'volumeRatio',
  'amplitude',
  'marketCap',
  'circulatingMarketCap',
  'totalShares',
  'circulatingShares',
  'pe',
  'peTTM',
  'pb',
  'ps',
  'dividendYield',
  'high52w',
  'low52w',
  'limitUp',
  'limitDown',
  'bid',
  'ask',
  'avgPrice',
] as const;
export type NumericQuoteField = (typeof numericFields)[number];
export type QuoteField = NumericQuoteField | 'price' | 'changePercent' | 'tradingStatus';
export type QuoteDetails = Partial<Record<NumericQuoteField, number | null>> & {
  tradingStatus?: 'trading' | 'suspended' | 'no_trade' | 'unknown';
};
export interface QuoteFieldOptions {
  /** Additional values. Prices and amounts in quote currency, volume in shares, rates in percentage points. */
  fields?: readonly QuoteField[] | string;
}
export function parseFields(fields: QuoteFieldOptions['fields']): QuoteField[] {
  if (fields === undefined) return [];
  const names = typeof fields === 'string' ? fields.split(',').map((s) => s.trim()) : fields;
  if (
    !Array.isArray(names) ||
    names.some((f) => ![...numericFields, 'price', 'changePercent', 'tradingStatus'].includes(f))
  ) {
    throw new InvalidArgumentError('Unknown quote field');
  }
  return [...new Set(names as QuoteField[])];
}
function number(value: unknown, multiplier = 1) {
  return typeof value === 'number' && Number.isFinite(value * multiplier) ? value * multiplier : null;
}
function top(value: unknown) {
  const price = number(Array.isArray(value) ? value[0]?.price : value);
  return price !== null && price > 0 ? price : null;
}

/** Legacy adapters use CN lots and 万元, and capitalizations in 亿. Registered
 * adapters may supply normalized fields directly (no marketId). Never convert twice. */
export function projectFields(row: MarketQuoteRow, fields: readonly QuoteField[]): QuoteDetails {
  const values: QuoteDetails = {};
  const raw = row as unknown as Record<string, unknown>;
  const exact = quoteDetails.get(row);
  const legacy = row.marketId != null && ['HK', 'CN', 'US'].includes(row.market);
  const cn = legacy && row.market === 'CN';
  for (const name of fields) {
    if (name === 'price' || name === 'changePercent') continue;
    if (name === 'tradingStatus') {
      values.tradingStatus = row.suspended
        ? 'suspended'
        : knownNoTradeQuotes.has(row)
          ? 'no_trade'
          : (row.tradingStatus ?? 'unknown');
      continue;
    }
    if (exact && Object.hasOwn(exact, name)) {
      values[name] = exact[name] ?? null;
      continue;
    }
    switch (name) {
      case 'volume':
        values.volume = number(raw.volume, cn ? 100 : 1);
        break;
      case 'amount':
        values.amount = number(raw.amount, cn ? 10_000 : 1);
        break;
      case 'marketCap':
        values.marketCap = number(raw.marketCap) ?? number(raw.totalMarketCap, legacy ? 1e8 : 1);
        break;
      case 'circulatingMarketCap':
        values[name] = number(raw[name], legacy ? 1e8 : 1);
        break;
      case 'bid':
      case 'ask':
        values[name] = top(raw[name]);
        break;
      case 'peTTM':
        values.peTTM = number(raw.peTTM) ?? (cn && row.source === 'tencent' ? number(raw.pe) : null);
        break;
      default:
        values[name] = number(raw[name]);
    }
  }
  return values;
}
