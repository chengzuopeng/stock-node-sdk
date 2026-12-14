import { toNumberSafe, getClientScopedCache } from '../core';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { eastmoney } from '../providers';
import { isoDate } from '../dateRange';
import { valid, previous } from '../research/common';
import { fetchEastmoneyF10 } from './eastmoneyF10';
import type {
  HistoricalShares,
  ValuationRow,
  CompanyData,
  Publication,
  ResearchInput,
  FactName,
  FinancialFacts,
} from '../research/types';
import { resolveSecCompany } from './secCompany';
import { reportingCurrency } from './financialCurrency';

export type Raw = Record<string, unknown>;
export const str = (a: unknown) =>
  typeof a === 'string' && a.trim() && a.trim() !== '-' ? a.trim() : undefined;
export const day = (value: unknown) => isoDate(String(value).slice(0, 10));
export function adapter<T>(
  provider: string,
  capability: string,
  fields: string[],
  supports: (q: ResearchInput) => boolean,
  fetch: (q: ResearchInput) => Promise<T[]>,
  priority = 10
): SourceAdapter<ResearchInput, T[]> {
  return {
    id: provider + ':' + capability,
    provider,
    capability,
    priority,
    supports,
    fetch,
    providedFields: new Set(fields),
  };
}
export async function emRows(
  client: NodeHttpClient,
  reportName: string,
  code: string,
  extra = '',
  sortColumns = 'REPORT_DATE'
) {
  const result = await eastmoney.fetchDatacenter(
    client,
    {
      reportName,
      strictPages: true,
      filter: '(SECURITY_CODE="' + code + '")' + extra,
      sortColumns,
      sortTypes: '-1',
      pageSize: 500,
      concurrency: 2,
      maxPages: 10,
    },
    (r) => r
  );
  valid(result.total <= result.data.length, 'Incomplete ' + reportName);
  return result.data;
}
export function secGet<T>(client: NodeHttpClient, path: string) {
  return client.get<T>('https://data.sec.gov/' + path, {
    provider: 'sec',
    hostFallback: false,
    responseType: 'json',
    headers: { 'User-Agent': client.secUserAgent },
  });
}
const secTags: Partial<Record<FactName, string[]>> = {
  revenue: [
    'Revenue',
    'Revenues',
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'SalesRevenueNet',
  ],
  operatingProfit: ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'],
  interestExpense: ['InterestExpense'],
  profitBeforeTax: [
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
    'ProfitLossBeforeTax',
  ],
  taxExpense: ['IncomeTaxExpenseBenefit', 'IncomeTaxExpenseContinuingOperations'],
  netIncome: ['ProfitLoss'],
  netIncomeToParent: ['NetIncomeLoss', 'ProfitLossAttributableToOwnersOfParent'],
  operatingCashFlow: [
    'NetCashProvidedByUsedInOperatingActivities',
    'CashFlowsFromUsedInOperatingActivities',
  ],
  capexCashOut: [
    'PaymentsToAcquireProductiveAssets',
    'PaymentsToAcquirePropertyPlantAndEquipmentAndIntangibleAssets',
  ],
  assets: ['Assets'],
  liabilities: ['Liabilities'],
  equity: ['StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'Equity'],
  equityToParent: ['StockholdersEquity', 'EquityAttributableToOwnersOfParent'],
  cashAndEquivalents: ['CashAndCashEquivalentsAtCarryingValue', 'CashAndCashEquivalents'],
  interestBearingDebt: ['DebtAndFinanceLeaseObligations', 'LongTermDebtAndShortTermBorrowings'],
};
type SecValue = { start?: string; end: string; accn: string; filed: string; form: string; val: number };
type SecTaxonomy = Record<string, { units?: Record<string, SecValue[]> }>;
/** Keep concurrent FY, YTD, instant and single-quarter contexts independently. */
export async function secFacts(client: NodeHttpClient, q: ResearchInput) {
  const issuer = await resolveSecCompany(client, q.security!.code);
  const path = 'api/xbrl/companyfacts/CIK' + issuer.cik10 + '.json';
  const cache = getClientScopedCache<{ cik: string; facts: Record<string, SecTaxonomy> }>(
    client,
    'sec:company-facts',
    { defaultTTL: 3600000, maxSize: 16 }
  );
  const raw = await cache.getOrFetch(issuer.cik10, async () => {
    const result = await secGet<{ cik: string; facts: Record<string, SecTaxonomy> }>(client, path);
    valid(String(result?.cik) === issuer.cikNum && result?.facts, 'Missing or mismatched SEC facts');
    return result;
  });
  valid(raw.facts['us-gaap'] || raw.facts['ifrs-full'], 'No supported SEC taxonomy');
  const values = new Map<string, FinancialFacts>();
  for (const taxonomy of ['us-gaap', 'ifrs-full']) {
    const tags = raw.facts[taxonomy] ?? {};
    for (const [field, candidates] of Object.entries(secTags) as [FactName, string[]][]) {
      for (const tag of candidates)
        for (const [currency, rows] of Object.entries(tags[tag]?.units ?? {})) {
          if (!/^[A-Z]{3}$/.test(currency)) continue;
          for (const row of rows) {
            if (
              !/^(10-[KQ]|20-F|40-F)(\/A)?$/.test(row.form) ||
              !row.accn ||
              !isoDate(row.filed) ||
              !isoDate(row.end) ||
              (row.start && !isoDate(row.start)) ||
              !Number.isFinite(row.val)
            )
              continue;
            const key = [row.accn, taxonomy, row.start, row.end, currency].join('|');
            const f: FinancialFacts = values.get(key) ?? {
              nativeId: row.accn,
              periodStart: row.start ?? null,
              periodEnd: row.end,
              currency,
              values: {},
              basis: taxonomy,
              concepts: {},
              publishedDate: row.filed,
              sourceTimezone: 'America/New_York',
              url: 'https://data.sec.gov/' + path,
            };
            f.values[field] ??= row.val;
            f.concepts![field] ??= tag;
            values.set(key, f);
          }
        }
    }
  }
  return [...values.values()];
}

const cnNames: Partial<Record<FactName, string>> = {
  revenue: 'TOTAL_OPERATE_INCOME',
  netIncomeToParent: 'PARENT_NETPROFIT',
  netIncome: 'NETPROFIT',
  profitBeforeTax: 'TOTAL_PROFIT',
  taxExpense: 'INCOME_TAX',
  operatingProfit: 'OPERATE_PROFIT',
  operatingCashFlow: 'NETCASH_OPERATE',
  capexCashOut: 'CONSTRUCT_LONG_ASSET',
  assets: 'TOTAL_ASSETS',
  liabilities: 'TOTAL_LIABILITIES',
  equity: 'TOTAL_EQUITY',
  equityToParent: 'TOTAL_PARENT_EQUITY',
};
const hkNames: Record<string, FactName> = {
  营业额: 'revenue',
  营业收入: 'revenue',
  收入: 'revenue',
  股东应占溢利: 'netIncomeToParent',
  除税后溢利: 'netIncome',
  除税前溢利: 'profitBeforeTax',
  经营活动所得现金流量净额: 'operatingCashFlow',
  经营活动产生的现金流量净额: 'operatingCashFlow',
  总资产: 'assets',
  总负债: 'liabilities',
  总权益: 'equity',
  股东权益: 'equityToParent',
};
async function emFacts(client: NodeHttpClient, q: ResearchInput) {
  const security = q.security!,
    cn = q.market === 'CN',
    out = new Map<string, FinancialFacts>();
  for (const name of ['INCOME', 'CASHFLOW', 'BALANCE']) {
    const report = cn ? 'RPT_DMSK_FN_' + name : 'RPT_HKF10_FN_' + name + '_PC';
    const rows = await emRows(client, report, security.code);
    for (const r of rows) {
      const end = day(r.REPORT_DATE),
        currency = cn ? 'CNY' : (reportingCurrency(r.CURRENCY_ABBR) ?? reportingCurrency(r.CURRENCY));
      if (!end || !currency || String(r.SECURITY_CODE ?? security.code) !== security.code) continue;
      const instant = name === 'BALANCE',
        label = String(r.REPORT_TYPE ?? '');
      const months = /中期|半年/.test(label) ? 6 : /年报|年度/.test(label) ? 12 : 0;
      const start =
        day(r.REPORT_START_DATE) ??
        (cn
          ? end.slice(0, 4) + '-01-01'
          : months
            ? new Date(Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - months, 1))
                .toISOString()
                .slice(0, 10)
            : null);
      if (!instant && (!start || label.includes('单季'))) continue;
      const notice = day(r.NOTICE_DATE),
        updated = day(r.UPDATE_DATE);
      // A last-revision feed cannot reconstruct a replaced statement before its update.
      if (q.asOf && (!notice || !updated || updated > q.asOf || notice > q.asOf)) continue;
      const publicDate = updated && notice && updated > notice ? updated : notice;
      const id = [report, security.code, end, publicDate].join(':');
      const f: FinancialFacts = out.get(id) ?? {
        nativeId: id,
        periodEnd: end,
        periodStart: instant ? null : start,
        currency,
        values: {},
        concepts: {},
        publishedDate: publicDate,
      };
      function add(key: FactName, concept: string, v: unknown) {
        const n = toNumberSafe(v);
        if (n !== null) {
          f.values[key] = n;
          f.concepts![key] = concept;
        }
      }
      if (cn) {
        for (const [key, concept] of Object.entries(cnNames)) add(key as FactName, concept, r[concept]);
      } else {
        const concept = String(r.STD_ITEM_NAME);
        if (Object.hasOwn(hkNames, concept)) add(hkNames[concept], concept, r.AMOUNT);
      }
      if (Object.keys(f.values).length) out.set(id, f);
    }
  }
  if (q.asOf) valid(out.size, 'No verifiable Eastmoney statement versions for cutoff');
  return [...out.values()];
}
export type ProfileData = CompanyData & Publication;
export function companyAdapters(client: NodeHttpClient) {
  const cache = getClientScopedCache<ProfileData>(client, 'research:profile', {
    defaultTTL: 86400000,
    maxSize: 256,
  });
  return [
    adapter<HistoricalShares>(
      'eastmoney',
      'valuation.shares',
      ['shares', 'from', 'to'],
      (q) => q.market === 'CN',
      async (q) => {
        const s = q.security!,
          symbol = s.code + '.' + (s.exchange === 'SSE' ? 'SH' : s.exchange === 'SZSE' ? 'SZ' : 'BJ');
        const rows = await fetchEastmoneyF10(client, {
          reportName: 'RPT_F10_EH_EQUITY',
          columns: 'ALL',
          filter: '(SECUCODE="' + symbol + '")',
          sortTypes: '-1',
          sortColumns: 'END_DATE',
          source: 'HSF10',
        });
        const ordered = rows
          .filter((r) => r.SECUCODE === symbol && day(r.END_DATE))
          .sort((a, b) => day(b.END_DATE)!.localeCompare(day(a.END_DATE)!));
        valid(
          new Set(ordered.map((r) => day(r.END_DATE))).size === ordered.length,
          'Conflicting capital changes'
        );
        return ordered.flatMap((r, i): HistoricalShares[] => {
          const from = day(r.END_DATE)!,
            to = i ? previous(day(ordered[i - 1].END_DATE)!) : q.endDate!;
          if (to < q.startDate! || from > q.endDate!) return [];
          const shares = toNumberSafe(r.TOTAL_SHARES),
            a = toNumberSafe(r.TOTAL_A_SHARES);
          // Do not extrapolate an undated balance or value A/H issuers at one price.
          const announced = day(r.NOTICE_DATE),
            updated = day(r.UPDATE_DATE);
          if (!shares || a !== shares || !announced || !updated) return [];
          return [
            {
              nativeId: symbol + ':' + from,
              scope: 'single_class',
              shares,
              from,
              to,
              publishedDate: announced > updated ? announced : updated,
            },
          ];
        });
      }
    ),
    adapter<ValuationRow>(
      'eastmoney',
      'valuation.history',
      ['peTTM', 'pb', 'psTTM', 'marketCap'],
      (q) => q.market === 'CN' && !q.asOf,
      async (q) => {
        const code = q.security!.code;
        const rows = await emRows(
          client,
          'RPT_VALUEANALYSIS_DET',
          code,
          `(TRADE_DATE>='${q.startDate}')(TRADE_DATE<='${q.endDate}')`,
          'TRADE_DATE'
        );
        return rows.map((r) => {
          const tradeDate = day(r.TRADE_DATE);
          valid(r.SECURITY_CODE === code && tradeDate, 'Invalid Eastmoney security valuation');
          const values = {
            peTTM: toNumberSafe(r.PE_TTM),
            pb: toNumberSafe(r.PB_MRQ),
            psTTM: toNumberSafe(r.PS_TTM),
            marketCap: toNumberSafe(r.TOTAL_MARKET_CAP),
          };
          valid(
            Object.values(values).some((x) => x !== null),
            'Unknown Eastmoney valuation schema'
          );
          return { nativeId: 'RPT_VALUEANALYSIS_DET:' + code, tradeDate, currency: 'CNY', ...values };
        });
      },
      20
    ),
    adapter<ProfileData>(
      'sec',
      'company.profile',
      ['identity', 'industry'],
      (q) => q.market === 'US' && (!q.section || ['identity', 'industry'].includes(q.section)),
      async (q) => {
        const code = q.security!.code;
        const data = await cache.getOrFetch('sec:' + code, async () => {
          const { cik10, title } = await resolveSecCompany(client, code);
          const path = 'submissions/CIK' + cik10 + '.json',
            s = await secGet<Raw>(client, path);
          valid(s && String(s.cik).padStart(10, '0') === cik10, 'SEC issuer mismatch');
          return {
            issuerId: 'SEC:' + cik10,
            legalName: str(s.name) ?? title,
            nativeId: cik10,
            url: 'https://data.sec.gov/' + path,
            actualLanguage: 'en',
            fiscalYearEnd: str(s.fiscalYearEnd),
            website: str(s.website),
            industry: str(s.sicDescription)
              ? [{ scheme: 'SIC', code: str(s.sic), name: str(s.sicDescription)! }]
              : undefined,
          };
        });
        return [data];
      }
    ),
    adapter<ProfileData>(
      'eastmoney',
      'company.profile',
      ['identity', 'industry', 'business'],
      (q) => ['CN', 'HK'].includes(q.market) && q.section !== 'management',
      async (q) => {
        const s = q.security!,
          hk = s.market === 'HK';
        const data = await cache.getOrFetch('em:' + q.market + ':' + s.code, async () => {
          const report = hk ? 'RPT_HKF10_ORG_BASICINFO' : 'RPT_F10_ORG_BASICINFO';
          const rows = await emRows(client, report, s.code, '', 'SECURITY_CODE');
          const r = rows.find((x) => x.SECURITY_CODE === s.code);
          valid(r, 'No matching Eastmoney company profile');
          const industry = str(r.EM2016) ?? str(r.INDUSTRY);
          return {
            nativeId: report + ':' + s.code,
            legalName: str(r.ORG_NAME) ?? str(r.ORG_NAME_CN),
            shortName: str(r.SECURITY_NAME_ABBR),
            listingDate: day(r.LISTING_DATE) ?? undefined,
            website: str(r.ORG_WEB),
            mainBusiness: str(r.MAIN_BUSINESS),
            description: str(r.ORG_PROFILE),
            actualLanguage: 'zh',
            industry: industry ? [{ scheme: 'Eastmoney', name: industry }] : undefined,
          };
        });
        return [data];
      }
    ),
    adapter(
      'sec',
      'financial.facts',
      Object.keys(secTags),
      (q) => q.market === 'US',
      (q) => secFacts(client, q)
    ),
    adapter(
      'eastmoney',
      'financial.facts',
      Object.keys(cnNames),
      (q) => q.market === 'CN' || (q.market === 'HK' && !q.asOf),
      (q) => emFacts(client, q),
      20
    ),
  ];
}
