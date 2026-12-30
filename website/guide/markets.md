# 市场与数据源

| 市场 | 标识与默认币种 | 交易时区 | 报价源示例 |
|---|---|---|---|
| CN / A | CN:600519 · CNY | Asia/Shanghai | Tencent, Sina, Eastmoney |
| HK | HK:00700 · HKD | Asia/Hong_Kong | Tencent, Sina, Eastmoney, CNBC |
| US | US:AAPL · USD | America/New_York | Tencent, Sina, Eastmoney, Nasdaq, CNBC |

默认自动选源，可以通过 `{ source: "tencent" }` 限制来源。备用源按请求的复权、时间和字段能力筛选。每次查询以实际返回的 `source` 为准。默认币种仅作参考，财报看 `reportingCurrency`，交易看 `tradingCurrency`。涨跌幅按百分数表示。A 股旧版完整报价中的 volume 以手为单位，amount 以万元为单位。跨市场比较前先确认单位。

## 跨市场报价与 K 线

以下示例使用[快速开始](/guide/start)中的 Beta 4 实例 `sdk`，放在 `sdk.close()` 前执行。`sdk.markets.list()` 列出各市场、交易所和可查询能力。同码有歧义时需指定市场或交易所。`quotes.get` 按请求顺序返回，重复输入只取数一次，未取得的标的列在 `missing`。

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

`fields` 在基础报价上选择附加字段。统一报价和新分钟接口的成交量以股计，成交额、市值和价格使用交易币种，换手率和涨跌幅用百分数。买一、卖一为价格。来源缺字段返回 `null`，交易状态未知为 `unknown`。普通市盈率和滚动市盈率分开提供。旧版分市场接口与历史 K 线保留已有单位。

分钟线支持 1、5、15、30、60 分钟，时间按交易所当地时区解释。默认不复权，一分钟仅支持不复权。`intraday` 默认最近一个交易日，`ndays` 可取 1 至 5。可用的分钟历史受上游保存期限约束。港美股增加 Yahoo 不复权备源，美股不复权时可用 `extended: true` 单独请求包含盘前盘后的数据。请求指定复权时，只尝试支持该口径的来源。

`batch` 按输入顺序返回 `items`，每个标的单独给出 `bars` 和 `error`，单次上限 100 个标的，并发 1 至 8。日线给出起止日期且跨度大于 365 天时自动分段，重叠区间价格冲突触发整段切源。未获得报价的日期不会自动补齐。用 [withQuality](/guide/quality) 检查日线缺口。

## 在同一批行情上分页

```ts
const snapshot = await sdk.market.snapshot({ market: 'CN', ttlMs: 60_000 })
const query = { snapshotId: snapshot.id, sortBy: 'changePercent', limit: 20 } as const
const first = await sdk.screener.query({ ...query, page: 1 })
const second = await sdk.screener.query({ ...query, page: 2 })
const breadth = await sdk.agent.marketOverview({ snapshotId: snapshot.id })
```

首次调用 `agent.screenStocks` 或 `screener.query` 也会返回 `snapshotId`。同一个 SDK 实例或常驻 MCP 会话内，分页可复用该 ID，跨 CLI 进程不可复用。每个实例最多保存 8 份快照，默认保留 60 秒，最长 5 分钟。到期、被淘汰或清理后查询会报错，需要从第一页重新开始。覆盖范围只包含实际取得、去重后的有效报价，`asOf` 给出观测时间范围。

选股时，`coverage.observed`、`matched` 和 `returned` 分别表示观测到的去重有效报价数、筛选命中数和本页实际返回数。排名只覆盖已获得的有效报价，每页最多 50 条。

## 能力与授权

| 能力 | 来源与前提 |
|---|---|
| A 股日线 | 东方财富和腾讯支持相应复权口径，新浪仅用于不复权 |
| 公告 | 东方财富、巨潮、港交所披露易、SEC，按市场与输入选择 |
| 指数权重和 A 股基金持仓 | Tushare Pro 需要 `TUSHARE_TOKEN` 和相应账户权限 |
| 公司资料、新闻和美股历史市值 | Financial Modeling Prep 需要 `FMP_API_KEY` 和相应套餐 |
| 汇率与宏观 | ECB 参考汇率，FRED 序列需要 `FRED_API_KEY` |
| 美股指定行情源 | Alpaca 需要 `APCA_API_KEY_ID` 和 `APCA_API_SECRET_KEY` |

SEC 请求请提供有效的 `secUserAgent` 联系信息。按来源核实许可、时效和频率限制。传入自定义 `fetchImpl` 或代理时，避免记录含凭据的请求。

## 扩展市场

`sdk.markets.register()` 为当前实例添加代码规则、交易所、时区、币种、能力和日历。再通过 `sdk.registerAdapter()` 注册 `quotes.jp` 或 `kline.jp.history` 等能力。JP 只是离线测试样例。裸代码 `7203` 在有多个合法解释时需要提供市场或交易所。已公布的日历可区分休市与半日市，超出已知年份返回 `undefined`。

[第四市场的离线样本](https://github.com/chengzuopeng/stock-node-sdk/blob/main/test/contract/markets.test.ts) 展示了两类能力。`quotes.jp` 接受 `{ codes }` 并返回 `MarketQuoteRow[]`，`kline.jp.history` 接受 `{ symbol, options, security }` 并返回 `MarketBar[]`。

## 来源巡检和日历维护

`pnpm health:check` 独立检查三地各报价源，在 `.health/` 保存最近 30 次脱敏统计。工作日定时任务会提示缺失的下一年度日历。更新 A 股日历时，按交易所公告在 `src/adapters/sseCalendar.ts` 添加全年休市区间和原文链接，运行 `pnpm test` 校验日期、顺序与重叠。超出已公布范围时保持未知。
