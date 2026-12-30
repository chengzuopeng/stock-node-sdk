# stock-node-sdk

面向 AI Agent 和 Node.js 开发者的金融数据 SDK。通过 MCP、CLI 和 TypeScript API 查询 A 股、港股、美股行情及相关金融数据。调用方默认无需指定数据源，SDK 按查询条件选择可用数据源，并为支持多源的接口提供自动切换。

**独立开发版 `0.1.0-beta.4` 尚未发布。** npm 的 `stock-node-sdk@beta` 目前为 `0.1.0-beta.3`。要使用新功能，请按下方的本地开发步骤构建源码。[迁移记录](docs/migration.md)保留了源码基线和作者信息。现有 npm Beta 版本仍来自 [stock-sdk 单仓双包工程](https://github.com/chengzuopeng/stock-sdk/tree/20970b5b5e90f2bf42986ce66c61046c5f7f691e/packages/stock-node-sdk)。

## 设计与迁移

- [版本记录](website/guide/releases.md) · [Releases](website/en/guide/releases.md)
- [独立仓库设计与迁移方案](docs/design.md)
- [市场扩展与统一查询](docs/design.md#市场扩展与统一查询)
- [Agent 如何识别数据缺失](docs/design.md#面向-agent-的数据契约)
- [迁移顺序与验收标准](docs/design.md#迁移顺序与验收标准)

## 使用现有 Beta

在 Node.js 18.17 或更高版本中，可以直接启动基于标准输入输出的 MCP 服务。

```sh
npx -y stock-node-sdk@beta mcp
```

也可以先通过 CLI 查询单只股票的行情。

```sh
npx -y stock-node-sdk@beta quotes cn 600519 --pretty
```

[npm 包](https://www.npmjs.com/package/stock-node-sdk) · [Beta 3 指南](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/website/guide/node-sdk.md) · [Beta 3 API](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/website/api/node-extensions.md) · [Beta 3 guide](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/website/en/guide/node-sdk.md) · [Beta 3 API in English](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/website/en/api/node-extensions.md) · [浏览器直连版 stock-sdk](https://github.com/chengzuopeng/stock-sdk)

## 本地开发

使用 Node.js 22+ 和 pnpm 10.34.4，SDK 运行时仍支持 Node.js 18.17+。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test
pnpm test:pack
node dist/cli.js mcp
```

默认测试使用离线样本。单独运行 `pnpm test:integration` 会访问真实上游，部分接口需要用户自己的数据源授权。

## 统一查询（开发版）

```ts
import { StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const { quotes, missing } = await sdk.quotes.get([
    { market: 'CN', code: '600519' }, 'HK:00700', 'US:AAPL'
  ])
  const bars = await sdk.kline.history({ market: 'US', symbol: 'AAPL', period: 'daily' })
  console.log(quotes, missing, bars.at(-1))
} finally {
  await sdk.close()
}
```

`sdk.markets.list()` 列出当前实例的市场、时区、默认币种、交易所和可查询能力。`A` 是 `CN` 的别名。报价按请求顺序返回，重复输入只取数一次，缺失项在 `missing` 中。无法消除的同码歧义要求指定市场或交易所。日历对已公布范围外的年份返回 `undefined`。

扩展时用 `sdk.markets.register(definition)` 注册市场，再用 `sdk.registerAdapter()` 注册对应能力。以测试中的 JP 为例，`quotes.jp` 接受 `{ codes }` 并返回 `MarketQuoteRow[]`，`kline.jp.history` 接受 `{ symbol, options, security }` 并返回 `MarketBar[]`。详见[第四市场的离线样本](test/contract/markets.test.ts)。目前仅内置 CN、HK、US。

### 统一行情与分时

```ts
const quotes = await sdk.quotes.get(['CN:600519', 'HK:00700', 'US:AAPL'], {
  fields: ['prevClose', 'open', 'high', 'low', 'volume', 'amount', 'marketCap', 'peTTM', 'pb'],
})
const bars = await sdk.kline.minute({ symbol: 'HK:00700', period: '5', adjust: '' })
const today = await sdk.kline.intraday({ symbol: 'US:AAPL', extended: true })
const batch = await sdk.kline.batch(['CN:600519', 'US:AAPL'], {
  startDate: '2025-01-01', endDate: '2026-10-30', adjust: 'qfq', concurrency: 2,
})
```

`fields` 在基础报价上选择附加字段。统一报价和新分钟接口的成交量以股计，成交额、市值和价格使用交易币种，换手率和涨跌幅用百分数。买一、卖一为价格。来源缺字段返回 `null`，交易状态未知为 `unknown`。普通市盈率和滚动市盈率分开提供。旧版分市场接口与历史 K 线保留已有单位。

分钟线支持 1、5、15、30、60 分钟，时间按交易所当地时区解释。默认不复权，一分钟仅支持不复权。`intraday` 默认最近一个交易日，`ndays` 可取 1 至 5。可用的分钟历史受上游保存期限约束。港美股增加 Yahoo 不复权备源，美股可用 `extended: true` 单独请求包含盘前盘后的数据。请求指定复权时，只尝试支持该口径的来源。

`batch` 按输入顺序返回 `items`，每个标的单独给出 `bars` 和 `error`，单次上限 100 个标的，并发 1 至 8。日线给出起止日期且跨度大于 365 天时自动分段，重叠区间价格冲突触发整段切源。未获得报价的日期不会自动补齐。用 `withQuality` 检查日线缺口。

### 在同一批行情上分页

```ts
const snapshot = await sdk.market.snapshot({ market: 'CN', ttlMs: 60_000 })
const query = { snapshotId: snapshot.id, sortBy: 'changePercent', limit: 20 } as const
const first = await sdk.screener.query({ ...query, page: 1 })
const second = await sdk.screener.query({ ...query, page: 2 })
const breadth = await sdk.agent.marketOverview({ snapshotId: snapshot.id })
```

首次 `screenStocks` 或 `screener.query` 也会返回 `snapshotId`。同一个 SDK 实例或常驻 MCP 会话内，分页可复用该 ID，跨 CLI 进程不可复用。每个实例最多保存 8 份快照，默认保留 60 秒，最长 5 分钟。到期、被淘汰或清理后查询会报错，需要从第一页重新开始。覆盖范围只包含实际取得、去重后的有效报价，`asOf` 给出观测时间范围。

## 公司研究、指数和持仓

[研究接口指南](docs/research.md) 包含公司资料、财务指标、历史估值与分位、事件日历、指数成分及变更、披露持仓和个股新闻的调用示例与覆盖限制。

```ts
const result = await sdk.withQuality(() =>
  sdk.valuation.percentiles('CN:600519', {
    years: 5, fields: ['peTTM', 'pb'], endDate: '2026-11-30'
  })
)
console.log(result.data.items, result.meta.status)
```

查看 `validCount`、`coverageRatio` 和 `reason` 后再引用分位。未知的最新值、缺少的历史和无法确定的换算率都可能导致结果为空。

### 沪深北个股与市场情绪（开发版）

```ts
const boards = await sdk.board.byStock(['600519', '000001'])
const reasons = await sdk.board.concept.byStock(['600519'], { conceptSource: 'ths' })
const capital = await sdk.reference.shareCapital('600519', { pageSize: 5 })
const listings = await sdk.reference.listingDates({ symbol: '600519' })
const popularity = await sdk.sentiment.popularity({ pageSize: 10, includeQuotes: false })
const stocks = await sdk.sentiment.hotStocks({ includeAnalysis: true })
const sectors = await sdk.sentiment.hotBoards({ type: 'industry' })
```

个股概念默认取东财精准概念，同花顺需显式选择。两套分类不会互相回退。人气排名与补充行情分别标注来源，报价缺失时保留排名。详见[字段含义与分页规则](website/api/details.md)。

## 识别部分结果

`await sdk.withQuality(() => sdk.quotes.cn(['600519', '000001']))` 或 CLI 加 `--quality` 得到 `{ data, meta }`。查看 `missingSymbols` 和 `partial`，再决定哪些股票能参与比较。`degraded` 表示选用了备源，`truncated` 表示输出经过裁剪。报价的 `asOf` 是观测时刻范围，`fetchedAt` 是本次调用完成时间。无法获知的时间、请求数或路由缓存状态为 `null`。

新 MCP 统一查询工具默认输出上述结构。已有工具保持首段数据格式，缺失时追加可读提示，路由摘要放在 `_meta`。设置 `STOCK_SDK_MCP_QUALITY=1` 可让已有工具也使用结构化输出。

### 时效与能力发现

```ts
const result = await sdk.withQuality(() => sdk.quotes.get(['CN:600519', 'US:AAPL'], {
  freshness: 'latest', maxAge: 60_000, allowStale: false,
}))
const routes = sdk.capabilities.describe('kline.history', { market: 'US', adjust: 'qfq' })
const access = sdk.capabilities.check('reference.indexWeights')
```

默认保留各标的第一条有效报价。`latest` 逐个补查过期和时间未知的报价。全部来源耗尽后，默认将它们列入 `missing`，设置 `allowStale: true` 可保留可取得的最近报价。交易期间从当前时刻计算延迟，午休及休市期间以最近收盘为准。盘前盘后行情依赖来源明示。`delaySeconds` 以秒计，`maxAge` 以毫秒计。缺时间或交易日历时，`stale` 为 `null`。报价新鲜不代表已获得实时行情授权。

`withQuality(fn, { minBars, listedOn, suspendedDates, expectedRows })` 的可选参数用于说明所需样本数、已知上市日期、停牌日、当前页应有条数。`meta.issues` 区分日线缺口、异常 OHLC、重复、报表缺项和样本不足，不会自动填数。无数据时查看 `status`，调用失败仍保留原有异常。`capabilities.list()`、`describe()` 和 `check()` 只读本地配置与运行统计，具体日期是否有记录和账户是否获得权限仍需查询上游。

`pnpm health:check` 独立检查三地各报价源，在 `.health/` 保存最近 30 次脱敏统计。工作日定时任务缺少下一年度日历时会提示续期。A 股日历更新时，按交易所公告在 `src/adapters/sseCalendar.ts` 添加全年休市区间和原文链接，运行单测校验日期、顺序与重叠。超出已公布范围时保持未知。

## 按任务选择工具

MCP 服务读取 `STOCK_SDK_MCP_TOOLS`。开发版默认 `core` 启用 37 个工具，包含 Beta 3 的 32 个工具。也可选 `market`、`research`、`technical`、`screening`、`macro`、`full` 或逗号分隔的工具名。仅在依赖齐全时显示对应 Prompt。

```sh
STOCK_SDK_MCP_TOOLS=screening node dist/cli.js mcp
node dist/cli.js agent compareStocks CN:600519 HK:00700 US:AAPL --fields price,changePercent --quality
node dist/cli.js agent screenStocks --market CN --minChange 2.5 --pageSize 20 --quality
```

`sdk.agent` 提供个股概览、跨市场比较、市场概览、财务摘要、近期公告、板块表现和选股。复合查询在本机投影字段、排序和分页，每页最多 50 条。市场排名只代表有效报价的覆盖范围。以 `coverage.observed`、`matched` 和 `returned` 区分已获取、筛选命中和实际返回的数量。

## 独立文档与 Playground

```sh
pnpm build
pnpm docs:generate
pnpm build:docs
pnpm dev:docs
# 在另一个终端启动本地查询
node dist/cli.js playground
```

[中文入口](website/index.md) · [English](website/en/index.md) · [MCP 配置](website/mcp/index.md) · [数据口径](website/guide/quality.md) · [Agent 工具](docs/agent-tools.md)

在文档站的 Playground 选择「带模拟样本」，可试用 31 个工具和 6 组研究场景。所有工具都能生成 TypeScript、CLI 和 MCP 调用。在线演示只使用合成数据，参数超出样本范围时会显示提示。切换到「诊断」可查看数据缺失、来源尝试与截断信息。

本地版由开发版 CLI 提供，默认监听 `127.0.0.1` 随机端口。安装独立 tarball 后也可运行 `stock-node-sdk playground`。打开终端输出的地址，点击「本机查询」才能发起实际调用。提供方凭据仅从启动进程的环境读取。详见[使用说明](website/guide/cli.md#playground)。

先构建 SDK 和文档站，再用 `pnpm test:playground` 检查两种模式。测试需要 Chromium，可通过 `CHROMIUM_PATH` 指定路径。

变更方法或工具后运行 `pnpm docs:generate`，提交更新的中英文索引。CI 运行 `pnpm docs:check` 核对注册表、参数示例与索引，构建产物含 `tools.json`、`llms.txt` 和 `llms-full.txt`。
