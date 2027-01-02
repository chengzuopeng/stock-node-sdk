import { asyncPool, MARKET_TZ, parseMarketTime } from '../core';
import type { UsChainOptions, UsOptionContract } from '../dataTypes';
import { isoDate } from '../dateRange';
import { retainDetails } from '../quoteIdentity';
import { valid } from '../research/common';
import type { SourceAdapter } from '../router';
import { normalizeSymbol } from '../symbols';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { USQuote } from '../types';
import type { QuoteBatchInput } from './quotes';

const cboe = 'https://cdn.cboe.com/api/global/delayed_quotes/';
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

function tradeTime(value: unknown) {
  if (
    typeof value !== 'string' ||
    !isoDate(value.slice(0, 10)) ||
    !/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(value)
  )
    return null;
  const ts = /(?:Z|[+-]\d\d:?\d\d)$/.test(value)
    ? Date.parse(value)
    : parseMarketTime(value.replace('T', ' '), MARKET_TZ.US);
  return Number.isFinite(ts) ? ts : null;
}

async function quote(client: NodeHttpClient, ticker: string) {
  const ref = normalizeSymbol(ticker, { market: 'US' });
  const code = ref.code;
  if (ref.assetType !== 'stock' || !simpleTicker.test(code)) return null;
  const response = await client.get<{ data?: Raw }>(cboe + 'quotes/' + code + '.json', {
    provider: 'cboe',
    responseType: 'json',
    hostFallback: false,
  });
  const d = response?.data;
  valid(d && d.symbol === code, 'Unexpected Cboe security');
  const price = numeric(d.current_price),
    change = numeric(d.price_change);
  valid(price !== null && price > 0, 'Missing Cboe price');
  const prev =
    numeric(d.prev_day_close) ?? (change === null ? null : Number((price - change).toFixed(6)));
  valid(prev !== null && prev > 0, 'Missing Cboe previous close');
  const delta = change ?? Number((price - prev).toFixed(6));
  const open = numeric(d.open),
    high = numeric(d.high),
    low = numeric(d.low),
    volume = numeric(d.volume);
  const time = typeof d.last_trade_time === 'string' ? d.last_trade_time : '';
  return retainDetails<USQuote>(
    {
      marketId: 'US',
      name: code,
      code,
      price,
      prevClose: prev,
      open: open ?? 0,
      volume: volume ?? 0,
      time,
      timestamp: tradeTime(time),
      tz: MARKET_TZ.US,
      change: delta,
      changePercent:
        numeric(d.price_change_percent) ??
        numeric(d.percent_change) ??
        Number(((100 * delta) / prev).toFixed(4)),
      high: high ?? 0,
      low: low ?? 0,
      amount: 0,
      turnoverRate: null,
      pe: null,
      amplitude: null,
      totalMarketCap: null,
      pb: null,
      high52w: null,
      low52w: null,
      market: 'US',
      assetType: 'stock',
      source: 'cboe',
      feedStatus: 'delayed',
    },
    { amount: null, high, low, open, volume }
  );
}

// Restrict to standard OCC roots. Adjusted deliverables such as AAPL1 are distinct contracts.
function contract(q: Chain, identifier: string) {
  const m = /^([A-Z]{1,6})(\d{6})([CP])(\d{8})$/.exec(identifier);
  if (!m || m[1] !== q.symbol || isoDate('20' + m[2]) !== q.expiration) return null;
  const side = m[3] === 'C' ? ('call' as const) : ('put' as const);
  const strike = Number(m[4]) / 1000;
  if (
    (q.side && q.side !== side) ||
    strike < (q.minStrike ?? 0) ||
    strike > (q.maxStrike ?? Infinity)
  )
    return null;
  return {
    symbol: q.symbol,
    contract: identifier,
    expiration: q.expiration,
    side,
    strike,
    currency: 'USD' as const,
    feedStatus: 'delayed' as const,
  };
}

function ordered(rows: UsOptionContract[]) {
  valid(new Set(rows.map((r) => r.contract)).size === rows.length, 'Duplicate option contract');
  return rows.sort((a, b) => a.strike - b.strike || a.side.localeCompare(b.side));
}

async function cboeChain(client: NodeHttpClient, q: Chain) {
  const result = await client.get<{ data?: { symbol?: string; options?: Raw[] } }>(
    cboe + 'options/' + q.symbol + '.json',
    { provider: 'cboe', responseType: 'json', hostFallback: false }
  );
  const d = result?.data;
  valid(
    d && (!d.symbol || d.symbol === q.symbol) && Array.isArray(d.options),
    'Unexpected Cboe option chain'
  );
  const rows: UsOptionContract[] = [];
  for (const r of d.options) {
    const id = contract(q, String(r?.option));
    if (!id) continue;
    rows.push({
      ...id,
      last: numeric(r.last_trade_price),
      bid: numeric(r.bid),
      ask: numeric(r.ask),
      volume: numeric(r.volume),
      openInterest: numeric(r.open_interest),
      impliedVolatility: numeric(r.iv),
      delta: numeric(r.delta),
      gamma: numeric(r.gamma),
      theta: numeric(r.theta),
      vega: numeric(r.vega),
      rho: numeric(r.rho),
      timestamp: tradeTime(r.last_trade_time),
      source: 'cboe',
    });
  }
  return ordered(rows);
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
  const result = await client.get<{ data?: { table?: { rows?: Raw[] } } }>(
    'https://api.nasdaq.com/api/quote/' + q.symbol + '/option-chain?' + params,
    { provider: 'nasdaq', responseType: 'json', hostFallback: false }
  );
  const body = result?.data?.table?.rows;
  valid(Array.isArray(body), 'Unexpected Nasdaq option chain');
  const rows: UsOptionContract[] = [];
  for (const r of body) {
    if (r?.strike == null) continue;
    const m = /(?:^|\/)([A-Z]{1,6})--(\d{6})[CP](\d{8})(?:[?#].*)?$/.exec(
      String(r.drillDownURL).toUpperCase()
    );
    if (!m) continue;
    for (const letter of ['C', 'P']) {
      const id = contract(q, m[1] + m[2] + letter + m[3]);
      if (!id) continue;
      valid(id.strike === numeric(r.strike), 'Nasdaq strike mismatch');
      const get = (field: string) => numeric(r[letter.toLowerCase() + '_' + field]);
      const last = get('Last'),
        bid = get('Bid'),
        ask = get('Ask'),
        volume = get('Volume'),
        openInterest = get('Openinterest');
      if ([last, bid, ask, volume, openInterest].every((x) => x === null)) continue;
      rows.push({
        ...id,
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
  return ordered(rows);
}

export function usMarkets(client: NodeHttpClient): SourceAdapter<unknown, unknown>[] {
  const delayed: SourceAdapter<QuoteBatchInput, USQuote[]> = {
    id: 'cboe:quotes.us',
    provider: 'cboe',
    capability: 'quotes.us',
    priority: 50,
    providedFields: new Set([
      'price',
      'prevClose',
      'open',
      'high',
      'low',
      'volume',
      'change',
      'changePercent',
    ]),
    supports: (q) => q.codes.length > 0,
    async fetch(q) {
      let failure: unknown;
      const rows = await asyncPool(
        q.codes.map(
          (code) => () =>
            quote(client, code).catch((err: unknown) => {
              failure ??= err;
              return null;
            })
        ),
        4,
        true
      );
      const validRows = rows.filter((r): r is USQuote => r !== null);
      if (!validRows.length && failure) throw failure;
      return validRows;
    },
  };
  const fields = [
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
  ];
  const chains: SourceAdapter<Chain, UsOptionContract[]>[] = (['cboe', 'nasdaq'] as const).map(
    (provider, i) => ({
      id: provider + ':options.usChain',
      provider,
      capability: 'options.usChain',
      priority: (i + 1) * 10,
      providedFields: new Set(
        i
          ? fields
          : [...fields, 'impliedVolatility', 'delta', 'gamma', 'theta', 'vega', 'rho', 'timestamp']
      ),
      probeFallbackOnEmpty: true,
      supports: (q) => (!q.market || q.market === 'US') && simpleTicker.test(q.symbol),
      fetch: (q) => (i ? nasdaqChain(client, q) : cboeChain(client, q)),
    })
  );
  return [delayed, ...chains];
}
