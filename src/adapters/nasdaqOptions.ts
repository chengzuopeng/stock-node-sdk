import { UpstreamError } from '../core/errors';
import type { UsChainOptions, UsOptionContract } from '../dataTypes';
import { isoDate } from '../dateRange';
import { valid } from '../research/common';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

type Raw = Record<string, unknown>;
type Chain = UsChainOptions & { symbol: string; market?: string };
const simpleTicker = /^[A-Z]{1,6}$/;

function numeric(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const s = value.trim().replace(/^\$/, '');
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)) return null;
  const n = Number(s.replaceAll(',', ''));
  return Number.isFinite(n) ? n : null;
}

async function nasdaqChain(client: NodeHttpClient, q: Chain) {
  const params = new URLSearchParams({
    assetclass: 'stocks',
    fromdate: q.expiration,
    todate: q.expiration,
    limit: '20000',
    excode: 'oprac',
    callput: 'callput',
    money: 'all',
    type: 'all',
  });
  const result = await client.get<{
    data?: { table?: { rows?: Raw[] | null } | null } | null;
    status?: { rCode?: number };
  }>('https://api.nasdaq.com/api/quote/' + q.symbol + '/option-chain?' + params, {
    provider: 'nasdaq',
    responseType: 'json',
    hostFallback: false,
  });
  const body = result?.data?.table?.rows;
  if (!Array.isArray(body)) {
    // Preserve diagnostics without exposing the response. An explicit null
    // differs from a valid [] or an unrecognized schema.
    const empty = result?.data === null || result?.data?.table === null || body === null;
    const code = result?.status?.rCode;
    throw new UpstreamError('Unexpected Nasdaq option chain', 'nasdaq', undefined, {
      reason: empty ? 'null_option_chain' : 'invalid_option_chain',
      ...(Number.isInteger(code) ? { upstreamCode: code } : {}),
    });
  }
  const rows: UsOptionContract[] = [];
  const root = q.symbol.padEnd(6, '-');
  for (const r of body) {
    if (r?.strike == null) continue;
    // Nasdaq packs the OCC root, expiry and strike for both sides in the detail link.
    // Only accept the requested standard root. Adjusted contracts have a different deliverable.
    const m = /(?:^|\/)([A-Z-]{6})(\d{6})[CP](\d{8})(?:[?#].*)?$/.exec(
      String(r.drillDownURL).toUpperCase()
    );
    if (!m || m[1] !== root || isoDate('20' + m[2]) !== q.expiration) continue;
    const strike = Number(m[3]) / 1000;
    if (strike < (q.minStrike ?? 0) || strike > (q.maxStrike ?? Infinity)) continue;
    valid(strike > 0 && strike === numeric(r.strike), 'Nasdaq strike mismatch');
    for (const side of ['call', 'put'] as const) {
      if (q.side && q.side !== side) continue;
      const letter = side === 'call' ? 'C' : 'P';
      const get = (field: string) => numeric(r[letter.toLowerCase() + '_' + field]);
      const last = get('Last'),
        bid = get('Bid'),
        ask = get('Ask'),
        volume = get('Volume'),
        openInterest = get('Openinterest');
      if ([last, bid, ask, volume, openInterest].every((x) => x === null)) continue;
      valid(
        [last, bid, ask].every((x) => x === null || x >= 0) &&
          [volume, openInterest].every((x) => x === null || (Number.isSafeInteger(x) && x >= 0)),
        'Invalid Nasdaq option price or contract count'
      );
      rows.push({
        symbol: q.symbol,
        contract: q.symbol + m[2] + letter + m[3],
        expiration: q.expiration,
        side,
        strike,
        currency: 'USD',
        feedStatus: 'delayed',
        last,
        bid,
        ask,
        volume,
        openInterest,
        impliedVolatility: null,
        delta: null,
        gamma: null,
        theta: null,
        vega: null,
        rho: null,
        timestamp: null,
        source: 'nasdaq',
      });
    }
  }
  valid(new Set(rows.map((r) => r.contract)).size === rows.length, 'Duplicate option contract');
  return rows.sort((a, b) => a.strike - b.strike || a.side.localeCompare(b.side));
}

export function nasdaqOptions(client: NodeHttpClient): SourceAdapter<Chain, UsOptionContract[]> {
  return {
    id: 'nasdaq:options.usChain',
    provider: 'nasdaq',
    capability: 'options.usChain',
    priority: 10,
    providedFields: new Set([
      'symbol',
      'contract',
      'expiration',
      'side',
      'strike',
      'currency',
      'last',
      'bid',
      'ask',
      'volume',
      'openInterest',
      'feedStatus',
      'source',
    ]),
    supports: (q) => (!q.market || q.market === 'US') && simpleTicker.test(q.symbol),
    fetch: (q) => nasdaqChain(client, q),
  };
}
