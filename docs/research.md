# 公司、估值、指数与持仓查询

这些接口适用于 Node.js 18.17 及以上版本。已有的报价、报表、公司行动、公告和指数权重接口保留原有调用方式。调用新方法时 SDK 默认选择满足条件的来源。市场代码、编制方、报告期和披露时间决定哪些数据可比较。

## 从一只证券开始

```ts
import { StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const identity = await sdk.company.profile('US:AAPL', { sections: ['identity'] })
  const financial = await sdk.withQuality(() =>
    sdk.financial.metrics('US:AAPL', {
      period: 'annual', fields: ['revenue', 'netIncomeToParent'],
      asOf: '2024-11-01', limit: 1
    })
  )
  console.log(identity.item?.legalName, financial.data.items, financial.meta.status)
} finally {
  await sdk.close()
}
```

也可传入 `{ market, exchange, code, assetType }`。发行人资料仅代表查询时的当前身份。`sections` 可选 identity、business、industry、management，默认不取管理层。不同证券的币种、挂牌日期独立保存。管理层人数默认 10，上限 50。`language` 为语言偏好，SDK 不翻译原文。

`financial.metrics` 支持 annual、half、quarter、ttm，默认 ttm。按最新报告期倒排，默认 8 期，上限 40。先按当地截止日筛选披露版本，再按同一报表币种、范围和期间组合事实。没有可靠季报时请使用半年或年度期间。收盘时点的计算对只有日期的披露按来源地当天结束处理。

| 字段 | 单位与计算 |
| --- | --- |
| revenue、netIncome、netIncomeToParent、operatingCashFlow | 报表原币基本单位。合并与归母净利润分别计算 |
| fcf | 经营现金流净额减经确认的长期经营资产购建现金支出。缺完整现金支出时留空 |
| cashConversion | 经营现金流净额除以正的合并净利润，单位为倍 |
| debtToAssetsPct | 期末总负债除以期末总资产再乘 100 |
| roicPct | 全年或 TTM 的 EBIT 乘以一减有效税率，除以平均投入资本后乘 100。投入资本为合并权益加有息债务减现金及现金等价物。缺任一必要项或已识别的金融企业留空 |

`fields` 用于选择字段。缺项返回 `null` 和原因。末位 `RouteOptions` 可指定 `source`、`signal` 或严格要求的 `requiredFields`。选择字段时需把所有必需字段一并选上。

## 单券估值

```ts
const series = await sdk.valuation.history('CN:600519', {
  startDate: '2025-01-13', endDate: '2025-01-17',
  fields: ['peTTM', 'pb', 'psTTM', 'marketCap']
})
const ranks = await sdk.valuation.percentiles('CN:600519', {
  years: 5, endDate: '2026-11-30', fields: ['peTTM', 'pb']
})
```

- 起止日期含两端，最长十年。`frequency` 可选 daily 和 monthly。月频保留当月最后一条观测的真实日期。
- `basis: 'auto'` 先查同口径直接序列，数据不足时尝试整体重算。`provider` 仅用直接序列。`derived` 需要未复权收盘价、当时已披露且在有效区间内的单一类别股本、可见财报和可核对的同币种分母。跨币种需同一交易日且收盘前已公开的汇率。缺股本或版本依据时可能无法路由或返回部分结果。供应商直接序列不保证每个历史时点的原始版本。
- `marketCap` 为交易币种基本单位。PE-TTM、PB、PS-TTM 为倍数。不使用非正分母。分位按小于当前的样本数加一半相等样本数，再除以总有效样本数，乘 100。
- 默认窗口五年，`years` 取 1、3、5 或 10，和 `startDate` 互斥。默认最少 252 个日样本或 12 个月样本，覆盖率低于 80%、无法确定应有交易日或起始历史不足时严格分位为空。`allowPartialWindow` 可允许部分窗口，仍要满足最少样本数并确认最后一个已完成交易日的值。香港和美国的长窗口可能超出日历覆盖。

## 公司事件和新闻

```ts
const events = await sdk.calendar.events({
  symbols: ['CN:600519', 'US:AAPL'], startDate: '2025-01-01',
  endDate: '2025-03-31', kinds: ['earnings', 'dividend']
})
const articles = await sdk.news.stock('CN:600519', {
  mode: 'merge', limit: 20, includeAnnouncements: false
})
```

事件支持 1–20 只证券、最多 366 天。按当地 occurrence、announcement、record 或 payment 日期筛选。业绩、分红、解禁、停牌、复牌的可用性按证券和事项分别报告。允许查询已披露的未来计划。预计和取消事件默认排除。每股现金分红带币种，解禁股数不能视作成交量。

新闻默认最近七天，最长 31 天。默认 fallback，merge 至多查询三个适用来源。按文章编号、原文链接以及缺少链接时的发稿方、标题和 30 分钟窗口去重。修订与独立报道保留。`includeAnnouncements` 显式附带公告。规则分类无外部模型调用。来源只提供索引或可核实证券关联不足时，结果可能稀疏。

## 指数与披露持仓

```ts
const directory = await sdk.indices.list({ market: 'CN', query: '沪深300' })
const basket = await sdk.indices.constituents('CN:CSI:000300', {
  weights: 'required'
})
const movements = await sdk.indices.changes('US:SPDJI:SPX', {
  startDate: '2025-01-01', endDate: '2025-03-31', mode: 'announced'
})

const reports = await sdk.holdings.filings('US:CIK:0001067983', {
  startDate: '2025-02-01', endDate: '2025-02-28', form: '13F-HR'
})
if (reports.items.length) {
  const file = await sdk.holdings.positions(reports.items[0].filingId)
  console.log(file.items[0])
}
const sample = await sdk.holdings.bySecurity('CN:600519', {
  holderIds: ['CN:FUND:000001'], periodEnd: '2025-03-31', asOf: '2025-05-01'
})
```

`indices.list` 返回编制方限定的指数 ID。内置目录仅含沪深 300、中证 500、深证成指、恒生指数和标普 500。请分别检查目录与成分是否有适用源。指定日期默认 exact，previous 必须传入 1–31 天的回溯上限。`weightPct` 为百分数，缺失不补零。`announced` 查询来源公布的变更，`observed` 只比较完整快照并返回观测区间，内置源可查询深证成指，区间内需至少两个快照。

`filings` 按公开日期筛选，最长三年。`positions` 只读指定版本。13F 的 SH、PRN、期权方向、原始金额及金额单位保留，无法确认单位时标准金额为空。`bySecurity` 限同一市场 1–20 个持有人，按报告期和截止日处理重述及新增行。样本内没有记录不能证明已卖出。美股反查需调用方通过构造参数 `resolveHolding(nativeId, periodEnd, securityClass)` 提供有权使用的历史映射，返回 `MarketSymbol` 或 `null`。没有映射时保留原行并报告未映射。

## 按公告日期和持股日期查证

`company.disclosures(symbol, { startDate, endDate })` 按上市地披露日期查询巨潮资讯、披露易或 SEC，返回公告编号和原文链接。发布时间只有日期时，`timestamp` 为 `null`。回测时应避免把当日披露内容视为开盘前已知。

`holdings.ccass('00700', { date: '2026-05-08', compareDate: '2026-05-07' })` 按参与者编号匹配两张港交所持股表。持股单位为股，`percent` 是占已发行股份的百分比。缺少任一日数据时，持股差额为 `null`。参与者可能代表多个客户，持仓变动还可能来自转仓。

## 数据来源及限制

| 来源 | 适用范围 | 使用条件 |
| --- | --- | --- |
| 东方财富 | 公司资料、合并财报、A 股历史估值、个股新闻等 | 公开接口可能限流或调整格式。缺失完整版本信息时不承诺历史回放 |
| SEC EDGAR | 美股发行人、财报事实、实际披露和 13F | 建议设置符合 SEC 要求的 `secUserAgent`。只解析受支持的机器可读文件 |
| 中证指数 | 沪深 300 和中证 500 的成分、权重 | 使用最新成分文件或权重文件的快照日，日期不自动回填 |
| 国证指数 | 深证成指成分与权重 | 只返回完整的已公布快照，同一区间至少有两个快照才能比较调样 |
| 天天基金 | 国内公募定期报告及股票持仓 | 按实际披露日过滤。`fund_nav` 为占净值百分比，季报仅取前十。无法确认的版本不拼接 |
| Nasdaq、Yahoo Finance、百度股市通 | 美股资料、拆股、港美股英文新闻及美股历史市值 | RSS 覆盖近期，市值需确认美元单位，按交易日返回 |
| [公开成分表](https://github.com/datasets/s-and-p-500-companies)与 [Wikipedia](https://en.wikipedia.org/wiki/List_of_S%26P_500_companies) | 标普 500 成分与部分变更 | 社区名单只支持当前查询，按份额类别保留证券。变更仅含所列事件，不推断公布日期。[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

新上游路径仍待生产网络逐项核验。恒生指数公司成分与权重和全市场机构反向索引没有内置可用源。可通过 `registerAdapter` 接入有权使用的数据。应用应自行确认数据展示、缓存及再分发权限。

## 质量、分页和 Agent

`sdk.capabilities.check('indices.constituents', { indexId: 'CN:CSI:000300', weights: 'required' })` 只检查本地适配器与配置。无法验证实时连通性和历史深度。

- 记录用 `evidenceIds` 引用 `evidence` 中的来源、版本、原文和获取时间。`coverage.partial` 表示查询有缺口，`truncated` 表示本次没有输出全部行。`withQuality` 附带脱敏尝试记录。合格源均失败时抛出 SDK 错误。
- 列表一般用 `pageSize` 和 `pageToken`，默认 50 行，最多 200 行。新闻以 `limit` 控制每页 1–100 条。除固定文件外，游标限同一 SDK 实例或 MCP 会话，最多保留 32 个，2 分钟到期。CLI 单次命令无法继续可变快照，请缩小区间。估值分位在分页前计算。
- 每次研究查询默认最多 30 次实际出站请求。大机构样本或长区间建议拆分。CLI 用逗号分隔多值，MCP 用字符串数组。`research` 和 `full` 包含这 12 个方法，`market` 包含事件与指数。
- `STOCK_SDK_CHECK_RESEARCH=1 pnpm health:check` 额外检查研究接口。`RUN_INTEGRATION=1 pnpm exec vitest run test/integration/research.int.test.ts` 单独执行实网样例。
