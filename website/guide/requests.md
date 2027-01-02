# 请求治理与缓存

## 约束每次请求和整个任务

`timeout` 限制单次请求的毫秒数。重试、排队和切源会增加总耗时。下例同时为查询设置 12 秒的取消信号，退出前关闭 SDK 释放连接。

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

## 如何调整参数

- `maxRetries` 为首次尝试后的重试次数。`0` 关闭请求重试，仍可切源。仅允许某个来源时，在支持路由的方法上传 `{ source: 'tencent' }`。
- `requestsPerSecond` 控制每秒令牌补充速度，`maxBurst` 限制突发量。持续限流时先降低并发与频率。
- 连续失败达到 `failureThreshold` 后触发熔断，`resetTimeout` 毫秒后允许探测。`providerPolicies` 可按源覆盖策略。`routing.disabledProviders` 用来禁用指定源。通过该配置或 `overseas: false` 禁用的源，即使在 `source` 中点名也不会访问。
- `financialTTL` 与 `corporateTTL` 都以毫秒计，默认 6 小时。这里的缓存用于支持缓存的财务和公司数据，行情时效另见[数据质量](/guide/quality)。内存缓存只在当前进程有效。

## 复用服务和解析器

独立服务复用已有 SDK 的路由或请求客户端。两个解析函数只解析传入文本，不执行脚本，也不发请求。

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
