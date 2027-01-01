# Data quality and errors

Check whether the request succeeded, then inspect coverage. This simulated excerpt shows one of two requested quotes.

```json
{"requested":2,"returned":1,"missingSymbols":["CN:000001"],"partial":true,"degraded":false,"truncated":false,"cacheHit":false}
```

| Field | How to interpret it |
|---|---|
| partial | Known gap. Compare only available data. Snapshot rankings are limited to coverage.observed |
| degraded | A fallback source contributed. Coverage can still be complete |
| truncated | The output budget or pagination limited the displayed rows. Narrow the query or request another page |
| cacheHit | At least one routed result came from cache. Unknown is null |
| asOf | UTC range of known quote times. Each timestamp is in milliseconds |
| fetchedAt | Completion time for this call. Interpret trading dates in the market timezone |

Use `sdk.withMeta(fn)` for raw routing details. `sdk.withQuality(fn)`, `--quality` and new MCP tools summarize results. Older tools retain the first content block and append notices about gaps. Set `STOCK_SDK_MCP_QUALITY=1` to opt legacy tools into the same envelope.

## Quote freshness

Use these calls with the `sdk` instance from [Get started](/en/guide/start). Set `maxAge` in milliseconds. Each quote reports `delaySeconds` in seconds.

```ts
const result = await sdk.withQuality(() => sdk.quotes.get(['CN:600519', 'US:AAPL'], {
  freshness: 'latest', maxAge: 60_000, allowStale: false,
}))
const routes = sdk.capabilities.describe('kline.history', { market: 'US', adjust: 'qfq' })
const access = sdk.capabilities.check('reference.indexWeights')
```

By default the first valid quote wins. With `freshness: 'latest'`, the SDK checks other eligible sources for stale or undated quotes. If none qualifies, the symbol remains in `missing`. Set `allowStale: true` to retain the most recent available fallback. During trading the clock uses the current time. During breaks and closures it uses the last session close. Missing times or an unknown trading calendar produce `stale: null`. Freshness does not establish real-time data rights.

`capabilities.list()`, `describe()` and `check()` inspect local configuration and runtime statistics. Query the provider to confirm access and coverage for a date.

## Inspect coverage

`withQuality(fn, { minBars, listedOn, suspendedDates, expectedRows })` lets you specify the required history length, listing date, known suspensions and expected page size. Inspect `meta.issues` for missing days, invalid OHLC values, duplicate bars, incomplete financial statements and short samples. The SDK does not fill gaps. Check `meta.status` for empty results.

## Handling errors

Daily history uses strict forward adjustment by default. Check source capabilities before changing the adjustment basis. Fix inputs on `INVALID_ARGUMENT` or `INVALID_SYMBOL`. Wait on `RATE_LIMITED` or `CIRCUIT_OPEN`. If every source fails, the SDK throws and MCP returns `isError`. Inspect `_meta.details.routeAttempts` for network codes and HTTP statuses.
