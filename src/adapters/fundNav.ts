import { MARKET_TZ, parseMarketTime, toFiniteNumberOrNull } from '../core';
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
  const body = JSON.parse(match[1]);
  valid(
    (body?.code === code || body?.code === 'jj' + code) &&
      Array.isArray(body.data) &&
      body.data.length,
    'Unexpected Tencent NAV series'
  );
  const seen = new Set<string>();
  const items: FundNavPoint[] = body.data.map((row: unknown) => {
    valid(Array.isArray(row) && row.length >= 3, 'Invalid Tencent NAV row');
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
  const common = ['code', 'items', 'date', 'timestamp', 'nav', 'accNav'];
  const supports = ({ code }: { code: string }) => /^\d{6}$/.test(code);
  return [
    {
      id: 'eastmoney:fund.navHistory',
      capability: 'fund.navHistory',
      provider: 'eastmoney',
      priority: 10,
      providedFields: new Set([...common, 'name', 'dailyReturn', 'unitMoney']),
      supports,
      async fetch({ code }) {
        const history = await eastmoney.getFundNavHistory(client, code);
        valid(
          history.code === code && history.items.some((p) => p.nav !== null),
          'Missing or mismatched Eastmoney NAV series'
        );
        return history;
      },
    },
    {
      id: 'tencent:fund.navHistory',
      capability: 'fund.navHistory',
      provider: 'tencent',
      priority: 20,
      providedFields: new Set(common),
      supports,
      fetch: ({ code }) => tencent(client, code),
    },
  ];
}
