# Markets and data sources

| Market | Symbol and default currency | Local time | Example quote sources |
|---|---|---|---|
| CN / A | CN:600519 · CNY | Asia/Shanghai | Tencent, Sina, Eastmoney |
| HK | HK:00700 · HKD | Asia/Hong_Kong | Tencent, Sina, Eastmoney, CNBC |
| US | US:AAPL · USD | America/New_York | Tencent, Sina, Eastmoney, Nasdaq, CNBC |

Routing is automatic. Pass `{ source: "tencent" }` to restrict sources. The router checks requested adjustments, periods and required fields. Inspect the actual source on each response. Distinguish default currency, reportingCurrency and tradingCurrency. Changes are percentages. Legacy full CN quotes express volume in lots and amount in ten thousand CNY. Check units before aggregating.

## Cross-market quotes and bars

The examples use a Beta 4 `sdk` instance from [Get started](/en/guide/start). Run each block before closing the instance. `sdk.markets.list()` lists available markets, exchanges and capabilities. Pass a market or exchange for ambiguous symbols. `quotes.get` fetches duplicate inputs once, preserves input order and reports missing symbols in `missing`.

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

- Select extra quote fields with `fields`. Unified quotes and minute bars report volume in shares. Prices, turnover amounts and market cap use the trading currency. Changes and turnover rates are percentages. Best bid and ask are prices. Missing fields return `null`, an unknown trading status returns `unknown`. P/E and trailing P/E are distinct. Existing market-specific calls and daily history retain their units.
- Minute intervals are 1, 5, 15, 30 and 60 minutes in exchange time. The default is unadjusted. One-minute bars require unadjusted data. `intraday` defaults to the most recent session and accepts `ndays` from 1 to 5. History depth depends on the provider. Yahoo can supply unadjusted HK and US bars. Extended hours require unadjusted US data.
- Batch history accepts 1–100 symbols and concurrency from 1 to 8. Each item keeps its input position and has `bars` and `error`. Daily ranges longer than 365 days with both dates set are split into pages. If overlapping prices disagree, the entire range is retried on an eligible fallback. Gaps remain visible. Check them with [withQuality](/en/guide/quality).

## Paginate over a single snapshot

```ts
const snapshot = await sdk.market.snapshot({ market: 'CN', ttlMs: 60_000 })
const query = { snapshotId: snapshot.id, sortBy: 'changePercent', limit: 20 } as const
const first = await sdk.screener.query({ ...query, page: 1 })
const second = await sdk.screener.query({ ...query, page: 2 })
const breadth = await sdk.agent.marketOverview({ snapshotId: snapshot.id })
```

`agent.screenStocks` and `screener.query` also return a `snapshotId`. Reuse it in the same SDK instance or persistent MCP session. Separate CLI processes cannot share snapshots. Each instance retains up to eight snapshots, for 60 seconds by default and five minutes at most. If a snapshot expires or is evicted, start again on page one.

For screening, `coverage.observed`, `matched` and `returned` count the distinct valid quotes observed, the matches and the rows on this page. A ranking only covers the observed set. The maximum page size is 50.

## Coverage and credentials

| Capability | Sources and requirements |
|---|---|
| CN daily bars | Eastmoney and Tencent support adjustments. Sina provides unadjusted history |
| Announcements | Eastmoney, CNINFO, HKEXnews and SEC depending on inputs |
| Index weights and A-share fund holdings | Tushare Pro requires `TUSHARE_TOKEN` and the relevant account entitlements |
| Company data, news and historical US market cap | Financial Modeling Prep requires `FMP_API_KEY` and an eligible plan |
| FX and macro | ECB reference rates. FRED observations require `FRED_API_KEY` |
| US feed-specific bars | Alpaca requires APCA_API_KEY_ID and APCA_API_SECRET_KEY |

Provide a valid contact in `secUserAgent` for SEC requests. Observe provider licensing, delay and rate limits. Keep credentials out of logs when using custom fetch or proxies.

## Add a market

Register symbol rules, exchanges, timezone, currency, capabilities and calendar per SDK instance with `sdk.markets.register()`. Add matching adapters with `sdk.registerAdapter()` for capabilities such as `quotes.jp` or `kline.jp.history`. JP is a test fixture only. Qualify ambiguous codes such as `7203` by market or exchange. Published calendars distinguish half days and closures and return `undefined` beyond known years.

The [JP test fixture](https://github.com/chengzuopeng/stock-node-sdk/blob/main/test/contract/markets.test.ts) illustrates two capabilities. `quotes.jp` accepts `{ codes }` and returns `MarketQuoteRow[]`. `kline.jp.history` accepts `{ symbol, options, security }` and returns `MarketBar[]`.

## Provider checks and calendar maintenance

Run `pnpm health:check` to check mainland, Hong Kong and US quotes. For each market, `quotes.get` first tries automatic routing with a maximum delay of 20 minutes from the current session time or most recent close. Each provider is then checked separately for symbol identity, required fields and freshness. A successful fallback leaves the individual provider results visible.

| Condition | Workflow result |
| --- | --- |
| No verified quote after automatic failover, invalid symbol, market, name or price, parse failure, or missing current-year calendar | Fail immediately |
| A provider times out, loses connectivity, throttles, denies access, returns a server error or no rows, or supplies stale or unverifiable data | Warn twice, then fail from the third consecutive occurrence for that provider. Recovery resets the streak |
| Outside continuous trading, a date alone matches the most recently completed session | Warn with `date_only`, reset the streak and keep the timestamp unknown |
| Next year's calendar is missing | Post a reminder |

The GitHub Actions job summary lists attempted providers, quote times, latency, failure streaks and availability over the last 30 runs. Availability counts verified `ok` results divided by samples for each check. A `date_only` result does not count as verified. Rerunning a GitHub run replaces its sample. Sanitized reports are stored in `.health/history.json` and `.health/latest.json` and uploaded as `market-data-checks`. A cache miss starts a new window. Optional research checks still fail immediately.

For mainland China, add the full set of exchange-announced closures and source links to `src/adapters/sseCalendar.ts`. Run `pnpm test` to check dates, ordering and overlaps. Leave unpublished years unknown.
