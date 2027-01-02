import type { MarketRegistry } from '../markets';
import { isDisclosureEquity } from '../markets/identity';
import { check, count, range } from '../research/common';
import { InvalidArgumentError } from '../core';
import type { RouteOptions, SourceRouter } from '../router';
import { isAShareCode } from '../symbols/infer';
import { normalizeSymbol } from '../symbols';
import type { FundNavHistory } from '../types';
import type {
  AnnualIndicatorsOptions,
  AnnualObservation,
  AdjustmentFactor,
  CnDailySnapshot,
  CnHistoryOptions,
  CcassOptions,
  CcassPosition,
  CompanyDisclosure,
  DisclosureOptions,
  UsChainOptions,
  UsOptionContract,
  CnDailySnapshotOptions,
  CnEquityExchange,
  CorporateAction,
  CorporateActionsOptions,
  DateRangeOptions,
  FxRate,
  FxRatesOptions,
  IndexWeight,
  IndexWeightsOptions,
  MacroObservation,
  MacroSeriesOptions,
  SecurityMasterEntry,
  SecurityMasterOptions,
} from '../dataTypes';
import { requireDate, resolveDateRange } from '../dateRange';

const EXCHANGE_SUFFIX = { SSE: 'SH', SZSE: 'SZ', BSE: 'BJ' } as const;
const ACTION_TYPES = ['dividend', 'repurchase', 'rights', 'shareChange', 'split'] as const;

function validateExchange(exchange: CnEquityExchange | undefined): void {
  if (exchange !== undefined && !Object.hasOwn(EXCHANGE_SUFFIX, exchange))
    throw new InvalidArgumentError('exchange must be SSE, SZSE or BSE');
}

function equitySymbol(input: string, cnOnly = false): string {
  const symbol = normalizeSymbol(input);
  if (symbol.assetType !== 'stock' || (cnOnly && symbol.market !== 'CN')) {
    throw new InvalidArgumentError('The method requires an equity symbol in a supported market');
  }
  if (
    symbol.market === 'CN' &&
    Object.hasOwn(EXCHANGE_SUFFIX, symbol.exchange) &&
    /^\d{6}$/.test(symbol.code)
  ) {
    return `${symbol.code}.${EXCHANGE_SUFFIX[symbol.exchange as CnEquityExchange]}`;
  }
  if (symbol.market === 'HK' || symbol.market === 'US') return symbol.code;
  throw new InvalidArgumentError('The method requires an equity symbol in a supported market');
}

function actionDate(action: CorporateAction): string | null {
  return action.type === 'repurchase'
    ? (action.announcementDate ?? action.effectiveDate)
    : (action.effectiveDate ?? action.announcementDate);
}

function requiredRange(options: Required<DateRangeOptions>): Required<DateRangeOptions> {
  const startDate = requireDate(options?.startDate, 'startDate');
  const endDate = requireDate(options.endDate, 'endDate');
  if (startDate > endDate) throw new InvalidArgumentError('startDate must be on or before endDate');
  return { startDate, endDate };
}

/** Historical closes, reference data, company actions and macro series. */
export class NodeDataService {
  constructor(
    private readonly router: SourceRouter,
    private readonly markets: MarketRegistry
  ) {}

  async cnHistory(options: CnHistoryOptions, route?: RouteOptions): Promise<CnDailySnapshot[]> {
    const dates = requiredRange(options);
    validateExchange(options.exchange);
    // Untyped callers may pass K-line options to the archive API.
    const { period, adjust } = options as CnHistoryOptions & { period?: unknown; adjust?: unknown };
    check(
      (period === undefined || period === 'daily') && (adjust === undefined || adjust === ''),
      'The TDX archive contains only unadjusted daily bars'
    );
    const inputs = options.symbols;
    check(
      inputs === undefined || (Array.isArray(inputs) && inputs.length > 0 && inputs.length <= 100),
      'Provide 1–100 symbols or omit symbols for the whole market'
    );
    const symbols = inputs?.map((input) => {
      const ref = this.markets.resolve(input);
      check(
        ref.market === 'CN' &&
          ref.assetType === 'stock' &&
          isAShareCode(ref.code, ref.exchange) &&
          (!options.exchange || options.exchange === ref.exchange),
        'Expected a matching A-share symbol'
      );
      return ref.code + '.' + EXCHANGE_SUFFIX[ref.exchange as CnEquityExchange];
    });
    range(dates, symbols ? 366 : 31);
    return this.router.execute(
      'batch.cnHistory',
      { ...dates, exchange: options.exchange, symbols },
      { ...route, strictCapabilities: true }
    );
  }

  async usChain(
    symbol: string,
    options: UsChainOptions,
    route?: RouteOptions
  ): Promise<UsOptionContract[]> {
    const ref = this.markets.resolve(symbol);
    check(
      ref.market === 'US' && ref.assetType === 'stock' && /^[A-Z]{1,6}$/.test(ref.code),
      'Expected a US equity ticker'
    );
    const expiration = requireDate(options?.expiration, 'expiration');
    const { side, minStrike, maxStrike } = options;
    check(side === undefined || side === 'call' || side === 'put', 'Invalid contract side');
    check(
      [minStrike, maxStrike].every((x) => x === undefined || (Number.isFinite(x) && x >= 0)) &&
        (minStrike ?? 0) <= (maxStrike ?? Infinity),
      'Invalid strike range'
    );
    return this.router.execute(
      'options.usChain',
      { symbol: ref.code, expiration, side, minStrike, maxStrike },
      { ...route, strictCapabilities: true }
    );
  }

  async ccass(
    symbol: string,
    options: CcassOptions,
    route?: RouteOptions
  ): Promise<CcassPosition[]> {
    const ref = this.markets.resolve(symbol);
    check(
      ref.market === 'HK' && ref.assetType === 'stock' && /^\d{5}$/.test(ref.code),
      'Expected a Hong Kong stock code'
    );
    const date = requireDate(options?.date, 'date');
    const compareDate =
      options.compareDate === undefined
        ? undefined
        : requireDate(options.compareDate, 'compareDate');
    check(!compareDate || compareDate < date, 'compareDate must precede date');
    check(
      options.participantId === undefined || typeof options.participantId === 'string',
      'Invalid participant ID'
    );
    const participantId = options.participantId?.trim().toUpperCase();
    check(
      participantId === undefined || /^[A-Z0-9]{3,12}$/.test(participantId),
      'Invalid participant ID'
    );
    return this.router.execute(
      'holdings.ccass',
      { symbol: ref.code, date, compareDate, participantId },
      { ...route, strictCapabilities: true }
    );
  }

  async disclosures(
    symbol: string,
    options: DisclosureOptions,
    route?: RouteOptions
  ): Promise<CompanyDisclosure[]> {
    const ref = this.markets.resolve(symbol);
    check(isDisclosureEquity(ref), 'Expected an A-share, HK or US equity on its listing exchange');
    const dates = requiredRange(options);
    range(dates, 366);
    const page = count(options.page, 1, 1000),
      pageSize = count(options.pageSize, 20, 50);
    check(page * pageSize <= 1000, 'Narrow the date range to view more filings');
    check(options.keyword === undefined || typeof options.keyword === 'string', 'Invalid keyword');
    const keyword = options.keyword?.trim();
    check(!keyword || keyword.length <= 100, 'Keyword too long');
    return this.router.execute(
      'company.disclosures',
      { symbol: ref.code, market: ref.market, ...dates, page, pageSize, keyword },
      { ...route, strictCapabilities: true }
    );
  }

  async cnDaily(options: CnDailySnapshotOptions, route?: RouteOptions): Promise<CnDailySnapshot[]> {
    const tradeDate = requireDate(options.tradeDate, 'tradeDate');
    validateExchange(options.exchange);
    return this.router.execute(
      'batch.cnDaily',
      { ...options, tradeDate },
      { ...route, strictCapabilities: true }
    );
  }

  async securities(
    options: SecurityMasterOptions = {},
    route?: RouteOptions
  ): Promise<SecurityMasterEntry[]> {
    validateExchange(options.exchange);
    if (
      options.status !== undefined &&
      !['listed', 'delisted', 'suspended'].includes(options.status)
    ) {
      throw new InvalidArgumentError('status must be listed, delisted or suspended');
    }
    const activeOn =
      options.activeOn === undefined ? undefined : requireDate(options.activeOn, 'activeOn');
    return this.router.execute(
      'reference.securities',
      { ...options, activeOn },
      { ...route, strictCapabilities: true }
    );
  }

  async indexWeights(
    index: string,
    options: IndexWeightsOptions,
    route?: RouteOptions
  ): Promise<IndexWeight[]> {
    const code = index.trim().toUpperCase();
    if (!/^\d{6}(?:\.(?:SH|SZ|CSI))?$/.test(code)) {
      throw new InvalidArgumentError(
        'index must be an exchange-qualified index code such as 000300.SH'
      );
    }
    const normalized = code.includes('.')
      ? code
      : `${code}.${code.startsWith('399') ? 'SZ' : 'SH'}`;
    return this.router.execute(
      'reference.indexWeights',
      { index: normalized, options: requiredRange(options) },
      { ...route, strictCapabilities: true }
    );
  }

  async adjustmentFactors(
    symbol: string,
    options: DateRangeOptions = {},
    route?: RouteOptions
  ): Promise<AdjustmentFactor[]> {
    return this.router.execute(
      'corporate.adjustmentFactors',
      { symbol: equitySymbol(symbol, true), options: resolveDateRange(options) },
      { ...route, strictCapabilities: true }
    );
  }

  async actions(
    symbol: string,
    options: CorporateActionsOptions,
    route?: RouteOptions
  ): Promise<CorporateAction[]> {
    if (!ACTION_TYPES.includes(options.type))
      throw new InvalidArgumentError(
        'type must be dividend, repurchase, rights, shareChange or split'
      );
    const range = resolveDateRange(options);
    const canonical = equitySymbol(symbol);
    const rows = await this.router.execute<
      { symbol: string; options: CorporateActionsOptions },
      CorporateAction[]
    >(
      `corporate.actions.${options.type}`,
      { symbol: canonical, options: range },
      options.type === 'split' ? { ...route, strictCapabilities: true } : route
    );
    return rows
      .filter((row) => {
        const date = actionDate(row);
        return (
          (!range.startDate || (date !== null && date >= range.startDate)) &&
          (!range.endDate || (date !== null && date <= range.endDate))
        );
      })
      .sort((a, b) => (actionDate(b) ?? '').localeCompare(actionDate(a) ?? ''));
  }

  async fundNavHistory(code: string, route?: RouteOptions): Promise<FundNavHistory> {
    check(typeof code === 'string' && /^\d{6}$/.test(code), 'Expected a six-digit fund code');
    return this.router.execute('fund.navHistory', { code }, { ...route, strictCapabilities: true });
  }

  async indicators(
    options: AnnualIndicatorsOptions,
    route?: RouteOptions
  ): Promise<AnnualObservation[]> {
    check(
      options && typeof options === 'object' && !('asOf' in options),
      'Annual indicators only support the current revision'
    );
    const { economies, indicator, startYear, endYear } = options;
    check(
      Array.isArray(economies) &&
        economies.length > 0 &&
        economies.length <= 10 &&
        economies.every(
          (code) =>
            typeof code === 'string' && /^[A-Za-z]{3}$/.test(code) && code.toLowerCase() !== 'all'
        ),
      'Expected 1–10 three-letter economy codes'
    );
    check(
      Number.isInteger(startYear) &&
        Number.isInteger(endYear) &&
        startYear >= 1960 &&
        startYear <= endYear &&
        endYear <= new Date().getUTCFullYear() &&
        endYear - startYear < 50,
      'Request up to 50 years between 1960 and the current year'
    );
    const codes = [...new Set(economies.map((code) => code.toUpperCase()))];
    return this.router.execute(
      'macro.indicators',
      { economies: codes, indicator, startYear, endYear },
      { ...route, strictCapabilities: true }
    );
  }

  async fx(options: FxRatesOptions, route?: RouteOptions): Promise<FxRate[]> {
    const base = options.base.trim().toUpperCase();
    const quote = options.quote.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(quote) || base === quote) {
      throw new InvalidArgumentError(
        'base and quote must be different three-letter currency codes'
      );
    }
    return this.router.execute('macro.fx', { base, quote, ...requiredRange(options) }, route);
  }

  async series(
    series: string,
    options: MacroSeriesOptions = {},
    route?: RouteOptions
  ): Promise<MacroObservation[]> {
    const code = series.trim().toUpperCase();
    if (!/^[A-Z0-9_]{1,64}$/.test(code))
      throw new InvalidArgumentError('Invalid macro series identifier');
    const asOf = options.asOf === undefined ? undefined : requireDate(options.asOf, 'asOf');
    return this.router.execute(
      'macro.series',
      { series: code, options: { ...resolveDateRange(options), asOf } },
      { ...route, strictCapabilities: true }
    );
  }
}
