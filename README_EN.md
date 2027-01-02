# stock-node-sdk

[![npm beta](https://img.shields.io/npm/v/stock-node-sdk/beta?label=npm%20beta)](https://www.npmjs.com/package/stock-node-sdk?activeTab=versions)
[![CI](https://github.com/chengzuopeng/stock-node-sdk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chengzuopeng/stock-node-sdk/actions/workflows/ci.yml)
[![Node.js ≥18.17](https://img.shields.io/badge/Node.js-%3E%3D18.17-43853D)](https://nodejs.org/)
[![ISC](https://img.shields.io/badge/license-ISC-00795b)](LICENSE)

**Query mainland Chinese, Hong Kong and US equities from Node.js or an AI agent.** Fetch Kweichow Moutai, Tencent and Apple in one call. If a provider misses a symbol, the SDK asks eligible fallback providers for the missing quotes and tells you which symbols remain unresolved.

[简体中文](README.md) · [Quick start](#quick-start) · [MCP setup](#mcp-setup) · [Playground](#playground) · [Features](#features) · [API reference](website/en/api/index.md) · [Releases](website/en/guide/releases.md)

<!-- sdk-summary:start -->
**Repository version 0.1.0-beta.6** · 154 SDK methods · 153 MCP tools (37 enabled by default) · 3 built-in markets · ESM, CommonJS and TypeScript
<!-- sdk-summary:end -->

For a browser-only site that needs quotes without a backend, use [stock-sdk](https://github.com/chengzuopeng/stock-sdk). Choose **stock-node-sdk** for agents, scheduled jobs or services. Node.js can access more public providers and retry missing quotes across eligible sources without API keys.

[Quotes and bars](website/en/api/quotes-kline.md) · [Indicators, screening and backtesting](website/en/api/analysis.md) · [Request controls](website/en/guide/requests.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/playground-dark-en.webp">
  <img src="docs/images/playground-hero-en.webp" alt="Playground showing daily candles, 5-day and 20-day moving averages and volume for Kweichow Moutai">
</picture>

*Playground running with simulated data. [See comparisons, research workflows and diagnostics](#playground).*

## Quick start

Use Node.js 18.17+ and install the `beta` tag. Start with a known US half-day session. This query needs no market data credentials.

```sh
npm install stock-node-sdk@beta
npx stock-node-sdk --version
npx stock-node-sdk calendar sessions --market US --startDate 2026-11-27
```

Look for `"kind": "half_day"` and a closing time of `13:00` in New York. For a quote from a live provider, run `npx stock-node-sdk quotes cn 600519 --pretty`.

> **Check the installed version.** If you see `0.1.0-beta.3`, the commands above, the single-market example and default MCP configuration below work with that version. Cross-market queries, tool profiles and Playground require `0.1.0-beta.4` or later. You can [build from source](#playground).

### JavaScript / TypeScript

Save this as `demo.mjs` and run `node demo.mjs`. For other markets, call `sdk.quotes.hk(['00700'])` or `sdk.quotes.us(['AAPL'])`.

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

### Cross-market quotes and data quality

Run this example in a project with version `0.1.0-beta.4` or later or at the root of the [built repository](#playground). Before comparing percentage changes, check for missing symbols and inspect each quote’s source and freshness.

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

`degraded: true` means a fallback provider contributed. Coverage may still be complete. `partial: true` indicates a known gap. `asOf` spans known observation times, while `fetchedAt` records when the call finished. See [Data quality and errors](website/en/guide/quality.md).

## MCP setup

Your client runs `npx -y stock-node-sdk@beta mcp` and communicates over stdio. Both configurations below use the default tool set from npm. After connecting, try asking “Show the latest quotes for Kweichow Moutai and Ping An Insurance, with a source for each price.”

**Codex** · Add to `~/.codex/config.toml`.

```toml
[mcp_servers.stock]
command = "npx"
args = ["-y", "stock-node-sdk@beta", "mcp"]
```

**Claude Desktop / Cursor** · Merge into your existing MCP configuration.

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

**OpenClaw** · Use a stdio-capable MCP client or a bridge such as mcporter. For mcporter, merge the JSON above into its configuration and run `mcporter list stock` to check tool discovery.

**To use `get_quotes` or `compare_stocks`, select a tool profile** with `STOCK_SDK_MCP_TOOLS` and restart the MCP server. [Source build configuration](website/en/mcp/index.md) · [Tool directory](website/en/mcp/tools.md)

| Ask your agent | Profile | Tool |
| --- | --- | --- |
| Compare percentage changes for Moutai, Tencent and Apple. Flag missing quotes. | `market` | `compare_stocks` |
| Show the top 10 A shares up at least 5%, ranked by percentage gain. How many stocks did the data cover? | `screening` | `screen_stocks` |
| Where does Moutai’s trailing P/E sit in its five-year range? Report the percentile and valid sample count. | `research` | `get_valuation_percentiles` |

## Playground

Explore 31 simulated examples and six research workflows. Use Node.js 22 and pnpm 10.34.4 for the source build.

```sh
git clone https://github.com/chengzuopeng/stock-node-sdk.git
cd stock-node-sdk
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js playground
```

Open the `127.0.0.1` URL printed by the CLI. Previews use simulated data. Click **Run locally** to execute the SDK. Switch between TypeScript, CLI and MCP to copy the current call. With a compatible version installed, run `npx stock-node-sdk playground` directly.

<details>
<summary>Compare percentage changes and currencies across markets</summary>

![Simulated percentage changes for Moutai, Tencent and Apple](docs/images/playground-compare-en.webp)

</details>

<details>
<summary>Explore companies, valuations, indices and disclosed holdings</summary>

![Six step-by-step research workflows](docs/images/playground-recipes-en.webp)

</details>

<details>
<summary>Diagnose missing quotes after a provider timeout</summary>

![The fallback returned two of three simulated quotes. Diagnostics show the missing Apple quote and both provider attempts.](docs/images/playground-quality-en.webp)

</details>

## Features

| Task | Common methods |
| --- | --- |
| Quotes, daily bars, intraday data and batch history | `quotes.get` · `kline.history` · `kline.minute` · `kline.intraday` · `kline.batch` |
| Snapshots, stock screening and market breadth | `market.snapshot` · `screener.query` · `agent.marketOverview` |
| Companies, valuations and disclosures | `company.profile` · `financial.metrics` · `valuation.percentiles` · `news.announcements` |
| Indices, institutional holdings and events | `indices.constituents` · `holdings.positions` · `calendar.events` |
| A-share sectors, share capital and sentiment | `board.byStock` · `reference.shareCapital` · `sentiment.hotStocks` |
| Indicators, signals and backtesting | `kline.withIndicators` · `kline.signals` · `backtest` (import from `stock-node-sdk/screener`) |

[Market examples](website/en/guide/markets.md) · [Financial and reference data](website/en/api/details.md) · [CLI](website/en/guide/cli.md) · [Research guide in Chinese](docs/research.md) · [Agent tools in Chinese](docs/agent-tools.md)

## Public sources and coverage

Built-in sources need no account or API key. The SDK selects eligible providers by market, fields and adjustment. Use `sdk.capabilities.check('macro.series', { series: 'SOFR' })` to inspect local routing. Availability, history and rate limits depend on the provider.

| Data | Sources and limits |
| --- | --- |
| A shares | Exchange directories, Eastmoney valuations and events, and Sina cumulative factors. `batch.cnDaily` returns the latest verified close. `batch.cnHistory` reads historical prices from the TDX daily archive |
| History and options | TickFlow adds a fallback for daily, weekly and monthly bars across all three markets. `options.usChain` queries delayed US equity option quotes from Nasdaq by expiration |
| Filings and positions | `company.disclosures` finds filings by publication date in all three markets. `holdings.ccass` compares participant holdings in Hong Kong. See [examples and units](website/en/api/details.md) |
| Indices and holdings | Latest CSI weights and constituents including CSI A500 and STAR 50, current and historical S&P 500 members, public fund disclosures and SEC 13F |
| Hong Kong and US | Eastmoney and Nasdaq profiles, Yahoo split events and recent English news. Use `kline.us` or `kline.history` for US daily bars |
| Fund NAV | `fund.navHistory` uses Eastmoney and falls back to Tencent for unit and cumulative NAV |
| FX and macro | ECB daily reference rates with Frankfurter fallback, US rates, employment and prices, and World Bank annual GDP, inflation and population. Current revisions only |

Set `SEC_USER_AGENT` to include valid contact information for SEC requests. Check provider terms before use, caching or redistribution. Examples are not investment advice. Build from source to try the new feeds.

## Development and contributions

After installing dependencies as described above, run the following checks at the repository root. Include tests for changes and preserve existing SDK, CLI and MCP integrations.

```sh
pnpm typecheck
pnpm build
pnpm test
pnpm test:pack
```

`pnpm test` uses offline fixtures. `pnpm test:integration` and `pnpm health:check` contact real providers. After editing `src/spec`, run `pnpm docs:generate`, `pnpm build:docs` and `pnpm test:playground` in order. The last check requires Chromium. Set `CHROMIUM_PATH` to specify the executable. Run `pnpm dev:docs` to preview the [documentation site](website/en/index.md).

[Issues](https://github.com/chengzuopeng/stock-node-sdk/issues) · [Design in Chinese](docs/design.md) · [Migration history in Chinese](docs/migration.md) · [Browser SDK](https://github.com/chengzuopeng/stock-sdk)

Select `public_coverage` when running **Daily market data checks** manually in GitHub Actions to verify each public feed and reconcile fields. This downloads the full TDX archive. Scheduled checks and regular PR CI do not download it. Select only `reference_coverage` to check indices, fund NAV, FX and macro data without downloading the TDX archive. The full check runs daily prices, options and filings, and reference data as separate jobs. Use **Re-run failed jobs** to repeat only the affected checks.

The manual checks retry up to twice if the TDX connection times out or Nasdaq returns a transient `null` option chain. Access denials, schema errors and field mismatches fail immediately.

## License

[ISC](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.txt)
