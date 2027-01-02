import { MARKET_TZ, parseMarketTime, toFiniteNumberOrNull, UpstreamError } from '../core';
import { isoDate } from '../dateRange';
import { eastmoney } from '../providers';
import { valid } from '../research/common';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { FundNavHistory, FundNavPoint } from '../types';

async function tencent(client: NodeHttpClient, code: string): Promise<FundNavHistory> {
  const url = 'https://stockjs.finance.qq.com/fundUnitNavAll/data/year_all/' + code + '.js';
  const text = await client.get<string>(url, { provider: 'tencent', hostFallback: false });
  const match = text.trim().match(/^(?:(?:var\s+)?fundNavAllYearData\s*=\s*)?(\{[\s\S]*\})\s*;?$/);
  valid(match, 'Invalid Tencent NAV payload');
  let body: { code?: string; data?: unknown };
  try {
    body = JSON.parse(match[1]);
  } catch {
    throw new UpstreamError('Invalid Tencent NAV JSON', 'tencent', url);
  }
  valid(
    (body?.code === code || body?.code === 'jj' + code) &&
      Array.isArray(body.data) &&
      body.data.length,
    'Unexpected Tencent NAV series'
  );
  const seen = new Set<string>();
  const items: FundNavPoint[] = body.data.map((row: unknown) => {
    valid(
      Array.isArray(row) &&
        row.length >= 3 &&
        (typeof row[1] === 'string' || typeof row[1] === 'number') &&
        (typeof row[2] === 'string' || typeof row[2] === 'number'),
      'Invalid Tencent NAV row'
    );
    const date = isoDate(row[0]);
    const nav = toFiniteNumberOrNull(row[1]);
    const accNav = toFiniteNumberOrNull(row[2]);
    valid(
      date && !seen.has(date) && nav !== null && nav > 0 && accNav !== null && accNav > 0,
      'Invalid or duplicate Tencent NAV observation'
    );
    seen.add(date);
    return {
      date,
      timestamp: parseMarketTime(date, MARKET_TZ.CN),
      nav,
      accNav,
      dailyReturn: null,
      unitMoney: '',
    };
  });
  return { code, name: null, items: items.sort((a, b) => a.date.localeCompare(b.date)) };
}

type Adapter = SourceAdapter<{ code: string }, FundNavHistory>;

export function fundNav(client: NodeHttpClient): Adapter[] {
  const common = ['date', 'timestamp', 'nav', 'accNav'];
  const eastmoneyFields = new Set([...common, 'dailyReturn', 'unitMoney']);
  const supports = ({ code }: { code: string }) => /^\d{6}$/.test(code);
  return [
    {
      id: 'eastmoney:fund.navHistory',
      capability: 'fund.navHistory',
      provider: 'eastmoney',
      priority: 10,
      providedFields: new Set(['code', 'name', 'items', ...eastmoneyFields]),
      itemFields: eastmoneyFields,
      supports,
      async fetch({ code }) {
        const history = await eastmoney.getFundNavHistory(client, code);
        valid(
          history.code === code && history.items.some((p) => p.nav !== null),
          'Missing or mismatched Eastmoney NAV series'
        );
        history.items.sort((a, b) => a.date.localeCompare(b.date));
        for (const [i, row] of history.items.entries()) {
          valid(
            isoDate(row.date) &&
              row.date !== history.items[i - 1]?.date &&
              (row.nav === null || row.nav > 0) &&
              (row.accNav === null || row.accNav > 0),
            'Invalid or duplicate Eastmoney NAV observation'
          );
        }
        return history;
      },
    },
    {
      id: 'tencent:fund.navHistory',
      capability: 'fund.navHistory',
      provider: 'tencent',
      priority: 20,
      providedFields: new Set(['code', 'items', ...common]),
      itemFields: new Set(common),
      supports,
      fetch: ({ code }) => tencent(client, code),
    },
  ];
}
