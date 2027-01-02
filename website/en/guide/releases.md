# Releases

## 0.1.0-beta.6

All built-in providers use public endpoints without registration or API keys. This release includes 154 SDK methods and 153 MCP tools. The 37 default tools are unchanged.

### Migration

- Removed the Tushare Pro, FRED, FMP and Alpaca adapters. Remove the `tushare`, `fredApiKey`, `fmpApiKey` and `alpaca` settings and any explicit selections of these providers.
- Removed `kline.usBars` and its CLI and MCP entries. Use `kline.us` or `kline.history` for daily US bars. These methods do not support selecting SIP or IEX.
- `batch.cnDaily` and CSI weights use actual snapshot dates. Built-in macro series do not support historical vintages. Refresh fund filing IDs with `holdings.filings` and inspect `weightBasis` before comparing weights.
- Explicit `source` selections respect `routing.disabledProviders` and `overseas: false`. Fund NAV queries check required observation fields on every date.

### Features and fixes

- Added TDX historical batches, Nasdaq US option chains, company disclosures across all three markets and HK CCASS position changes. TickFlow provides a fallback for historical bars.
- Added CSI A500 and STAR 50 constituents and weights, historical S&P 500 membership, Tencent as a backup for fund NAV and Frankfurter as a backup for ECB rates.
- Added support for 13 US Treasury maturities and World Bank annual GDP, growth, inflation and population data via `macro.indicators`.
- Aligned trading calendars and US quotes across SDKs. Health checks now exercise automatic routing and track consecutive failures. See [public providers and coverage](/en/guide/markets) for restrictions.

## 0.1.0-beta.5

### Fixed

- Add the official 2027 A-share trading calendar based on the [SSE holiday notice](https://www.sse.com.cn/disclosure/announcement/general/c/c_20261223_10841920.shtml) and the matching SZSE notice. The year contains 243 trading dates and 122 closed dates, including holidays and compensatory work weekends.
- `calendar.marketStatus` now returns `closed` on 2027 exchange holidays rather than estimating from weekdays and regular trading hours. `calendar.sessions` supports official sessions spanning 2026–2027 and the entire 2027 calendar year.
- Update the documented calendar coverage and add regression tests for the full year, holidays, the year boundary, and other markets. The Hong Kong and US calendar data and public API remain unchanged.

## 0.1.0-beta.4 · First release from the standalone repository

This build retains all 114 Beta 3 methods and adds 36, bringing the total to 150 SDK methods and 149 MCP tools, with 37 enabled by default. [Get started](/en/guide/start) with the npm version check and source build instructions.

### Added

- Register providers by market and query mainland Chinese, Hong Kong and US quotes, historical bars, batch history, minute bars and intraday data through common methods. Capture market snapshots and screen stocks.
- Look up company profiles, financial metrics, historical valuations and percentiles, indices and constituent changes, disclosed holdings, calendar events and stock news.
- Look up A-share boards, concepts, share capital and listing dates. Compare Eastmoney popularity with Tonghuashun hourly stocks and trending boards.
- Inspect provider capabilities, session-aware freshness and data quality. Agents can use five task profiles and seven composite queries.
- Explore mock data online or make live requests locally in the Playground, with charts, paging, mobile layouts and query diagnostics.

### Fixed

- Match Tencent US exchange suffixes without losing share classes and convert Sina US timestamps from Beijing to New York time. CNBC quotes with only a trading date return a `null` timestamp.
- Validate Eastmoney F10 pagination, align SEC 13F holdings fields and recognize US index identifiers when reading them back.
- Handle flat RSI and CCI inputs and retain intermediate precision for BIAS and MACD.
- Enforce cookie scope and wait for pending MCP requests when standard input closes.

## 0.1.0-beta.3

The migration baseline is upstream commit `20970b5`. Beta 3 ships 114 methods and 113 MCP tools, with improvements to CN history retries, cooldowns and diagnostics.
