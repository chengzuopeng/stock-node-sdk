# stock-node-sdk

[![npm beta](https://img.shields.io/npm/v/stock-node-sdk/beta?label=npm%20beta)](https://www.npmjs.com/package/stock-node-sdk?activeTab=versions)
[![CI](https://github.com/chengzuopeng/stock-node-sdk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chengzuopeng/stock-node-sdk/actions/workflows/ci.yml)
[![Node.js ≥18.17](https://img.shields.io/badge/Node.js-%3E%3D18.17-43853D)](https://nodejs.org/)
[![ISC](https://img.shields.io/badge/license-ISC-00795b)](LICENSE)

**用 Node.js 或 AI Agent 查询 A 股、港股和美股。** 一次查询可以同时拿到茅台、腾讯和苹果的报价。某只股票缺数据时，SDK 会向可用备源补查，并告诉你哪些标的仍然缺失。

[English](README_EN.md) · [快速开始](#快速开始) · [接入 MCP](#接入-mcp) · [Playground](#playground) · [功能一览](#功能一览) · [API 索引](website/api/index.md) · [版本记录](website/guide/releases.md)

<!-- sdk-summary:start -->
**仓库版本 0.1.0-beta.6** · 154 个 SDK 方法 · 153 个 MCP 工具（默认启用 37 个） · 3 个内置市场 · 支持 ESM、CommonJS 和 TypeScript
<!-- sdk-summary:end -->

网页需要直接取行情、无需部署后端时，推荐 [stock-sdk](https://github.com/chengzuopeng/stock-sdk)。开发 Agent、定时任务或服务端应用时，推荐 **stock-node-sdk**。Node.js 能接入更多受浏览器跨域等限制的公开数据源，并按标的补查缺失行情。内置源无需申请密钥。

[行情与 K 线](website/api/quotes-kline.md) · [指标、选股与回测](website/api/analysis.md) · [请求治理](website/guide/requests.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/playground-dark-zh.webp">
  <img src="docs/images/playground-hero-zh.webp" alt="Playground 中的贵州茅台模拟日 K 线，含 MA5、MA20 和成交量">
</picture>

*Playground 实际界面。图中使用模拟数据。[查看对比、研究和诊断截图](#playground)*

## 快速开始

需要 Node.js 18.17+。安装时请指定 `beta` 标签。先查询一个已知的美股半日市，无需行情源凭据。

```sh
npm install stock-node-sdk@beta
npx stock-node-sdk --version
npx stock-node-sdk calendar sessions --market US --startDate 2026-11-27
```

结果应包含 `"kind": "half_day"`，纽约当地收盘时间为 `13:00`。查询实时行情可用 `npx stock-node-sdk quotes cn 600519 --pretty`，这条命令会访问上游。

> **先看版本。** 如果安装到的是 `0.1.0-beta.3`，可使用上面的命令、下方分市场报价和默认 MCP 配置。统一查询、任务工具组和 Playground 从 `0.1.0-beta.4` 开始提供，可[从源码运行](#playground)。

### JavaScript / TypeScript

把下面的代码保存为 `demo.mjs`，运行 `node demo.mjs`。查询其他市场时，改用 `sdk.quotes.hk(['00700'])` 或 `sdk.quotes.us(['AAPL'])`。

```js
import { StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const rows = await sdk.quotes.cn(['600519', '000001'])
  console.table(rows, ['code', 'name', 'price', 'source'])
} finally {
  await sdk.close()
}
```

### 跨市场查询与数据质量

在安装了上述版本或更高版本的项目中或[构建后的仓库根目录](#playground)运行下面的示例。比较涨跌幅时先看缺了哪些股票，再看每条报价的来源和时效。

```js
import { StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const { data, meta } = await sdk.withQuality(() =>
    sdk.quotes.get(['CN:600519', 'HK:00700', 'US:AAPL'])
  )
  console.table(data.quotes, ['code', 'currency', 'changePercent', 'source', 'freshnessStatus'])
  console.log(meta.status, meta.missingSymbols, meta.degraded)
} finally {
  await sdk.close()
}
```

`degraded: true` 表示用过备源，数据仍可能齐全。`partial: true` 表示有缺口。`asOf` 是已知报价的观测时间范围，`fetchedAt` 是本次查询完成时间。详见[数据质量与错误](website/guide/quality.md)。

## 接入 MCP

客户端用 `npx -y stock-node-sdk@beta mcp` 启动服务，通过标准输入输出通信。以下配置使用默认工具组。连接后可以问「查一下贵州茅台和中国平安的最新报价，列出各自的数据源」。

**Codex** · 写入 `~/.codex/config.toml`。

```toml
[mcp_servers.stock]
command = "npx"
args = ["-y", "stock-node-sdk@beta", "mcp"]
```

**Claude Desktop / Cursor** · 合并到已有的 MCP 配置中。

```json
{
  "mcpServers": {
    "stock": {
      "command": "npx",
      "args": ["-y", "stock-node-sdk@beta", "mcp"]
    }
  }
}
```

**OpenClaw** · 使用支持 stdio 的 MCP 客户端或 mcporter 桥接。使用 mcporter 时，把上面的 JSON 合并到它的配置，运行 `mcporter list stock` 检查工具是否可见。

**`get_quotes` 和 `compare_stocks` 需要切换工具组**。按任务设置 `STOCK_SDK_MCP_TOOLS`，再重启 MCP 服务。[源码版配置示例](website/mcp/index.md) · [完整工具目录](website/mcp/tools.md)

| 想问 Agent 的问题 | 工具组 | 工具 |
| --- | --- | --- |
| 对比茅台、腾讯和苹果的涨跌幅，列出未取得报价的股票。 | `market` | `compare_stocks` |
| 筛选涨幅至少 5% 的 A 股，按涨幅列出前 10 只，并说明覆盖范围。 | `screening` | `screen_stocks` |
| 茅台的滚动市盈率在近五年处于什么分位？有效样本有多少？ | `research` | `get_valuation_percentiles` |

## Playground

在仓库版中体验 31 个模拟示例和 6 组研究场景。源码构建推荐 Node.js 22 和 pnpm 10.34.4。

```sh
git clone https://github.com/chengzuopeng/stock-node-sdk.git
cd stock-node-sdk
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js playground
```

打开终端打印的 `127.0.0.1` 地址。默认显示模拟预览，点击「本机查询」才执行 SDK。可切换 TypeScript、CLI、MCP 复制调用代码。已安装支持 Playground 的版本时，直接运行 `npx stock-node-sdk playground`。

<details>
<summary>跨市场对比 · 同时查看涨跌幅和交易币种</summary>

![对比茅台、腾讯和苹果的模拟涨跌幅](docs/images/playground-compare-zh.webp)

</details>

<details>
<summary>研究场景 · 从公司资料到财务、估值和持仓</summary>

![六组可逐步执行的研究场景](docs/images/playground-recipes-zh.webp)

</details>

<details>
<summary>查询诊断 · 主源超时后，哪些标的仍缺失？</summary>

![模拟请求三只股票，备源返回两只，诊断列出缺失的苹果和每次来源尝试](docs/images/playground-quality-zh.webp)

</details>

## 功能一览

| 任务 | 常用入口 |
| --- | --- |
| 报价、日线、分时与批量历史 | `quotes.get` · `kline.history` · `kline.minute` · `kline.intraday` · `kline.batch` |
| 快照、条件选股与市场概览 | `market.snapshot` · `screener.query` · `agent.marketOverview` |
| 公司研究、历史估值与披露 | `company.profile` · `financial.metrics` · `valuation.percentiles` · `news.announcements` |
| 指数成分、机构持仓与事件 | `indices.constituents` · `holdings.positions` · `calendar.events` |
| A 股板块、股本与市场情绪 | `board.byStock` · `reference.shareCapital` · `sentiment.hotStocks` |
| 技术指标、交易信号与回测 | `kline.withIndicators` · `kline.signals` · `backtest`（从 `stock-node-sdk/screener` 导入） |

[市场与行情示例](website/guide/markets.md) · [公司研究与持仓](docs/research.md) · [财报与参考数据](website/api/details.md) · [CLI](website/guide/cli.md) · [Agent 工具](docs/agent-tools.md)

## 公开数据源与覆盖范围

内置源无需注册或申请 API Key。SDK 按市场、字段和复权口径自动选源。用 `sdk.capabilities.check('macro.series', { series: 'SOFR' })` 检查本地路由。网络可达性、历史深度和限流以实际响应为准。

| 数据 | 主要来源与限制 |
| --- | --- |
| A 股 | 沪深北交易所名录、东方财富估值与事件、新浪后复权因子。`batch.cnDaily` 只返回最近收盘快照，`batch.cnHistory` 可从通达信日线包读取历史数据 |
| 历史行情和期权 | TickFlow 为中美港日、周、月线提供备源。`options.usChain` 按到期日查询 Nasdaq 美股期权链，报价有延时 |
| 披露与持股 | `company.disclosures` 按日期查询中美港公告及原文链接。`holdings.ccass` 按参与者编号比较港股两日持股。见[查询示例与数据口径](website/api/details.md) |
| 指数与持仓 | 中证 A500、科创 50 等最新成分和权重，标普 500 当前及历史成员，天天基金持仓与 SEC 13F |
| 港美股 | 东方财富和 Nasdaq 公司资料、Yahoo 美股拆股与港美股近期英文新闻。普通美股日线用 `kline.us` 或 `kline.history` |
| 基金净值 | `fund.navHistory` 默认从东财获取，腾讯提供单位和累计净值备源 |
| 汇率与宏观 | ECB 日度汇率和 Frankfurter 备源，美国利率、就业和物价，世界银行年度 GDP、通胀及人口。宏观数据仅提供当前修订值 |

SEC 请求请通过 `SEC_USER_AGENT` 提供有效联系信息。使用、缓存和再分发前请核对提供方条款。示例不构成投资建议。新接入的公开源请先[从源码运行](#playground)。

## 开发与贡献

按上面的步骤安装依赖后，在仓库根目录运行以下检查。提交修改前请补充相应测试，保留现有 SDK、CLI 和 MCP 调用方式。

```sh
pnpm typecheck
pnpm build
pnpm test
pnpm test:pack
```

`pnpm test` 使用离线样本。`pnpm test:integration` 和 `pnpm health:check` 会访问真实上游。修改 `src/spec` 后依次运行 `pnpm docs:generate`、`pnpm build:docs` 和 `pnpm test:playground`。后者需要 Chromium，可用 `CHROMIUM_PATH` 指定路径。运行 `pnpm dev:docs` 预览[文档站](website/index.md)。

[贡献与反馈](https://github.com/chengzuopeng/stock-node-sdk/issues) · [设计](docs/design.md) · [迁移记录](docs/migration.md) · [浏览器端 stock-sdk](https://github.com/chengzuopeng/stock-sdk)

在 GitHub Actions 的 **Daily market data checks** 中手动勾选 `public_coverage`，可逐个检查免注册接口并对账。这会下载完整通达信日线包。定时巡检和普通 PR CI 均不下载该文件。单独勾选 `reference_coverage` 可只核对指数、基金净值、汇率和宏观指标，无需下载通达信数据包。完整联调分成日线、期权与披露、指数与宏观三组。某组出错时可在 Actions 中仅重跑失败的任务。

手动联调时，通达信连接超时或 Nasdaq 期权链暂时返回 `null` 时最多再试两次。访问被拒、响应格式错误和字段对账不一致会直接报错。

## 许可证

[ISC](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.txt)
