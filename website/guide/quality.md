# 数据质量与错误

先看请求是否成功，再检查覆盖范围。下面是两只股票中只取到一只的模拟摘要。

```json
{"requested":2,"returned":1,"missingSymbols":["CN:000001"],"partial":true,"degraded":false,"truncated":false,"cacheHit":false}
```

| 字段 | 如何解读 |
|---|---|
| partial | 已知缺口。仅能对已有数据做比较。全市场快照用 coverage.observed 标明实际范围 |
| degraded | 使用备源，可能已补齐全部证券 |
| truncated | 因输出预算或分页只显示部分数据。缩小范围或翻页 |
| cacheHit | 至少一个路由结果来自缓存。无法判断时为 null |
| asOf | 已知报价时间的 UTC 范围。逐行 timestamp 为毫秒 |
| fetchedAt | 此次调用完成时间。交易日和报告期按各市场本地日期理解 |

使用 `sdk.withMeta(fn)` 查看底层路由。`sdk.withQuality(fn)`、`--quality` 和新 MCP 工具提供汇总。旧工具首段保留原始格式，缺失时追加可读提示。仅设置 `STOCK_SDK_MCP_QUALITY=1` 会让旧工具也使用统一结构。

## 报价时效与能力发现

下例使用[快速开始](/guide/start)中的 `sdk`，请在关闭实例前执行。

```ts
const result = await sdk.withQuality(() => sdk.quotes.get(['CN:600519', 'US:AAPL'], {
  freshness: 'latest', maxAge: 60_000, allowStale: false,
}))
const routes = sdk.capabilities.describe('kline.history', { market: 'US', adjust: 'qfq' })
const access = sdk.capabilities.check('reference.indexWeights')
```

默认保留各标的第一条有效报价。`latest` 逐个补查过期和时间未知的报价。全部来源耗尽后，默认将它们列入 `missing`，设置 `allowStale: true` 可保留可取得的最近报价。交易期间从当前时刻计算延迟，午休及休市期间以最近收盘为准。盘前盘后行情依赖来源明示。`delaySeconds` 以秒计，`maxAge` 以毫秒计。缺时间或交易日历时，`stale` 为 `null`。报价新鲜不代表已获得实时行情授权。

## 检查数据覆盖范围

`withQuality(fn, { minBars, listedOn, suspendedDates, expectedRows })` 的可选参数用于说明所需样本数、已知上市日期、停牌日、当前页应有条数。`meta.issues` 区分日线缺口、异常 OHLC、重复、报表缺项和样本不足，不会自动填数。无数据时查看 `status`，调用失败仍保留原有异常。`capabilities.list()`、`describe()` 和 `check()` 只读本地配置与运行统计，具体日期是否有记录和账户是否获得权限仍需查询上游。

## 处理错误

日线默认严格前复权。缺少相应能力时，检查源是否支持该口径。不要为了得到结果改成不复权。发生 `INVALID_ARGUMENT` 或 `INVALID_SYMBOL` 时先修正请求。`RATE_LIMITED` 或 `CIRCUIT_OPEN` 表示应等待，避免立即重复调用。所有源失败时 SDK 抛出错误，MCP 返回 `isError`。使用 `_meta.details.routeAttempts` 查看网络错误码和 HTTP 状态。
