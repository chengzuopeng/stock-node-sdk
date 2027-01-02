import type { StockAnnouncement } from './types';
import type { MarketTz } from './core';
import type { ProviderId } from './router';
import type { SupportedMarket } from './sdk/index';

/** Inclusive calendar query in market-local dates. */
export interface TradingSessionsOptions {
  market?: SupportedMarket;
  startDate: string;
  endDate?: string;
}

export type TradingSessionKind = 'regular' | 'half_day' | 'closed';

/** A regular trading period with wall-clock and UTC epoch times. */
export interface TradingSessionPeriod {
  open: string;
  close: string;
  openTimestamp: number;
  closeTimestamp: number;
}

/** Published cash-equity sessions for a single date. */
export interface TradingSession {
  market: SupportedMarket;
  date: string;
  tz: MarketTz;
  kind: TradingSessionKind;
  periods: TradingSessionPeriod[];
  source: ProviderId;
}

export type CnEquityExchange = 'SSE' | 'SZSE' | 'BSE';

/** Latest completed A-share snapshot. The requested Shanghai date must match every traded row. */
export interface CnDailySnapshotOptions {
  tradeDate: string;
  exchange?: CnEquityExchange;
  /** Include daily valuation and capitalisation (default true). */
  includeValuation?: boolean;
}

/** Unadjusted OHLC joined to valuation from the same date. Volume is in shares and amounts in CNY. */
export interface CnDailySnapshot {
  code: string;
  symbol: string;
  exchange: CnEquityExchange;
  tradeDate: string;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Previous close as reported, including an ex-rights adjustment when supplied. */
  prevClose: number | null;
  volume: number;
  amount: number;
  turnoverRate: number | null;
  peTtm: number | null;
  pb: number | null;
  totalMarketCap: number | null;
  circulatingMarketCap: number | null;
  currency: 'CNY';
  source: ProviderId;
}

export type SecurityStatus = 'listed' | 'delisted' | 'suspended';

/** A-share directory query. activeOn filters listing validity dates. */
export interface SecurityMasterOptions {
  exchange?: CnEquityExchange;
  activeOn?: string;
  status?: SecurityStatus;
}

export interface SecurityMasterEntry {
  code: string;
  symbol: string;
  exchange: CnEquityExchange;
  name: string;
  board: string | null;
  currency: string | null;
  listDate: string | null;
  delistDate: string | null;
  status: SecurityStatus;
  source: ProviderId;
}

/** Optional inclusive market-local date bounds. */
export interface DateRangeOptions {
  startDate?: string;
  endDate?: string;
}

/** Inclusive bounds on the published weight file date. No historical backfill. */
export interface IndexWeightsOptions extends Required<DateRangeOptions> {}

/** Weight in percent on the provider's snapshot date. */
export interface IndexWeight {
  index: string;
  symbol: string;
  tradeDate: string;
  weight: number;
  source: ProviderId;
}

/** Cumulative backward adjustment factor on an actual trading date. Compare ratios across dates. */
export interface AdjustmentFactor {
  symbol: string;
  tradeDate: string;
  factor: number;
  source: ProviderId;
}

export type CorporateActionKind = 'dividend' | 'repurchase' | 'rights' | 'shareChange' | 'split';

export interface CorporateActionsOptions extends DateRangeOptions {
  type: CorporateActionKind;
}

interface CorporateActionBase {
  code: string;
  symbol: string;
  name: string;
  source: ProviderId;
  announcementDate: string | null;
  effectiveDate: string | null;
}

export interface DividendAction extends CorporateActionBase {
  type: 'dividend';
  recordDate: string | null;
  paymentDate: string | null;
  cashPerShare: number | null;
  stockPerShare: number | null;
  currency: string | null;
  status: string | null;
}

export interface RepurchaseAction extends CorporateActionBase {
  type: 'repurchase';
  status: string | null;
  shares: number | null;
  amount: number | null;
  currency: string | null;
}

export interface RightsAction extends CorporateActionBase {
  type: 'rights';
  recordDate: string | null;
  subscriptionStartDate: string | null;
  subscriptionEndDate: string | null;
  sharesPerShare: number | null;
  subscriptionPrice: number | null;
  currency: string | null;
}

export interface ShareChangeAction extends CorporateActionBase {
  type: 'shareChange';
  totalShares: number;
  previousShares: number | null;
  reason: string | null;
}

export interface SplitAction extends CorporateActionBase {
  type: 'split';
  /** New shares per old share. */
  ratio: number;
}

export type CorporateAction =
  | DividendAction
  | RepurchaseAction
  | RightsAction
  | ShareChangeAction
  | SplitAction;

/** Daily ECB rates in units of quote currency per unit of base currency. */
export interface FxRatesOptions extends Required<DateRangeOptions> {
  base: string;
  quote: string;
}

export interface FxRate {
  date: string;
  base: string;
  quote: string;
  rate: number;
  source: ProviderId;
}

export interface MacroSeriesOptions extends DateRangeOptions {
  /** Reserved for custom providers with verified point-in-time data. Public feeds reject this. */
  asOf?: string;
}

export type AnnualIndicator = 'NY.GDP.MKTP.CD' | 'NY.GDP.MKTP.KD.ZG' | 'FP.CPI.TOTL.ZG' | 'SP.POP.TOTL';

/** World Development Indicators, current revision. Both years are inclusive. */
export interface AnnualIndicatorsOptions {
  economies: readonly string[];
  indicator: AnnualIndicator;
  startYear: number;
  endYear: number;
}

export interface AnnualObservation {
  economy: string;
  indicator: AnnualIndicator;
  year: number;
  value: number | null;
  unit: 'current USD' | 'percent' | 'persons';
  /** Dataset update date, not the release date of an individual observation. */
  updatedOn: string | null;
  source: ProviderId;
}

export interface MacroObservation {
  series: string;
  date: string;
  value: number | null;
  vintageStart: string | null;
  vintageEnd: string | null;
  source: ProviderId;
}

/** Inclusive unadjusted A-share bars. With no symbols, reads the whole exchange universe. */
export interface CnHistoryOptions extends Required<DateRangeOptions> {
  exchange?: CnEquityExchange;
  symbols?: readonly string[];
}

/** Public filings by publication date in the issuer's market, most recent first. */
export interface DisclosureOptions extends Required<DateRangeOptions> {
  keyword?: string;
  page?: number;
  pageSize?: number;
}
export interface CompanyDisclosure extends StockAnnouncement {
  market: 'CN' | 'HK' | 'US';
  /** Exchange-local date. A date without a time must not be treated as midnight. */
  publishedDate: string;
  timePrecision: 'date' | 'minute' | 'second';
}

/** HKEX CCASS holdings on a named disclosure date, optionally compared with an earlier date. */
export interface CcassOptions {
  date: string;
  compareDate?: string;
  participantId?: string;
}
export interface CcassPosition {
  code: string;
  date: string;
  participantId: string | null;
  participantName: string;
  shares: number | null;
  /** Percentage of issued shares, not of total CCASS holdings. */
  percent: number | null;
  compareDate: string | null;
  previousShares: number | null;
  /** Shares, null if either observation is missing or cannot be matched. */
  changeShares: number | null;
  source: 'hkexnews';
}

export interface UsChainOptions {
  /** Exact US expiration date, YYYY-MM-DD. */
  expiration: string;
  side?: 'call' | 'put';
  minStrike?: number;
  maxStrike?: number;
}
export interface UsOptionContract {
  symbol: string;
  /** Compact OCC series identifier. */
  contract: string;
  expiration: string;
  side: 'call' | 'put';
  strike: number;
  currency: 'USD';
  /** Option premium per share. Missing observations are null. */
  last: number | null;
  bid: number | null;
  ask: number | null;
  /** Contracts, not underlying shares. */
  volume: number | null;
  openInterest: number | null;
  /** Annualized decimal volatility. Nasdaq omits this and the Greeks below, so they return null. */
  impliedVolatility: number | null;
  delta: number | null;
  gamma: number | null;
  theta: number | null;
  vega: number | null;
  rho: number | null;
  /** Last trade time in UTC milliseconds when the original time zone is known. */
  timestamp: number | null;
  feedStatus: 'delayed';
  source: 'nasdaq';
}
