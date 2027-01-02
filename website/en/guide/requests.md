# Request controls and caching

## Bound requests and the whole job

`timeout` is in milliseconds per request. Retries, queuing and failover increase elapsed time. The example also passes a 12-second cancellation signal to the query and closes the SDK to release connections.

```ts
import { MemoryCacheStore, StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK({
  timeout: 4_000,
  retry: { maxRetries: 1 },
  rateLimit: { requestsPerSecond: 3, maxBurst: 3 },
  circuitBreaker: { failureThreshold: 5, resetTimeout: 30_000 },
  providerPolicies: { tencent: { timeout: 2_500, retry: { maxRetries: 0 } } },
  cache: { store: new MemoryCacheStore(), financialTTL: 3_600_000 },
})
try {
  const signal = AbortSignal.timeout(12_000)
  const { data, traces } = await sdk.withMeta(() => sdk.quotes.cn(['600519'], { signal }))
  console.log(data.length, traces.map(t => t.attempts))
} finally {
  await sdk.close()
}
```

## Tune the policy

- `maxRetries` counts retries after the initial attempt. Zero disables retries while allowing failover. Pass `{ source: 'tencent' }` on routed calls to pin a source.
- `requestsPerSecond` sets the token refill rate and `maxBurst` caps bursts. Reduce concurrency and request frequency when throttled.
- `failureThreshold` consecutive failures trip the breaker. Probes resume after `resetTimeout` milliseconds. Use `providerPolicies` to override settings or `routing.disabledProviders` to disable sources. An explicit `source` cannot re-enable providers disabled by this setting or by `overseas: false`.
- `financialTTL` and `corporateTTL` are in milliseconds and default to six hours. These settings apply to cacheable financial and company data. For quotes, see [freshness](/en/guide/quality). Memory storage lasts only for this process.

## Reuse services and parsers

Standalone services reuse the SDK router or HTTP client. Both parsers read text without executing the script or making a request.

```ts
import {
  StockNodeSDK, TradingCalendarService, FundService, parseJsVars, extractJsonFromJsonp,
} from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const market = new TradingCalendarService(sdk.router)
  const funds = new FundService(sdk.client)
  console.log(await market.isTradingDay('2027-01-04'), await funds.getFundProfile('000001'))
  console.log(parseJsVars<{ prices: number[] }>('var prices=[10,11];', ['prices']))
  console.log(extractJsonFromJsonp('callback({"count":2});'))
} finally {
  await sdk.close()
}
```
