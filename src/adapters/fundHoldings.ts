import { getClientScopedCache, toNumberSafe } from '../core';
import { adapter, day, str, type Raw } from './research';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { HoldingFiling, HoldingPosition } from '../research/types';
import { valid, check } from '../research/common';
import { mainland } from './exchangeFiles';
import { publicTables } from './publicTables';

const id = /^CN:EM:(\d{6}):(\d{8}):([A-Za-z0-9_-]{1,64})$/;
const compact = (d: string) => d.replaceAll('-', '');
const fundPage = (code: string) => 'https://fundf10.eastmoney.com/jjgg_' + code + '_3.html';

function reportPeriod(title: string) {
  const period = /(\d{4})年(?:度|年度|第?([1234一二三四])季(?:度)?|半年度?|中期)报告/.exec(
    title.replace(/\s/g, '')
  );
  if (!period || /摘要|提示性/.test(title)) return;
  const quarter = period[2];
  const interim = /半年|中期/.test(period[0]);
  const end = quarter
    ? ['03-31', '06-30', '09-30', '12-31']['1234一二三四'.indexOf(quarter) % 4]
    : interim
      ? '06-30'
      : '12-31';
  return {
    periodEnd: period[1] + '-' + end,
    form: quarter ? 'quarterly' : interim ? 'interim' : 'annual',
  };
}

async function announcements(client: NodeHttpClient, code: string) {
  const out: HoldingFiling[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 50; page++) {
    const params = new URLSearchParams({
      fundcode: code,
      pageIndex: String(page),
      pageSize: '100',
      type: '3',
    });
    const body = await client.get<{ Data: Raw[]; TotalCount?: number }>(
      'https://api.fund.eastmoney.com/f10/JJGG?' + params,
      {
        provider: 'eastmoney',
        responseType: 'json',
        hostFallback: false,
        headers: { Referer: fundPage(code) },
      }
    );
    valid(Array.isArray(body?.Data), 'Missing fund reports');
    for (const r of body.Data) {
      const nativeId = String(r.ID ?? '');
      const title = str(r.TITLE);
      valid(
        title &&
          /^[\w-]{1,64}$/.test(nativeId) &&
          (!r.FCODE || r.FCODE === code) &&
          !seen.has(nativeId),
        'Invalid fund announcement'
      );
      seen.add(nativeId);
      const period = reportPeriod(title);
      if (!period) continue;
      const publishedDate = day(r.PUBLISHDATEDesc ?? r.PUBLISHDATE ?? r.PUBLISHDATETIME);
      valid(publishedDate && publishedDate >= period.periodEnd, 'Invalid disclosure date');
      out.push({
        ...period,
        publishedDate,
        nativeId,
        holderId: 'CN:FUND:' + code,
        holderType: 'fund',
        filingId: ['CN', 'EM', code, compact(period.periodEnd), nativeId].join(':'),
        scope: period.form === 'quarterly' ? 'top10' : 'unknown',
        amendment: /修订|更正|更新/.test(title) ? 'unknown' : undefined,
        url: fundPage(code),
      });
    }
    if (body.TotalCount != null ? seen.size === Number(body.TotalCount) : body.Data.length < 100)
      return out;
    valid(body.Data.length, 'Incomplete fund report listing');
  }
  valid(false, 'Fund report pagination limit exceeded');
}

// Extract just the JSON string. The enclosing JS object uses unquoted keys.
function positions(raw: string, filing: HoldingFiling): HoldingPosition[] {
  const encoded = /(?:^|[,{])\s*["']?content["']?\s*:\s*("(?:[^"\\]|\\.)*")/.exec(raw);
  valid(encoded, 'Invalid portfolio envelope');
  const tables = publicTables(JSON.parse(encoded[1])).filter((t) =>
    t.heading.includes(filing.periodEnd)
  );
  valid(tables.length === 1, 'Fund report period unavailable or ambiguous');
  const [header, ...rows] = tables[0].rows;
  const cols = header?.map((s) => s.replace(/\s/g, ''));
  const security = cols?.indexOf('股票代码'),
    name = cols?.indexOf('股票名称'),
    weight = cols?.findIndex((c) => c.includes('占净值'));
  const qty = cols?.findIndex((c) => /持股数[（(]万?股[）)]/.test(c)),
    cap = cols?.findIndex((c) => /持仓市值[（(]万?元(?:人民币)?[）)]/.test(c));
  valid(
    security >= 0 && qty >= 0 && cap >= 0 && weight >= 0 && rows.length,
    'Invalid fund portfolio schema'
  );
  const used = new Set<string>();
  const scale = (s: string, index: number) => {
    const n = toNumberSafe(s?.replaceAll(',', ''));
    return n === null ? null : n * (cols[index].includes('万') ? 10000 : 1);
  };
  return (filing.scope === 'top10' ? rows.slice(0, 10) : rows).map((r, i) => {
    const code = r[security];
    valid(code && !used.has(code) && r.length === cols.length, 'Invalid or repeated fund holding');
    used.add(code);
    const asset = /^(?:[03468]\d{5}|92\d{4})$/.test(code) ? mainland(code) : undefined;
    const pct = toNumberSafe(r[weight].replace(/%$/, ''));
    valid(pct === null || (pct >= 0 && pct <= 100), 'Invalid fund NAV weight');
    return {
      filingId: filing.filingId,
      scope: filing.scope,
      periodEnd: filing.periodEnd,
      publishedDate: filing.publishedDate,
      nativeId: filing.nativeId,
      name: r[name],
      line: i + 1,
      security: asset ? { market: 'CN', exchange: asset.exchange, assetType: 'stock', code } : null,
      nativeSecurityId: asset?.symbol ?? code,
      securityClass: 'equity',
      quantity: scale(r[qty], qty),
      quantityUnit: 'SH',
      marketValue: scale(r[cap], cap),
      currency: 'CNY',
      weightPct: pct,
      weightBasis: 'fund_nav',
      mappingStatus: asset ? 'verified' : 'unmapped',
    };
  });
}

export function fundHoldings(client: NodeHttpClient) {
  const cache = getClientScopedCache<HoldingFiling[]>(client, 'em:fund-filings', {
    defaultTTL: 300000,
    maxSize: 64,
  });
  const list = (code: string) => cache.getOrFetch(code, () => announcements(client, code));
  return [
    adapter<HoldingFiling>(
      'eastmoney',
      'holdings.filings',
      ['periodEnd', 'filingId'],
      (q) => q.market === 'CN' && /^CN:FUND:\d{6}$/.test(q.holderId ?? ''),
      async (q) =>
        (await list(q.holderId!.split(':')[2])).filter(
          (f) => !q.periodEnd || q.periodEnd === f.periodEnd
        )
    ),
    adapter<HoldingPosition>(
      'eastmoney',
      'holdings.positions',
      ['quantity', 'marketValue', 'weightPct'],
      (q) => q.market === 'CN' && id.test(q.filingId ?? ''),
      async (q) => {
        const [, code, period] = id.exec(q.filingId!)!;
        const files = (await list(code)).filter((r) => compact(r.periodEnd) === period);
        const filing = files.find((r) => r.filingId === q.filingId);
        check(
          filing && !filing.amendment && files.filter((r) => r.form === filing.form).length === 1,
          'Fund portfolio version unavailable',
          'unsupported'
        );
        const params = new URLSearchParams({
          type: 'jjcc',
          code,
          topline: '10000',
          year: period.slice(0, 4),
          month: '',
        });
        const raw = await client.get<string>(
          'https://fundf10.eastmoney.com/FundArchivesDatas.aspx?' + params,
          {
            provider: 'eastmoney',
            hostFallback: false,
            headers: { Referer: 'https://fundf10.eastmoney.com/ccmx_' + code + '.html' },
          }
        );
        return positions(raw, filing);
      }
    ),
  ];
}
