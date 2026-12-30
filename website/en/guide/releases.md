# Releases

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
