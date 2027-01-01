# Quotes and price bars

Run these examples with the `sdk` instance from [Get started](/en/guide/start) before calling `sdk.close()`.

## Check quote coverage

Use market prefixes with `quotes.get`. Inspect `missing` and match by symbol. A `changePercent` of `2.5` means a gain of 2.5%. Check currencies and units before comparing turnover.

```ts
const result = await sdk.quotes.get(['CN:600519', 'HK:00700', 'US:AAPL'])
console.table(result.quotes, ['code', 'currency', 'changePercent', 'source'])
console.log(result.missing)

const { data, traces } = await sdk.withMeta(() =>
  sdk.quotes.us(['AAPL', 'BRK.B'], { source: 'tencent' })
)
console.log(data.map(row => row.code), traces)
```

Use `quotes.cn`, `quotes.hk` or `quotes.us` for one market. Omit `source` for automatic routing and gap filling. Pin a provider for reconciliation. Tencent rows for `AAPL.OQ` and `BRK.B.N` return the requested `AAPL` and `BRK.B`. Mismatches are skipped. Legacy full CN quotes use lots for `volume` and units of CNY 10,000 for `amount`.

## Keep adjustments consistent

```ts
const bars = await sdk.kline.cn('600519', {
  period: 'daily', startDate: '20241101', endDate: '20241129', adjust: 'qfq',
})
const intraday = await sdk.kline.cnMinute('600519', { period: '15', adjust: '' })
console.log(bars.at(-1), intraday.at(-1))
```

CN history supports `daily`, `weekly` and `monthly`. Forward adjustment (`qfq`) is the default. Use `hfq` for backward adjustment. If Eastmoney fails, only matching Tencent history is eligible. Adjusted 5, 15, 30 and 60-minute bars require Eastmoney. Set `adjust: ''` to allow raw prices from Tencent and Sina. The one-minute timeline (`period: '1'`) uses `price`. Use `kline.hk` and `kline.us` for HK and US history.

## Work in exchange local time

```ts
const next = await sdk.calendar.nextTradingDay('2026-12-31')
const [session] = await sdk.calendar.sessions({ market: 'US', startDate: '2026-11-27' })
console.log(next, session.kind, session.periods[0]?.close)
```

Expect `2027-01-04`, `half_day` and `13:00`. The helpers `isTradingDay`, `nextTradingDay` and `prevTradingDay` cover mainland shares. `sessions` covers all three markets for up to 366 days inclusive. See [schedule coverage](/en/api/details) and [freshness](/en/guide/quality).
