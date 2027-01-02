import { isAShareCode } from '../symbols/infer';
import type { MarketSymbol } from './registry';

export function wireCode(s: MarketSymbol): string {
  const prefixes: Record<string, string> = { SSE: 'sh', SZSE: 'sz', BSE: 'bj' };
  return s.market === 'CN' && prefixes[s.exchange] ? prefixes[s.exchange] + s.code : s.code;
}

// CNINFO accepts a bare code. Do not let a Shanghai index turn into a Shenzhen issuer.
export function isDisclosureEquity(ref: MarketSymbol): boolean {
  if (ref.assetType !== 'stock') return false;
  switch (ref.market) {
    case 'CN':
      return isAShareCode(ref.code, ref.exchange);
    case 'HK':
      return /^\d{5}$/.test(ref.code);
    case 'US':
      return /^[A-Z]+(?:[.-][A-Z]+)?$/.test(ref.code);
    default:
      return false;
  }
}
