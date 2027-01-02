# Node SDK 接口详解

标有 `route?` 的方法支持末尾的 `RouteOptions` 参数，例如 `{ source: 'cninfo' }`。

## 沪深北个股与市场情绪

以下七个接口通过 Node 路由查询 A 股。个股可用 `600519`、`sh600519` 等代码。板块和概念接受代码数组，按股票去重，依输入顺序返回平铺记录。

| 方法 | 口径与限制 |
|---|---|
| `sdk.board.byStock(codes, options?)` | 东财行业、地域、概念及其他标签。`type` 可选 `all`（默认）、`industry`、`region`、`concept`、`other`。保留 `rawType`。 |
| `sdk.board.concept.byStock(codes, options?)` | `conceptSource` 默认 `eastmoney` 精准概念，选择 `ths` 获取同花顺概念和入选理由。两种口径不互相回退。概念代码和理由可为空。 |
| `sdk.reference.shareCapital(symbol, options?)` | 东财股本按股计，流通 A 股与无限售股分列。按变动日期筛选，含 `startDate` 和 `endDate` 两端，默认降序，可设 `order: 'asc'`。 |
| `sdk.reference.listingDates(options?)` | 传 `symbol` 查单股。省略时按当前 A 股名录逐股匹配东财的代码和交易所，缺失或冲突时保留代码，日期为 `null`。全量及单股未命中时需启用 `linkdiary`。 |
| `sdk.sentiment.popularity(options?)` | 东财人气榜前 100 名。默认用腾讯补充当前页报价，可设 `includeQuotes: false`。补价失败保留排名，报价字段为 `null`。`rankChange` 暂为 `null`。 |
| `sdk.sentiment.hotStocks(options?)` | 同花顺小时热股前 100 名。仅 `includeAnalysis: true` 时附可用的分析原文。 |
| `sdk.sentiment.hotBoards(options?)` | 同花顺热门概念或行业前 20 名。`type` 默认 `concept`，可选 `industry`。可含相关 ETF。板块代码仅用于同花顺，不能当作东财 BK 代码。 |

股本、上市日期和三个榜单均可按 `page`（从 1 起）和 `pageSize` 分页，不传时返回全部可用记录。日期按上海时间零点换算为毫秒。榜单是当前快照，价格和涨跌额用人民币元，涨跌幅为百分数，保留平台排名和热度。以上接口不做复权，不推算缺失值。

MCP 裁剪板块和概念结果时轮流抽取各股记录。`coverage` 给出每股总数和已返回数，`omittedStocks` 为完全未入样的股票数。

## `financial` · 财务与基本面（支持 A 股 / 港股 / 美股）

A 股和港股财务接口走东方财富。美股三大表默认尝试东方财富、Nasdaq、SEC EDGAR。港股的 `reportingCurrency` 表示报表币种，`tradingCurrency` 表示交易柜台币种。缺失的报表币种为 `null`，兼容字段 `currency` 保留 CNY、HKD、USD 三种已知报表币种。

| 方法 | 说明 |
|---|---|
| `sdk.financial.indicators(symbol, options?, route?)` | A/HK/US 个股多报告期核心财务指标（EPS / BPS / ROE / 营收与净利同比 / 毛利率） |
| `sdk.financial.income(symbol, options?, route?)` | A/HK/US 个股利润表（营业总收入 / 成本费用 / 营业利润 / 归母净利润） |
| `sdk.financial.balance(symbol, options?, route?)` | A/HK/US 个股资产负债表（总资产 / 货币资金 / 应收 / 存货 / 总负债 / 股东权益 / 资产负债率） |
| `sdk.financial.cashflow(symbol, options?, route?)` | A/HK/US 个股现金流量表（经营 / 投资 / 筹资现金流净额） |
| `sdk.financial.forecast(options?, route?)` | A 股业绩预告列表（支持按 `symbol` 或 `reportDate` 过滤） |
| `sdk.financial.express(options?, route?)` | A 股业绩快报列表（支持按 `symbol` 或 `reportDate` 过滤） |

```ts
// A 股 / 港股 / 美股统一调用方式与 Schema
const [cnInd, hkInd, usIncome] = await Promise.all([
  sdk.financial.indicators('600519', { pageSize: 4 }),
  sdk.financial.indicators('00700', { pageSize: 4 }),
  sdk.financial.income('AAPL', { pageSize: 4 }),
]);

const forecasts = await sdk.financial.forecast({ reportDate: '2026-12-31', pageSize: 20 });
```

### 美股按申报日期取财报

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

美股三大表可传 `asOf`，按 SEC 的申报日期包含当天。每行 `filing` 保留原始申报编号、日期、表格类型、起始日期和币种。同一申报与币种缺少某项科目时返回 `null`。利润表和现金流量表支持 `period: 'annual' | 'quarterly' | 'ytd'`，其中 `ytd` 表示跨季度累计。仅有累计数据的报告期，单季现金流查询可能为空。 [SEC EDGAR Company Facts](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)

### 核心类型定义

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

## `news` · 7×24 快讯与上市公司公告（支持 A 股 / 港股 / 美股）

| 方法 | 说明 | 多源策略 |
|---|---|---|
| `sdk.news.flash(options?, route?)` | 7×24 实时财经快讯 | 东财快讯 → 新浪 7×24（`page > 1` 自动切新浪） |
| `sdk.news.announcements(options?, route?)` | 上市公司公告列表与官方原文链接 | **A 股**：东财 → 巨潮 POST（带 `keyword` 直走巨潮）<br>**港股**：港交所披露易 (`HKEXnews`，大陆可直连)<br>**美股**：SEC EDGAR（`overseas: false` 时禁用） |

```ts
const flashes = await sdk.news.flash({ pageSize: 10 });
const cnNotices = await sdk.news.announcements({ symbol: '600519', keyword: '分红', pageSize: 10 });
const hkNotices = await sdk.news.announcements({ symbol: '00700', pageSize: 10 });
const usNotices = await sdk.news.announcements({ symbol: 'AAPL', keyword: '10-K', pageSize: 10 });
```

### 核心类型定义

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

## `corporate` · 公司治理与股东

| 方法 | 说明 |
|---|---|
| `sdk.corporate.topHolders(symbol, options?, route?)` | 个股历期十大流通股东持股与变动 |
| `sdk.corporate.holderCount(symbol, options?, route?)` | 个股历期股东户数、较上期增减比例与户均持股 |

```ts
const topHolders = await sdk.corporate.topHolders('600519', { pageSize: 10 });
const holderCount = await sdk.corporate.holderCount('600519', { pageSize: 10 });
```

## `bond` · 可转债

| 方法 | 说明 |
|---|---|
| `sdk.bond.convertibleList(options?, route?)` | 可转债列表（转债代码/正股代码/信用评级/发行规模/转股价/到期日） |

```ts
const bonds = await sdk.bond.convertibleList({ pageSize: 20 });
```

## 交易时段与逐标的行情

```ts
const sessions = await sdk.calendar.sessions({ market: 'US', startDate: '2026-11-26', endDate: '2026-11-28' });
const { data, trace } = await sdk.withMeta(() => sdk.quotes.us(['AAPL', 'MSFT']));
console.log(sessions, data, trace?.coverage);
```

`isTradingDay`、`nextTradingDay` 和 `prevTradingDay` 共用 A 股场次日历。时间戳按上海日期解释，向前或向后查找均不含输入当天。超出历史覆盖范围的工作日会报错。`reference.tradingCalendar()` 保留 LinkDiary 原始列表，更新可能滞后。

`calendar.sessions` 返回每个自然日的类型、IANA 时区、常规交易时段和 UTC 毫秒时间戳。单次最多查询 366 天。内置日历覆盖 A 股 2024–2027、港股 2024–2027、美股 2024–2028。A 股其他日期可查 LinkDiary 历史档案，日期须落在档案覆盖范围内。同步的 `calendar.marketStatus` 在内置年份读取相同的安排，其他年份按常规时段估算。 [上交所](https://www.sse.com.cn/disclosure/dealinstruc/closed/) · [港交所](https://www.hkex.com.hk/News/HKEX-Calendar?sc_lang=en) · [纽交所](https://www.nyse.com/trade/hours-calendars)

`quotes.cn`、`quotes.cnSimple`、`quotes.hk`、`quotes.us` 和 `batch.byCodes` 按标的补齐，优先保留第一个合格报价。结果按去重后的请求顺序排列。`withMeta()` 的 `trace.coverage.quotes` 记录 `symbol`、`provider` 和 `timestamp`，`missingSymbols` 列出剩余未覆盖的标的。分片调用可查看 `traces` 中各片的覆盖情况。

## 历史行情、公司行动与参考数据

| 方法 | 口径与来源 |
|---|---|
| `batch.cnDaily({ tradeDate, exchange?, includeValuation? }, route?)` | 东方财富最新收盘截面。不复权 OHLC，成交量以股计，成交额和市值以元计，换手率为百分比。交易日必须与每条成交记录一致。`includeValuation: false` 只取行情。 |
| `reference.securities(options?, route?)` | 沪深北上市名录、沪深退市名录和深市暂停上市名录。`activeOn` 按已知上市日至退市前一日过滤，不回溯更名、上市状态变化或已退市的北交所股票。 |
| `reference.indexWeights(index, { startDate, endDate }, route?)` | 沪深 300、中证 500、中证 A500（000510.SH）、科创 50（000688.SH）最新权重文件，深证成指（399001.SZ）按国证历史文件返回。查询区间须包含实际快照日，权重单位为百分比，不回填历史。 |
| `corporate.actions(symbol, { type, startDate?, endDate? }, route?)` | `dividend` 支持三地分红，每股计。`repurchase` 和 `shareChange` 走东财 A 股披露，`rights` 走新浪 A 股配股表，`split` 走 Yahoo Finance 美股拆合股。拆合股比例表示每一旧股兑换的新股数。回购按公告日过滤，其他类型优先按生效日。 |
| `corporate.adjustmentFactors(symbol, options?, route?)` | 新浪后复权累计因子，按实际交易日升序排列。缺少起始因子时拒绝计算。 |

```ts
const securities = await sdk.reference.securities({ exchange: 'SSE', status: 'listed' });
const basket = await sdk.indices.constituents('CN:CSI:000300', { weights: 'required' });
const rights = await sdk.corporate.actions('000001.SZ', { type: 'rights' });
```

## 批量日线、期权链与披露查询

以下入口随源码提供，均可不指定数据源。单只或少量股票的历史行情可用 `kline.history` 或 `kline.batch`。TickFlow 只访问免注册的历史接口，按交易所本地日期返回日、周、月线，盘中不实时更新。默认前复权，传 `adjust: ''` 取原始价格，传 `'hfq'` 取后复权。A 股成交量以手计，港美股以股计，成交额分别为人民币元、港元和美元。缺失字段保留 `null`。

### 读取通达信历史日线

`batch.cnHistory` 每次调用默认下载[通达信沪深京日线完整包](https://www.tdx.com.cn/article/vipdata.html)。即使指定少量股票也需要下载整包。SDK 将压缩包流式写入临时目录，逐个读取日线文件后删除临时目录。重复使用时，可在创建 SDK 实例时配置可信的本地文件。CLI 和 MCP 不接受文件路径。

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

省略 `symbols` 时读取全市场，最多 31 个自然日。指定 1 至 100 只股票时最多 366 天。可用 `exchange` 限定 SSE、SZSE 或 BSE。日期含首尾，按交易日和代码升序返回文件中实际存在的记录。不复权价格和成交额单位为人民币元，成交量为股，昨收和估值等缺失字段为 `null`。历史范围与上市覆盖由压缩包决定。

### 期权、公告与参与者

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

- `options.usChain` 按到期日查询 Nasdaq 美股标准期权链。标的代码限 1 至 6 个英文字母，只返回与标的代码匹配的标准合约。示例日期请换成仍挂牌的到期日。报价有延时，行权价和权利金为美元每股，成交量和未平仓量为合约张数。该接口不提供隐含波动率、希腊值和最后成交时间，相关字段均为 `null`。
- `company.disclosures` 分别通过巨潮资讯、披露易和 SEC EDGAR 查询 A 股、港股和美股公司公告，按披露日倒序返回原文链接。A 股代码须与交易所匹配。例如平安银行使用 `000001.SZ`，传入上证指数 `000001.SH` 会报参数错误。最长 366 天，每页 1 至 50 条，页码乘页长不超过 1000。巨潮资讯和 SEC 仅返回日期，`timePrecision` 为 `date`，`timestamp` 为 `null`。若披露易给出具体时间，`timestamp` 为对应的 UTC 毫秒时间戳。披露日可能晚于财务报告期末。
- `holdings.ccass` 使用港交所公开的持股日期。以股计，`percent` 用百分数，`changeShares` 为查询日减对比日。只按参与者编号匹配，缺失任一日记录时差额为 `null`。托管参与者可能代表多个客户，持股差额不能直接解释为净买入额。

## 指数历史成分与基金净值

`indices.constituents('US:SPDJI:SPX')` 默认读取当前名单。指定 `on` 时，按[社区维护的历史区间](https://github.com/fja05680/sp500)返回当时交易的代码。纳入日算在内，移出日不算。可查范围从 1996-01-02 到文件最后一次变更日。部分早期日期为估计值，初始成员的纳入日期未知。该源不提供历史权重或公告时间，拒绝 `weights: 'required'` 和 `asOf`。做回测时应考虑后续修订和公告时间缺失带来的偏差。

`mode: 'observed'` 比较起始日快照与区间内的后续快照，返回 `from`、`to`、`added` 和 `removed`。默认的 `announced` 查询使用单独的公开调样记录，可能不完整。中证指数的成分名单与权重文件可能发布于不同日期，需要权重时传入 `weights: 'required'`，并核对 `snapshotDate`。仅需最新成分时传入 `weights: 'omit'` 读取成分文件。默认优先返回带权重的快照。

```ts
const members = await sdk.indices.constituents('US:SPDJI:SPX', {
  on: '2020-12-21', weights: 'omit', pageSize: 200
})
const changes = await sdk.indices.changes('US:SPDJI:SPX', {
  startDate: '2020-12-18', endDate: '2020-12-21', mode: 'observed'
})
const nav = await sdk.fund.navHistory('110022')
```

`fund.navHistory(code, route?)` 使用六位基金代码，按北京时间净值日升序返回。东财不可用时转向腾讯。腾讯的单位净值 `nav` 和累计净值 `accNav` 按基金计价币种计，时间戳取北京时间当日零点。`name`、`dailyReturn` 为 `null`，`unitMoney` 为空字符串。需要日增长率时可用 `{ requiredFields: ['dailyReturn'] }` 限定来源。SDK 会逐条检查 `items` 中的必填字段，例如某一天的 `dailyReturn` 为 `null` 时，该来源就无法满足这次请求。两源覆盖的历史日期可能不同。SDK 保留所选来源实际提供的日期，不跨源拼接或补齐缺失日期。可通过 `sdk.withMeta(() => sdk.fund.navHistory('110022'))` 查看所用来源。

## 汇率与宏观数据

`macro.fx({ base, quote, startDate, endDate }, route?)` 返回每单位 `base` 对应的 `quote` 数量。交叉汇率用 ECB 同日欧元基准数据计算，两侧数据齐备时才返回该日。直连失败或返回空集时通过 [Frankfurter](https://frankfurter.dev/) 查询 ECB 数据。两条汇率均取自同一个接口。

`macro.series` 只返回当前修订值，内置源拒绝 `asOf`。日度 EFFR、SOFR 来自[纽约联储](https://markets.newyorkfed.org/static/docs/markets-api.html)，[美国财政部](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed)国债收益率支持 1、2、3、4、6 个月（如 DGS3MO）和 1、2、3、5、7、10、20、30 年（如 DGS30）。利率以百分比计。[BLS](https://www.bls.gov/developers/api_signature.htm) 的季调月度数据用月初标记，UNRATE 为失业率百分比，CPIAUCSL 是消费价格指数（1982–1984 年为 100），PAYEMS 为非农就业人数，单位为千人。默认从结束日前 365 天开始，单次最多跨 10 个自然年。

```ts
const fx = await sdk.macro.fx({ base: 'USD', quote: 'CNY', startDate: '2024-11-25', endDate: '2024-11-29' });
const daily = await sdk.macro.series('SOFR', { startDate: '2025-01-13', endDate: '2025-01-17' });
```

### 世界银行年度指标

`macro.indicators` 使用[世界银行 WDI](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation) 当前修订值。每次查询一个指标，支持 1 至 10 个三字母经济体代码。起止年份都包含在内，从 1960 年开始，最多 50 年。结果按经济体、年份升序排列。缺失值为 `null`，`updatedOn` 表示数据集更新时间。历史发布版本和 `asOf` 不可用。

| 指标 | 含义 | 单位 |
|---|---|---|
| `NY.GDP.MKTP.CD` | 按现价计的 GDP | 美元 |
| `NY.GDP.MKTP.KD.ZG` | 实际 GDP 年增长率 | % |
| `FP.CPI.TOTL.ZG` | 消费价格年涨幅 | % |
| `SP.POP.TOTL` | 总人口 | 人 |

```ts
const growth = await sdk.macro.indicators({
  economies: ['CHN', 'HKG', 'USA'], indicator: 'NY.GDP.MKTP.KD.ZG',
  startYear: 2020, endYear: 2023
})
```

## `StockNodeSDKOptions` 构造配置摘要

除完整兼容 `StockSDKOptions` 外，`new StockNodeSDK(options)` 支持以下 Node 专属选项：

| 选项 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `overseas` | `boolean` | `true` | 开启或关闭海外公开源，包括 SEC、Nasdaq、Yahoo、ECB、Frankfurter、世界银行、纽约联储、BLS、美国财政部及标普公开数据集。 |
| `secUserAgent` | `string` | 内置合规 UA | 访问 SEC EDGAR 官方接口的自定义合规 `User-Agent` |
| `proxy` | `ProxyConfig` | — | 单代理 URL、代理池数组或按 URL 动态解析函数 |
| `useEnvProxy` | `boolean` | `false` | 是否读取环境变量 `HTTP_PROXY` / `HTTPS_PROXY` |
| `cache` | `NodeCacheConfig` | — | 可注入 `FileCacheStore` 或自定义 `CacheStore` |
| `routing` | `Omit<SourceRouterOptions, 'onRoute'>` | — | 全局 `forcedSource` / `preferredSources` / `disabledProviders` / 冷却策略 |
| `customAdapters` | `readonly SourceAdapter[]` | — | 启动时注入自定义或第三方数据源适配器 |
| `onRoute` | `(trace: RouteTrace) => void` | — | 路由完成后的全局观测回调 |
