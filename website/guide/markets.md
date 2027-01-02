# 市场与数据源

| 市场 | 标识与默认币种 | 交易时区 | 报价源示例 |
|---|---|---|---|
| CN / A | CN:600519 · CNY | Asia/Shanghai | Tencent, Sina, Eastmoney |
| HK | HK:00700 · HKD | Asia/Hong_Kong | Tencent, Sina, Eastmoney, CNBC |
| US | US:AAPL · USD | America/New_York | Tencent, Sina, Eastmoney, Nasdaq, CNBC |

默认自动选源，可以通过 `{ source: "tencent" }` 限制来源。备用源按请求的复权、时间和字段能力筛选。每次查询以实际返回的 `source` 为准。默认币种仅作参考，财报看 `reportingCurrency`，交易看 `tradingCurrency`。涨跌幅按百分数表示。A 股旧版完整报价中的 volume 以手为单位，amount 以万元为单位。跨市场比较前先确认单位。

## 跨市场报价与 K 线

以下示例使用[快速开始](/guide/start)中的实例 `sdk`，放在 `sdk.close()` 前执行。`sdk.markets.list()` 列出各市场、交易所和可查询能力。同码有歧义时需指定市场或交易所。`quotes.get` 按请求顺序返回，重复输入只取数一次，未取得的标的列在 `missing`。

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

## 公开数据源

内置源无需注册或购买套餐。SEC 请求请通过 `secUserAgent` 提供有效联系信息。使用前请核实提供方的频率限制、缓存和再分发条件。

| 能力 | 来源与限制 |
|---|---|
| A 股行情 | 东财和腾讯提供相应复权口径，新浪补充不复权日线。`batch.cnDaily` 要求最新收盘日匹配。`batch.cnHistory` 按日期读取通达信不复权日线，下载完整数据包 |
| 中美港历史 K 线 | TickFlow 免注册服务器仅用于历史日、周、月线，盘中不实时更新。按请求保留不复权、前复权或后复权口径 |
| 美股期权 | 按到期日查询 Nasdaq 延时期权链。隐含波动率、希腊值和最后成交时间为 `null` |
| 披露与 CCASS | 巨潮资讯、披露易和 SEC 按当地披露日返回公告。港交所 CCASS 记录参与者持仓。[查询与单位](/api/details) |
| 证券名录和事件 | 沪深北交易所、东财。北交所仅在市，暂停上市仅深市。预约、预计复牌及拟解禁需开启 `includeEstimated` |
| 指数 | 中证提供沪深 300、中证 500、中证 A500 和科创 50 最新文件。国证提供深证成指定期快照。标普 500 历史成分来自社区，部分早期变更日期为估计值 |
| 公募持仓和 13F | 天天基金及 SEC。先通过 `holdings.filings` 获取报告 ID，再查 `positions`。基金表的 `fund_nav` 表示占基金净值百分比 |
| 公司资料与新闻 | 东方财富、SEC、Nasdaq 和 Yahoo。高管取公开列出的人员，港美股英文 RSS 仅覆盖近期 |
| 基金净值 | 东财为主，腾讯备源只提供单位净值和累计净值 |
| 汇率与宏观 | ECB、Frankfurter、纽约联储、美国劳工统计局、财政部和世界银行。详见[口径说明](/api/details) |
| 普通美股日线和拆股 | `kline.history` 按复权条件选源。Yahoo 拆股按美东交易日返回每旧股对应的新股数 |


## 扩展市场

`sdk.markets.register()` 为当前实例添加代码规则、交易所、时区、币种、能力和日历。再通过 `sdk.registerAdapter()` 注册 `quotes.jp` 或 `kline.jp.history` 等能力。JP 只是离线测试样例。裸代码 `7203` 在有多个合法解释时需要提供市场或交易所。已公布的日历可区分休市与半日市，超出已知年份返回 `undefined`。

[第四市场的离线样本](https://github.com/chengzuopeng/stock-node-sdk/blob/main/test/contract/markets.test.ts) 展示了两类能力。`quotes.jp` 接受 `{ codes }` 并返回 `MarketQuoteRow[]`，`kline.jp.history` 接受 `{ symbol, options, security }` 并返回 `MarketBar[]`。

## 来源巡检和日历维护

用 `pnpm health:check` 巡检 A 股、港股和美股。每个市场先通过 `quotes.get` 自动选源，要求报价相对盘中当前时间或最近收盘的延迟不超过 20 分钟。随后逐个指定数据源，检查标的、字段和时效。自动选源成功也会保留单个来源的异常记录。

| 检查结果 | 工作流处理 |
| --- | --- |
| 自动切源后仍无可验证的有效报价，代码、市场、名称或价格异常，响应解析失败，当年日历缺失 | 当次失败 |
| 单源超时、断网、限流、拒绝访问、服务端异常、空结果、报价过期或时间不可验证 | 前两次告警，同一来源连续 3 次异常起失败，恢复后清零 |
| 非连续交易时段只返回日期且与最近已结束交易时段的日期一致 | 标记 `date_only` 并告警，不累计失败，不补造时间戳 |
| 下一年度日历未公布 | 提醒维护 |

GitHub Actions 的任务摘要列出实际调用的源、报价时间、耗时、连续失败次数和最近 30 次运行的可用率。可用率按该项通过验证的次数（`ok`）除以采样次数计算，`date_only` 不计入通过。重跑同一个 GitHub 任务会替换对应样本。脱敏记录保存在 `.health/history.json` 和 `.health/latest.json`，也可下载 `market-data-checks` 构件。缓存丢失时从本次重新统计。可选的研究数据校验保持严格模式。

更新 A 股日历时，按交易所公告在 `src/adapters/sseCalendar.ts` 添加全年休市区间和原文链接，运行 `pnpm test` 校验日期、顺序与重叠。超出已公布范围时保持未知。
