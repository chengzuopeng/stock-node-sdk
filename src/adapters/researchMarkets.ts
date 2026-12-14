import { toNumberSafe } from '../core';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { TushareClient } from './tushareClient';
import { adapter, day, str, type ProfileData, type Raw } from './research';
import { cnCode } from './researchEvents';
import { fetchIndexWeights, parseEquity } from './tushare';
import { valid, localDate } from '../research/common';
import type {
  IndexEntry,
  IndexChange,
  IndexSnapshot,
  NewsRecord,
  ValuationRow,
  ResearchInput,
} from '../research/types';

const catalogue: IndexEntry[] = [
  {
    indexId: 'CN:CSI:000300',
    name: '沪深300',
    market: 'CN',
    administrator: '中证指数',
    currency: 'CNY',
    returnType: 'price',
    aliases: ['CSI 300', '000300.SH'],
  },
  {
    indexId: 'CN:CSI:000905',
    name: '中证500',
    market: 'CN',
    administrator: '中证指数',
    currency: 'CNY',
    returnType: 'price',
    aliases: ['CSI 500', '000905.SH'],
  },
  {
    indexId: 'HK:HSI:HSI',
    name: '恒生指数',
    market: 'HK',
    administrator: 'Hang Seng Indexes',
    currency: 'HKD',
    returnType: 'price',
    aliases: ['Hang Seng Index'],
  },
  {
    indexId: 'US:SPDJI:SPX',
    name: 'S&P 500',
    market: 'US',
    administrator: 'S&P Dow Jones Indices',
    currency: 'USD',
    returnType: 'price',
    aliases: ['^GSPC', '标普500'],
  },
];
export const directory = adapter(
  'builtin',
  'indices.list',
  ['indexId', 'market', 'aliases'],
  (q) => catalogue.some((s) => s.market === q.market),
  async (q) =>
    catalogue.filter((s) => s.market === q.market).map((s) => ({ ...s, nativeId: s.indexId })),
  100
);
export function tushareResearch(api: TushareClient) {
  return [
    adapter<ProfileData>(
      'tushare',
      'company.profile',
      ['identity', 'industry', 'business', 'management'],
      (q) => q.market === 'CN',
      async (q) => {
        const ts_code = cnCode(q.security!);
        if (q.section === 'identity' || q.section === 'industry') {
          const rows = await api.query('stock_basic', { ts_code }, [
            'ts_code',
            'name',
            'fullname',
            'industry',
            'list_date',
            'list_status',
            'curr_type',
          ]);
          return rows
            .filter((r) => r.ts_code === ts_code)
            .map((r) => ({
              nativeId: ts_code,
              shortName: str(r.name),
              legalName: str(r.fullname),
              industry: str(r.industry) ? [{ scheme: 'Tushare', name: str(r.industry)! }] : undefined,
              listingDate: day(r.list_date) ?? undefined,
              listingStatus: str(r.list_status),
              tradingCurrency: str(r.curr_type),
            }));
        }
        if (q.section === 'management') {
          const rows = await api.query('stk_managers', { ts_code }, [
            'ts_code',
            'ann_date',
            'name',
            'title',
            'begin_date',
            'end_date',
          ]);
          const management = rows
            .filter((r) => r.ts_code === ts_code && r.name && r.title)
            .map((r) => ({
              name: String(r.name),
              role: String(r.title),
              startDate: day(r.begin_date) ?? undefined,
              endDate: day(r.end_date) ?? undefined,
              disclosedOn: day(r.ann_date) ?? undefined,
            }));
          return [{ nativeId: ts_code, management }];
        }
        const rows = await api.query('stock_company', { ts_code }, [
          'ts_code',
          'introduction',
          'main_business',
        ]);
        return rows
          .filter((r) => r.ts_code === ts_code)
          .map((r) => ({
            nativeId: ts_code,
            description: str(r.introduction),
            mainBusiness: str(r.main_business),
            actualLanguage: 'zh',
          }));
      },
      5
    ),
    adapter<ValuationRow>(
      'tushare',
      'valuation.history',
      ['peTTM', 'pb', 'psTTM', 'marketCap'],
      (q) => q.market === 'CN' && !q.asOf,
      async (q) => {
        const ts_code = cnCode(q.security!),
          start_date = q.startDate!.replaceAll('-', ''),
          end_date = q.endDate!.replaceAll('-', '');
        const rows = await api.query('daily_basic', { ts_code, start_date, end_date }, [
          'ts_code',
          'trade_date',
          'pe_ttm',
          'pb',
          'ps_ttm',
          'total_mv',
        ]);
        return rows.map((r) => {
          const tradeDate = day(r.trade_date),
            cap = toNumberSafe(r.total_mv);
          valid(r.ts_code === ts_code && tradeDate, 'Unexpected daily_basic symbol or date');
          return {
            nativeId: ts_code + ':daily_basic',
            tradeDate,
            currency: 'CNY',
            marketCap: cap === null ? null : cap * 10000,
            peTTM: toNumberSafe(r.pe_ttm),
            pb: toNumberSafe(r.pb),
            psTTM: toNumberSafe(r.ps_ttm),
          };
        });
      }
    ),
    adapter<IndexEntry>(
      'tushare',
      'indices.list',
      ['indexId', 'administrator', 'aliases'],
      (q) => q.market === 'CN',
      async () => {
        const data = await api.query('index_basic', { market: 'CSI' }, [
          'ts_code',
          'name',
          'publisher',
          'base_date',
        ]);
        valid(data.length, 'No Tushare CSI directory');
        return data.map((r) => {
          const code = str(r.ts_code),
            name = str(r.name);
          valid(code && /^[A-Z0-9]+\.(CSI|SH|SZ)$/.test(code) && name, 'Invalid CSI directory row');
          const indexId = 'CN:CSI:' + code.split('.')[0],
            known = catalogue.find((e) => e.indexId === indexId);
          return {
            indexId,
            name,
            market: 'CN',
            nativeId: code,
            administrator: str(r.publisher) ?? '中证指数',
            currency: known?.currency ?? 'CNY',
            returnType: known?.returnType ?? 'unknown',
            aliases: [...new Set([code, ...(known?.aliases ?? [])])],
          };
        });
      }
    ),
    adapter<IndexSnapshot>(
      'tushare',
      'indices.constituents',
      ['security', 'weightPct'],
      (q) => q.market === 'CN' && /^CN:CSI:(000300|000905)$/.test(q.indexId ?? '') && !q.asOf,
      async (q) => {
        const code = q.indexId!.split(':')[2],
          index = code + '.SH',
          expectedCount = code === '000300' ? 300 : 500;
        const rows = await fetchIndexWeights(api, index, {
          startDate: q.startDate!,
          endDate: q.endDate!,
        });
        const snapshots = new Map<string, IndexSnapshot>();
        for (const r of rows) {
          const s = parseEquity(r.symbol)!;
          const snap: IndexSnapshot = snapshots.get(r.tradeDate) ?? {
            indexId: q.indexId!,
            snapshotDate: r.tradeDate,
            members: [],
            complete: false,
            totalWeightPct: 100,
            expectedCount,
            nativeId: index + ':' + r.tradeDate,
          };
          snap.members.push({
            security: { code: s.code, market: 'CN', exchange: s.exchange, assetType: 'stock' },
            nativeSecurityId: r.symbol,
            weightPct: r.weight,
            weightDate: r.tradeDate,
          });
          snap.complete = snap.members.length === expectedCount;
          snapshots.set(r.tradeDate, snap);
        }
        return [...snapshots.values()];
      }
    ),
  ];
}
export function fmpResearch(client: NodeHttpClient, key: string) {
  const get = async (path: string, params: Record<string, string> = {}) => {
    const url = 'https://financialmodelingprep.com/stable/' + path + '?' + new URLSearchParams(params);
    const rows = await client.getWithQueryCredential<Raw[]>(url, 'apikey', key, {
      provider: 'fmp',
      responseType: 'json',
    });
    valid(Array.isArray(rows), 'FMP response is not a table');
    return rows;
  };
  const supports = (q: ResearchInput) => ['US', 'HK'].includes(q.market);
  const ticker = (q: ResearchInput) =>
    q.market === 'HK' ? q.security!.code.replace(/^0(?=\d{4}$)/, '') + '.HK' : q.security!.code;
  return [
    adapter<ProfileData>(
      'fmp',
      'company.profile',
      ['identity', 'industry', 'business', 'management'],
      supports,
      async (q) => {
        const symbol = ticker(q);
        if (q.section === 'management') {
          const rows = await get('key-executives', { symbol });
          return [
            {
              nativeId: symbol,
              management: rows
                .filter((r) => r.name && r.title)
                .map((r) => ({ name: String(r.name), role: String(r.title) })),
            },
          ];
        }
        const rows = await get('profile', { symbol });
        return rows
          .filter((r) => r.symbol === symbol)
          .map((r) => ({
            nativeId: symbol,
            legalName: str(r.companyName),
            description: str(r.description),
            website: str(r.website),
            tradingCurrency: str(r.currency),
            industry: r.industry ? [{ scheme: 'FMP', name: String(r.industry) }] : undefined,
            actualLanguage: 'en',
          }));
      },
      30
    ),
    adapter<ValuationRow>(
      'fmp',
      'valuation.history',
      ['marketCap'],
      (q) => q.market === 'US' && !q.asOf && (!q.fields?.length || q.fields.includes('marketCap')),
      async (q) => {
        const symbol = ticker(q),
          rows = await get('historical-market-capitalization', {
            symbol,
            from: q.startDate!,
            to: q.endDate!,
            limit: '5000',
          });
        return rows.map((r) => {
          const tradeDate = day(r.date);
          valid(tradeDate && r.symbol === symbol, 'Invalid FMP daily market cap');
          return { nativeId: symbol, tradeDate, currency: 'USD', marketCap: toNumberSafe(r.marketCap) };
        });
      }
    ),
    adapter<NewsRecord>('fmp', 'news.stock', ['title', 'url', 'publisher'], supports, async (q) => {
      const symbol = ticker(q),
        rows = await get('news/stock', {
          symbols: symbol,
          from: q.startDate!,
          to: q.endDate!,
          limit: '250',
        });
      return rows
        .filter((r) => r.symbol === symbol && str(r.title) && day(r.publishedDate))
        .map((r) => ({
          title: String(r.title),
          publisher: str(r.publisher) ?? str(r.site) ?? 'unknown',
          url: str(r.url),
          publishedDate: day(r.publishedDate),
          sourceTimezone: 'America/New_York',
          language: str(r.language) ?? 'und',
          relatedSecurities: [q.security!],
        }));
    }),
    adapter<IndexChange>(
      'fmp',
      'indices.changes',
      ['added', 'removed', 'effectiveDate'],
      (q) => q.indexId === 'US:SPDJI:SPX' && !q.asOf,
      async (q) => {
        const rows = await get('historical-sp500-constituent');
        return rows.flatMap((r) => {
          const d = day(r.date),
            add = str(r.symbol),
            remove = str(r.removedTicker);
          if (!d || (!add && !remove)) return [];
          return [
            {
              indexId: q.indexId!,
              nativeId: [d, add, remove].join(':'),
              effectiveDate: d,
              added: add ? [add] : [],
              removed: remove ? [remove] : [],
              reason: str(r.reason),
            },
          ];
        });
      }
    ),
    adapter<IndexSnapshot>(
      'fmp',
      'indices.constituents',
      ['security'],
      (q) =>
        q.indexId === 'US:SPDJI:SPX' &&
        !q.on &&
        !q.asOf &&
        q.mode !== 'observed' &&
        q.weights !== 'required',
      async (q) => {
        const rows = await get('sp500-constituent');
        valid(
          rows.every((r) => str(r.symbol)),
          'Invalid FMP member'
        );
        return [
          {
            indexId: q.indexId!,
            nativeId: 'sp500-constituent',
            snapshotDate: localDate('America/New_York'),
            complete: rows.length >= 500,
            members: rows.map((r) => ({
              security: { code: String(r.symbol), exchange: 'US', market: 'US', assetType: 'stock' },
              nativeSecurityId: String(r.symbol),
              weightPct: null,
              includedOn: day(r.dateFirstAdded) ?? undefined,
            })),
          },
        ];
      }
    ),
  ];
}
