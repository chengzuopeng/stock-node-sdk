# 行情与 K 线

示例复用[快速开始](/guide/start)里的 `sdk`，在 `sdk.close()` 前执行。

## 先核对报价覆盖范围

`quotes.get` 接受市场前缀。通过 `missing` 识别缺失标的，按代码匹配报价。`changePercent` 为百分数，`2.5` 表示上涨 2.5%。比较成交额前先核对币种和单位。

```ts
const result = await sdk.quotes.get(['CN:600519', 'HK:00700', 'US:AAPL'])
console.table(result.quotes, ['code', 'currency', 'changePercent', 'source'])
console.log(result.missing)

const { data, traces } = await sdk.withMeta(() =>
  sdk.quotes.us(['AAPL', 'BRK.B'], { source: 'tencent' })
)
console.log(data.map(row => row.code), traces)
```

单市场可用 `quotes.cn`、`quotes.hk`、`quotes.us`。省略 `source` 可自动选源补查，指定单个源便于对账。腾讯的 `AAPL.OQ` 和 `BRK.B.N` 会按请求返回 `AAPL` 和 `BRK.B`，不匹配的行会被跳过。旧版 A 股完整报价的 `volume` 单位为手，`amount` 单位为万元。

## 保持复权口径一致

```ts
const bars = await sdk.kline.cn('600519', {
  period: 'daily', startDate: '20241101', endDate: '20241129', adjust: 'qfq',
})
const intraday = await sdk.kline.cnMinute('600519', { period: '15', adjust: '' })
console.log(bars.at(-1), intraday.at(-1))
```

A 股历史周期为 `daily`、`weekly`、`monthly`。默认前复权 `qfq`，后复权传 `hfq`。东方财富不可用时，只接受腾讯同口径的历史数据。复权的 5、15、30、60 分钟线仅使用东方财富。明确需要原始价格时传 `adjust: ''`，才会尝试腾讯和新浪的不复权数据。`period: '1'` 为当日分时，使用 `price`。港股和美股历史线分别用 `kline.hk` 和 `kline.us`。

## 按交易所当地时间确定交易日

```ts
const next = await sdk.calendar.nextTradingDay('2026-12-31')
const [session] = await sdk.calendar.sessions({ market: 'US', startDate: '2026-11-27' })
console.log(next, session.kind, session.periods[0]?.close)
```

应得到 `2027-01-04`、`half_day` 和 `13:00`。`isTradingDay`、`nextTradingDay`、`prevTradingDay` 仅用于 A 股。`sessions` 支持三个市场，含首尾日期，最多 366 天。详见[日历覆盖与参考数据](/api/details)和[时效与缺失](/guide/quality)。
