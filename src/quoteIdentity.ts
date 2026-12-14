import type { QuoteDetails } from './markets/fields';
/** Original precision and true nulls, without changing enumerable Beta row shapes. */
export const feedStatus = new WeakMap<object, 'realtime' | 'delayed'>();
export const quoteDetails = new WeakMap<object, QuoteDetails>();
export function retainDetails<T extends object>(row: T, details: QuoteDetails): T {
  quoteDetails.set(row, details);
  return row;
}

// Keep internal routing identity separate from the provider's display code.
export function canonicalUsQuoteCode(code: string): string {
  return code.toUpperCase().replace(/^([A-Z]+)[.-]([A-Z])$/, '$1.$2');
}

// Only the adapter that knows the original upstream fields can distinguish
// a usable no-trade row from a generic missing price normalized to zero.
export const knownNoTradeQuotes = new WeakSet<object>();
