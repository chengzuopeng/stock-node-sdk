# Node SDK API details

Methods marked with `route?` accept a trailing `RouteOptions` argument such as `{ source: 'cninfo' }`.

## Mainland stocks and sentiment

These methods use the Node router for Shanghai, Shenzhen and Beijing A-shares. Pass codes such as `600519` or `sh600519`. Board and concept lookups deduplicate stocks and return flat rows in input order.

| Method | Data and scope |
|---|---|
| `sdk.board.byStock(codes, options?)` | Eastmoney board membership. Filter by `type` using `all` (default), `industry`, `region`, `concept` or `other`. The original label is in `rawType`. |
| `sdk.board.concept.byStock(codes, options?)` | `conceptSource` selects Eastmoney precise concepts (`eastmoney`, default) or Tonghuashun (`ths`). There is no fallback between classifications. Concept IDs and reasons can be null. |
| `sdk.reference.shareCapital(symbol, options?)` | Eastmoney counts in shares. Listed A-shares and unrestricted shares are separate. The effective dates include both `startDate` and `endDate`. Use `order: 'asc'` for oldest first. |
| `sdk.reference.listingDates(options?)` | Pass a single `symbol` or join the current A-share directory with Eastmoney on code and exchange. Missing or conflicting records retain the code with a null date. Keep `linkdiary` enabled for the directory and unmatched single stocks. |
| `sdk.sentiment.popularity(options?)` | Eastmoney top 100 with Tencent quotes for the requested page. Set `includeQuotes: false` to skip quotes. Unavailable quotes leave prices null and preserve rank. `rankChange` is currently null. |
| `sdk.sentiment.hotStocks(options?)` | Tonghuashun hourly top 100. Set `includeAnalysis: true` to include available original analysis. |
| `sdk.sentiment.hotBoards(options?)` | Tonghuashun top 20 with optional related ETFs. Set `type` to `concept` (default) or `industry`. The board IDs only work with Tonghuashun. Eastmoney requires its own BK codes. |

Capital history, listings and rankings accept one-based `page` and `pageSize`. Omit both to get all available rows. Date timestamps are milliseconds at Shanghai midnight. Rankings are current snapshots with platform-specific scores. Prices and absolute changes are in CNY, percentage changes in percentage points on a 100 scale. No adjustment or imputation is applied.

MCP samples large board and concept responses round-robin by stock. `coverage` records total and returned rows per sampled stock. `omittedStocks` counts stocks absent from the sample.

## `financial` · Financial Statements & Fundamentals (CN / HK / US)

CN and HK financial methods use Eastmoney. US statements try Eastmoney, Nasdaq, and SEC EDGAR by default. For HK, `reportingCurrency` describes the report and `tradingCurrency` the exchange counter. A missing reporting currency is `null`. The legacy `currency` field carries a known CNY, HKD, or USD reporting currency.

| Method | Description |
|---|---|
| `sdk.financial.indicators(symbol, options?, route?)` | CN/HK/US key financial metrics across reporting periods (EPS, BPS, ROE, revenue/profit YoY, gross margin) |
| `sdk.financial.income(symbol, options?, route?)` | CN/HK/US income statements (revenue, operating costs, expenses, operating/net profit) |
| `sdk.financial.balance(symbol, options?, route?)` | CN/HK/US balance sheets (total assets, cash, receivables, inventory, liabilities, equity, debt ratio) |
| `sdk.financial.cashflow(symbol, options?, route?)` | CN/HK/US cash flow statements (operating, investing, financing cash flows) |
| `sdk.financial.forecast(options?, route?)` | A-share performance forecasts (filterable by `symbol` or `reportDate`) |
| `sdk.financial.express(options?, route?)` | A-share performance express reports (filterable by `symbol` or `reportDate`) |

```ts
// Identical API & schema across CN / HK / US
const [cnInd, hkInd, usIncome] = await Promise.all([
  sdk.financial.indicators('600519', { pageSize: 4 }),
  sdk.financial.indicators('00700', { pageSize: 4 }),
  sdk.financial.income('AAPL', { pageSize: 4 }),
]);

const forecasts = await sdk.financial.forecast({ reportDate: '2026-12-31', pageSize: 20 });
```

### SEC statements as of a filing date

```ts
import { StockNodeSDK } from 'stock-node-sdk';

const sdk = new StockNodeSDK({ secUserAgent: 'My Research research@example.com' });
try {
  const income = await sdk.financial.income('AAPL', { asOf: '2024-11-01', period: 'annual', pageSize: 4 });
  console.table(income);
} finally {
  await sdk.close();
}
```

The US statement methods accept `asOf`, an inclusive filing date for day-level backtests. Each record carries a `filing` with the accession number, date, form, period start, and unit. Missing line items in that accession and unit are `null`. Income and cash flow support `period: 'annual' | 'quarterly' | 'ytd'`. `ytd` selects multi-quarter cumulative figures. A quarterly cash-flow query may be empty when SEC supplies cumulative figures only. [SEC EDGAR Company Facts](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)

### Core Types

```ts
export interface FinancialIndicator extends FinancialReportingMetadata {
  code: string;
  name: string;
  reportDate: string;
  reportName: string;
  noticeDate: string | null;
  eps: number | null;
  bps: number | null;
  operatingCashFlowPerShare: number | null;
  totalRevenue: number | null;
  revenueYoy: number | null;
  netProfit: number | null;
  netProfitYoy: number | null;
  roe: number | null;
  grossMargin: number | null;
  source: ProviderId;
}

export interface FinancialQueryOptions {
  page?: number;
  pageSize?: number;
}

export interface PerformanceListOptions extends FinancialQueryOptions {
  symbol?: string;
  reportDate?: string;
}
```

## `news` · 24/7 Market Flash & Announcements (CN / HK / US)

| Method | Description | Multi-Source Policy |
|---|---|---|
| `sdk.news.flash(options?, route?)` | 24/7 real-time financial news feed | Eastmoney → Sina (`page > 1` routes to Sina) |
| `sdk.news.announcements(options?, route?)` | Official company disclosures & links | **CN**: Eastmoney → CNINFO POST (`keyword` routes to CNINFO)<br>**HK**: HKEXnews (direct access in mainland China)<br>**US**: SEC EDGAR (disabled when `overseas: false`) |

```ts
const flashes = await sdk.news.flash({ pageSize: 10 });
const cnNotices = await sdk.news.announcements({ symbol: '600519', keyword: '分红', pageSize: 10 });
const hkNotices = await sdk.news.announcements({ symbol: '00700', pageSize: 10 });
const usNotices = await sdk.news.announcements({ symbol: 'AAPL', keyword: '10-K', pageSize: 10 });
```

### Core Types

```ts
export interface MarketNewsFlash {
  id: string;
  title: string;
  content: string;
  publishedAt: string;
  timestamp: number | null;
  tz: MarketTz;
  url: string | null;
  tags: string[];
  relatedCodes: string[];
  source: ProviderId;
}

export interface StockAnnouncement {
  id: string;
  code: string;
  name: string;
  title: string;
  category: string | null;
  publishedAt: string;
  timestamp: number | null;
  url: string | null;
  fileType: string | null;
  source: ProviderId;
}
```

## `corporate` · Shareholders & Governance

| Method | Description |
|---|---|
| `sdk.corporate.topHolders(symbol, options?, route?)` | Top 10 tradable shareholders and position changes |
| `sdk.corporate.holderCount(symbol, options?, route?)` | Historical shareholder counts and average holdings |

```ts
const topHolders = await sdk.corporate.topHolders('600519', { pageSize: 10 });
const holderCount = await sdk.corporate.holderCount('600519', { pageSize: 10 });
```

## `bond` · Convertible Bonds

| Method | Description |
|---|---|
| `sdk.bond.convertibleList(options?, route?)` | Convertible bond directory with ratings, issue scales, conversion prices, and maturity dates |

```ts
const bonds = await sdk.bond.convertibleList({ pageSize: 20 });
```

## Trading sessions and quote coverage

```ts
const sessions = await sdk.calendar.sessions({ market: 'US', startDate: '2026-11-26', endDate: '2026-11-28' });
const { data, trace } = await sdk.withMeta(() => sdk.quotes.us(['AAPL', 'MSFT']));
console.log(sessions, data, trace?.coverage);
```

`isTradingDay`, `nextTradingDay` and `prevTradingDay` use the same A-share sessions. They interpret timestamps in Shanghai and exclude the input day when searching forward or backward. A missing weekday outside historical coverage raises an error. `reference.tradingCalendar()` returns the original LinkDiary list, which can lag the published schedule.

`calendar.sessions` returns the session kind, IANA time zone, regular trading periods, and UTC epoch milliseconds for each calendar date. Each query covers up to 366 days. Bundled schedules cover A shares in 2024–2027, HK in 2024–2027, and the US in 2024–2028. Other A-share dates use the LinkDiary archive within its available range. The synchronous `calendar.marketStatus` uses bundled dates when available and estimates regular hours elsewhere. [SSE](https://www.sse.com.cn/disclosure/dealinstruc/closed/) · [HKEX](https://www.hkex.com.hk/News/HKEX-Calendar?sc_lang=en) · [NYSE](https://www.nyse.com/trade/hours-calendars)

`quotes.cn`, `quotes.cnSimple`, `quotes.hk`, `quotes.us`, and `batch.byCodes` fill gaps per symbol. The first valid quote wins and results follow deduplicated request order. `withMeta().trace.coverage.quotes` records each `symbol`, `provider`, and `timestamp`. `missingSymbols` lists the remaining symbols. For chunked calls, inspect each entry in `traces`.

## Historical prices, corporate actions, and reference data

| Method | Semantics and source |
|---|---|
| `batch.cnDaily({ tradeDate, exchange?, includeValuation? }, route?)` | Latest Eastmoney close, unadjusted OHLC, volume in shares and amounts in CNY. The trading date must match every traded row. Set `includeValuation: false` for prices only. |
| `reference.securities(options?, route?)` | SSE, SZSE and BSE listings, Shanghai and Shenzhen delistings and Shenzhen listing suspensions. `activeOn` filters known listing intervals. Names and current statuses are not historical. |
| `reference.indexWeights(index, { startDate, endDate }, route?)` | Latest CSI 300, CSI 500, CSI A500 (000510.SH) and STAR 50 (000688.SH) weights or published SZSE Component (399001.SZ) snapshots in percent. The requested bounds must include the actual file date. No history is inferred. |
| `corporate.actions(symbol, { type, startDate?, endDate? }, route?)` | `dividend` reports per-share amounts across all three markets. `repurchase` and `shareChange` use Eastmoney's A-share disclosures. `rights` uses Sina's A-share table and `split` uses Yahoo Finance US splits. The split ratio is new shares per old share. Buybacks filter by announcement date. Other actions prefer the effective date. |
| `corporate.adjustmentFactors(symbol, options?, route?)` | Sina cumulative backward-adjustment factors on actual trading dates, in ascending order. A valid preceding factor is required. |

```ts
const securities = await sdk.reference.securities({ exchange: 'SSE', status: 'listed' });
const basket = await sdk.indices.constituents('CN:CSI:000300', { weights: 'required' });
const rights = await sdk.corporate.actions('000001.SZ', { type: 'rights' });
```

## Historical batches, options and disclosures

For individual symbols or small lists, use `kline.history` or `kline.batch`. The registration-free TickFlow host adds daily, weekly and monthly bars by exchange-local date, without intraday updates. The default is forward adjustment. Use `adjust: ''` for raw prices or `'hfq'` for backward adjustment. Volume is in lots for A shares and shares for HK and US equities. Turnover uses CNY, HKD or USD respectively. Missing observations stay null.

### TDX daily archive

By default each `batch.cnHistory` call downloads the [entire TDX archive](https://www.tdx.com.cn/article/vipdata.html), even when filtering symbols. The SDK streams the zip to temporary storage, reads one entry at a time and removes temporary files after use. Reuse a trusted copy through the SDK constructor. CLI and MCP arguments cannot select a filesystem path.

```ts
import { StockNodeSDK } from 'stock-node-sdk'

const local = new StockNodeSDK({ tdxArchivePath: '/data/hsjday.zip' })
try {
  const rows = await local.batch.cnHistory({
    startDate: '2025-01-02', endDate: '2025-01-03',
    symbols: ['600519.SH', '000001.SZ']
  })
  console.log(rows.map(r => [r.tradeDate, r.symbol, r.close, r.volume]))
} finally {
  await local.close()
}
```

The inclusive range is at most 31 calendar days for the whole market or 366 days for 1–100 symbols. Filter by `exchange` (SSE, SZSE or BSE). Rows are ordered by trading date and symbol. Prices are unadjusted, amounts are CNY, and volume is in shares. Previous close and valuations are null. Historical coverage depends on the contents of the archive.

### Options, filings and participant positions

```ts
const chain = await sdk.options.usChain('AAPL', {
  expiration: '2027-01-15', side: 'call', minStrike: 180, maxStrike: 220
})
const filings = await sdk.company.disclosures('US:AAPL', {
  startDate: '2024-10-01', endDate: '2024-12-31', keyword: '10-K'
})
const positions = await sdk.holdings.ccass('00700', {
  date: '2026-05-08', compareDate: '2026-05-07', participantId: 'C00010'
})
```

- `options.usChain` queries Nasdaq for standard US equity options by expiration. Tickers must contain one to six letters. Results include only standard contracts whose root matches the ticker. Replace the sample expiry with a currently listed date. Quotes are delayed. Premiums and strikes are USD per share. Volume and open interest count contracts. The Nasdaq chain omits implied volatility, Greeks and last trade time, so these fields are `null`.
- `company.disclosures` queries CNINFO for A-shares, HKEXnews for Hong Kong stocks and SEC EDGAR for US stocks. Results include original document links in descending order of local publication date. A-share codes must match their exchange. Use `000001.SZ` for Ping An Bank. The Shanghai Composite index code `000001.SH` raises an argument error. Query up to 366 days, 1–50 items per page, with page times page size up to 1,000. CNINFO and SEC filings carry `timePrecision: 'date'` and a null timestamp. HKEXnews timestamps are UTC milliseconds when a publication time is available. A publication date can differ from a financial period end.
- `holdings.ccass` compares HKEX participant records by ID. `percent` is a percentage of issued shares. `changeShares` subtracts the earlier share count from the later one and stays null when either observation is absent. Custodians may represent many investors. A change may include transfers.

## Historical index members and fund NAV

`indices.constituents('US:SPDJI:SPX')` reads the current list by default. Pass `on` to look up tickers in the [community interval file](https://github.com/fja05680/sp500). The start date is inclusive and the exit date exclusive. Coverage starts on 1996-01-02 and ends on the last recorded change. The initial members have unknown entry dates, and some early change dates are estimates. The file lacks weights and announcement timestamps. Requests for required weights or `asOf` are rejected. Backtests should account for retrospective revisions.

Use `mode: 'observed'` to compare the opening snapshot with subsequent snapshots in the window. Each difference has `from`, `to`, `added` and `removed` fields. The default `announced` mode uses a separate, partial record of public changes. CSI membership and weight files can carry different dates. For weights, specify `weights: 'required'` and check `snapshotDate`. For the latest membership file use `weights: 'omit'`. The default query prefers a weighted snapshot.

```ts
const members = await sdk.indices.constituents('US:SPDJI:SPX', {
  on: '2020-12-21', weights: 'omit', pageSize: 200
})
const changes = await sdk.indices.changes('US:SPDJI:SPX', {
  startDate: '2020-12-18', endDate: '2020-12-21', mode: 'observed'
})
const nav = await sdk.fund.navHistory('110022')
```

`fund.navHistory(code, route?)` takes a six-digit code and returns NAV in ascending Shanghai date order. Tencent backs up Eastmoney with unit and cumulative NAV in the fund currency. Tencent timestamps use midnight in Shanghai. The fields `name` and `dailyReturn` are `null` and `unitMoney` is empty. Use `{ requiredFields: ['dailyReturn'] }` to select a source that supplies daily returns. The SDK checks required fields on every entry in `items`. A single `null` daily return disqualifies the feed for that request. Dates can differ across providers. The SDK preserves the selected feed’s dates without merging histories or filling gaps. Inspect the provider with `sdk.withMeta(() => sdk.fund.navHistory('110022'))`.

## FX and macroeconomic data

`macro.fx({ base, quote, startDate, endDate }, route?)` returns quote currency units per base unit. Cross rates use the same day's ECB rates against the euro and require both observations. If the direct feed fails or returns no rows, [Frankfurter](https://frankfurter.dev/) supplies the same ECB series. Both legs always use one provider.

`macro.series` returns current revisions only. Built-in feeds reject `asOf`. Daily EFFR and SOFR come from the [New York Fed](https://markets.newyorkfed.org/static/docs/markets-api.html). [Treasury](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed) daily par yields cover 1, 2, 3, 4 and 6 months (e.g. DGS3MO) and 1, 2, 3, 5, 7, 10, 20 and 30 years (e.g. DGS30). Rates are percentages. [BLS](https://www.bls.gov/developers/api_signature.htm) monthly seasonally adjusted data uses the first day of the month. UNRATE is a percentage, CPIAUCSL an index (1982–84 = 100) and PAYEMS thousands of jobs. By default the window starts 365 days before the end date. Requests can span at most ten calendar years.

```ts
const fx = await sdk.macro.fx({ base: 'USD', quote: 'CNY', startDate: '2024-11-25', endDate: '2024-11-29' });
const daily = await sdk.macro.series('SOFR', { startDate: '2025-01-13', endDate: '2025-01-17' });
```

### World Bank annual indicators

`macro.indicators` retrieves current revisions of [World Development Indicators](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation). Each query accepts one series, 1–10 three-letter economy codes and up to 50 years from 1960 onward. Both endpoints are inclusive. Results sort by economy then year. Missing values remain `null`. The dataset update date is `updatedOn`. Historical vintages and `asOf` are unavailable.

| Indicator | Meaning | Unit |
|---|---|---|
| `NY.GDP.MKTP.CD` | Nominal GDP | Current USD |
| `NY.GDP.MKTP.KD.ZG` | Annual real GDP growth | % |
| `FP.CPI.TOTL.ZG` | Annual consumer price inflation | % |
| `SP.POP.TOTL` | Population | Persons |

```ts
const growth = await sdk.macro.indicators({
  economies: ['CHN', 'HKG', 'USA'], indicator: 'NY.GDP.MKTP.KD.ZG',
  startYear: 2020, endYear: 2023
})
```

## `StockNodeSDKOptions` Summary

In addition to all `StockSDKOptions`, `new StockNodeSDK(options)` supports:

| Option | Type | Default | Description |
|---|---|---|---|
| `overseas` | `boolean` | `true` | Toggle overseas providers including SEC, Nasdaq, Yahoo, ECB, Frankfurter, World Bank, NY Fed, BLS, Treasury and S&P public datasets. |
| `secUserAgent` | `string` | Built-in compliant UA | Custom compliant `User-Agent` header for SEC EDGAR requests |
| `proxy` | `ProxyConfig` | — | Single proxy URL, rotating pool, or per-URL resolver |
| `useEnvProxy` | `boolean` | `false` | Honor `HTTP_PROXY` / `HTTPS_PROXY` environment variables |
| `cache` | `NodeCacheConfig` | — | Injectable `FileCacheStore` or custom `CacheStore` |
| `routing` | `Omit<SourceRouterOptions, 'onRoute'>` | — | Global `forcedSource` / `preferredSources` / `disabledProviders` / cooldown |
| `customAdapters` | `readonly SourceAdapter[]` | — | Register custom or third-party `SourceAdapter` instances at startup |
| `onRoute` | `(trace: RouteTrace) => void` | — | Global routing observability callback |
