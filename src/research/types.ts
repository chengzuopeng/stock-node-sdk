import type { MarketInput, MarketSymbol } from '../markets';
import type { IntegrityIssue } from '../integrity';

export interface ResearchPage {
  pageSize?: number;
  pageToken?: string;
}
export interface ResearchRange {
  startDate: string;
  endDate: string;
  asOf?: string;
}
export interface Evidence {
  id: string;
  provider: string;
  nativeId: string | null;
  url: string | null;
  publishedAt: string | null;
  publishedDate: string | null;
  sourceTimezone: string | null;
  timePrecision: 'instant' | 'date' | 'unknown';
  fetchedAt: string;
}
export interface ResearchCoverage {
  scope: 'security' | 'index' | 'filing' | 'sample' | 'market';
  start: string | null;
  end: string | null;
  cutoff: string | null;
  observed: number;
  expected: number | null;
  returned: number;
  partial: boolean;
  truncated: boolean;
  hasNext: boolean | null;
  issues: IntegrityIssue[];
  partitions?: Record<string, 'ok' | 'empty' | 'unsupported' | 'failed' | 'unmapped' | 'undisclosed'>;
}
export interface Referenced {
  evidenceIds: string[];
}
export interface ResearchList<T extends Referenced> {
  items: T[];
  coverage: ResearchCoverage;
  evidence: Evidence[];
  nextPageToken: string | null;
}
export interface ResearchItem<T extends Referenced> {
  item: T | null;
  coverage: ResearchCoverage;
  evidence: Evidence[];
}
export interface Publication {
  nativeId?: string;
  url?: string | null;
  publishedAt?: string | null;
  publishedDate?: string | null;
  sourceTimezone?: string;
}
export type CompanySection = 'identity' | 'business' | 'industry' | 'management';
export interface CompanyOptions {
  sections?: CompanySection[];
  language?: string;
  managementLimit?: number;
}
export interface CompanyData {
  issuerId?: string;
  legalName?: string;
  shortName?: string;
  aliases?: string[];
  listingDate?: string;
  listingStatus?: string;
  tradingCurrency?: string;
  website?: string;
  description?: string;
  mainBusiness?: string;
  fiscalYearEnd?: string;
  reportingCurrency?: string;
  updatedOn?: string;
  actualLanguage?: string;
  industry?: Array<{
    scheme: string;
    name: string;
    code?: string;
    version?: string;
    effectiveDate?: string;
    level?: number;
  }>;
  management?: Array<{
    name: string;
    role: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    disclosedOn?: string;
  }>;
}
export interface CompanyProfile extends CompanyData, Referenced {
  security: MarketSymbol;
  fieldEvidence: Record<string, string[]>;
  conflicts: string[];
}
export const metricFields = [
  'revenue',
  'netIncome',
  'netIncomeToParent',
  'operatingCashFlow',
  'fcf',
  'roicPct',
  'debtToAssetsPct',
  'cashConversion',
] as const;
export type MetricField = (typeof metricFields)[number];
export type MetricPeriod = 'annual' | 'ttm' | 'half' | 'quarter';
export interface MetricsOptions {
  period?: MetricPeriod;
  asOf?: string;
  limit?: number;
  fields?: MetricField[];
}
export type FactName =
  | 'revenue'
  | 'operatingProfit'
  | 'ebit'
  | 'interestExpense'
  | 'profitBeforeTax'
  | 'taxExpense'
  | 'netIncome'
  | 'netIncomeToParent'
  | 'operatingCashFlow'
  | 'capexCashOut'
  | 'assets'
  | 'liabilities'
  | 'equity'
  | 'equityToParent'
  | 'interestBearingDebt'
  | 'cashAndEquivalents'
  | 'sharesOutstanding';
/** One consolidated reporting interval, in unscaled units of the reporting currency. */
export interface FinancialFacts extends Publication {
  periodStart: string | null;
  periodEnd: string;
  currency: string;
  values: Partial<Record<FactName, number | null>>;
  basis?: string;
  financialSector?: boolean;
  concepts?: Partial<Record<FactName, string>>;
  revision?: string;
}
export type FinancialMetrics = Referenced &
  Partial<Record<MetricField, number | null>> & {
    period: MetricPeriod;
    periodStart: string;
    periodEnd: string;
    publishedDate: string | null;
    currency: string;
    formulaVersion: string;
    reasons: Partial<Record<MetricField, string>>;
    fieldEvidence: Partial<Record<MetricField, string[]>>;
  };
export const valuationFields = ['peTTM', 'pb', 'psTTM', 'marketCap'] as const;
export type ValuationField = (typeof valuationFields)[number];
export interface ValuationOptions extends ResearchPage, ResearchRange {
  fields?: ValuationField[];
  basis?: 'auto' | 'provider' | 'derived';
  frequency?: 'daily' | 'monthly';
}
export interface PercentileOptions extends Partial<Omit<ValuationOptions, keyof ResearchPage>> {
  years?: 1 | 3 | 5 | 10;
  minSamples?: number;
  allowPartialWindow?: boolean;
}
export interface ValuationRow extends Publication, Partial<Record<ValuationField, number | null>> {
  tradeDate: string;
  currency: string;
  financialPeriodEnd?: string | null;
  knownAt?: string | null;
  priceBasis?: string;
}
export interface ValuationPoint extends ValuationRow, Referenced {
  method: 'provider' | 'derived';
  reasons: Partial<Record<ValuationField, string>>;
}
export interface ValuationPercentile extends Referenced {
  field: ValuationField;
  value: number | null;
  valueDate: string | null;
  percentilePct: number | null;
  validCount: number;
  windowStart: string;
  windowEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  coverageRatio: number | null;
  excludedByReason: Record<string, number>;
  method: string;
  formulaVersion: string;
  reason: string | null;
}
export const eventKinds = ['earnings', 'dividend', 'unlock', 'suspension', 'resumption'] as const;
export type EventKind = (typeof eventKinds)[number];
export interface EventsOptions extends ResearchRange, ResearchPage {
  symbols: MarketInput[];
  kinds?: EventKind[];
  dateRole?: 'occurrence' | 'announcement' | 'record' | 'payment';
  includeEstimated?: boolean;
  includeCancelled?: boolean;
}
export interface EventRecord extends Publication {
  eventId: string;
  kind: EventKind;
  status: 'estimated' | 'confirmed' | 'occurred' | 'cancelled';
  effectiveDate: string | null;
  announcementDate?: string | null;
  recordDate?: string | null;
  paymentDate?: string | null;
  periodEnd?: string | null;
  revisionId?: string;
  supersedes?: string;
  cashPerShare?: number | null;
  currency?: string | null;
  shares?: number | null;
  time?: string | null;
  ratioPct?: number | null;
}
export interface CompanyEvent extends EventRecord, Referenced {
  date: string;
  security: MarketSymbol;
}
export interface IndexListOptions extends ResearchPage {
  market: string;
  family?: string;
  query?: string;
}
export interface ConstituentOptions extends ResearchPage {
  on?: string;
  asOf?: string;
  match?: 'exact' | 'previous';
  weights?: 'omit' | 'optional' | 'required';
  maxLagDays?: number;
}
export interface IndexChangeOptions extends ResearchPage, ResearchRange {
  mode?: 'announced' | 'observed';
}
export interface IndexEntry extends Publication {
  indexId: string;
  name: string;
  market: string;
  administrator: string;
  currency: string;
  returnType: string;
  aliases: string[];
  availableFrom?: string;
}
export interface IndexMember {
  security: MarketSymbol | null;
  nativeSecurityId: string;
  weightPct: number | null;
  weightDate?: string | null;
  includedOn?: string;
  excludedOn?: string;
}
export interface IndexSnapshot extends Publication {
  indexId: string;
  snapshotDate: string;
  members: IndexMember[];
  complete: boolean;
  expectedCount?: number;
  totalWeightPct?: number;
}
export interface IndexChange extends Publication {
  indexId: string;
  effectiveDate: string | null;
  added: string[];
  removed: string[];
  reason?: string;
  from?: string;
  to?: string;
  status?: 'planned' | 'effective' | 'cancelled';
}
export interface FilingsOptions extends ResearchRange, ResearchPage {
  form?: string;
}
export interface PositionsOptions extends ResearchPage {
  securityClass?: string;
}
export interface BySecurityOptions extends ResearchPage {
  periodEnd: string;
  holderIds: string[];
  asOf?: string;
}
export interface HoldingFiling extends Publication {
  filingId: string;
  holderId: string;
  holderType: 'fund' | 'manager' | 'participant';
  form: string;
  periodEnd: string;
  version?: number;
  scope: 'top10' | 'full' | 'participant' | '13F' | 'notice' | 'unknown';
  amendment?: 'restatement' | 'additional' | 'unknown';
}
export interface HoldingPosition extends Publication {
  /** Scope of the reporting source, when known. */
  scope?: HoldingFiling['scope'];
  periodEnd?: string;
  confidential?: boolean;
  filingId: string;
  security: MarketSymbol | null;
  nativeSecurityId: string;
  securityClass: string;
  name?: string;
  quantity: number | null;
  quantityUnit: string;
  marketValue: number | null;
  currency: string;
  weightPct: number | null;
  weightBasis: string | null;
  mappingStatus: 'verified' | 'unmapped';
  direction?: string;
  rawValue?: string;
  valueUnit?: 'USD' | 'USD_thousands' | 'unknown';
  discretion?: string;
  otherManager?: string;
  line?: number;
}
export const newsKinds = [
  'earnings',
  'dividend',
  'merger',
  'regulatory',
  'repurchase',
  'suspension',
  'resumption',
  'other',
] as const;
export type StockNewsKind = (typeof newsKinds)[number];
export interface StockNewsOptions {
  startDate?: string;
  endDate?: string;
  language?: string;
  kinds?: StockNewsKind[];
  mode?: 'merge' | 'fallback';
  includeAnnouncements?: boolean;
  limit?: number;
  pageToken?: string;
}
export interface NewsRecord extends Publication {
  title: string;
  publisher: string;
  language: string;
  summary?: string;
  updatedAt?: string;
  supersedes?: string;
  relatedSecurities: MarketSymbol[];
  kind?: StockNewsKind;
  contentType?: 'article' | 'announcement';
  eventKey?: string;
}
export interface StockNewsItem extends NewsRecord, Referenced {
  id: string;
  clusterId: string | null;
  kind: StockNewsKind;
}
export interface ResearchInput {
  market: string;
  security?: MarketSymbol;
  section?: CompanySection;
  kind?: EventKind;
  indexId?: string;
  filingId?: string;
  holderId?: string;
  startDate?: string;
  endDate?: string;
  asOf?: string;
  language?: string;
  on?: string;
  weights?: ConstituentOptions['weights'];
  match?: ConstituentOptions['match'];
  maxLagDays?: number;
  fields?: readonly string[];
  periodEnd?: string;
  dateRole?: EventsOptions['dateRole'];
  includeEstimated?: boolean;
  limit?: number;
  mode?: string;
}
/** A verified interval, never a projection of today's share count. */
export interface HistoricalShares extends Publication {
  from: string;
  to: string;
  shares: number;
  scope: 'single_class' | 'unknown';
  fx?: Publication & { base: string; quote: string; date: string; rate: number };
}
