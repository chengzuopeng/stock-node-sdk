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

## 处理错误

日线默认严格前复权。缺少相应能力时，检查源是否支持该口径。不要为了得到结果改成不复权。发生 `INVALID_ARGUMENT` 或 `INVALID_SYMBOL` 时先修正请求。`RATE_LIMITED` 或 `CIRCUIT_OPEN` 表示应等待，避免立即重复调用。所有源失败时 SDK 抛出错误，MCP 返回 `isError`。使用 `_meta.details.routeAttempts` 查看网络错误码和 HTTP 状态。
