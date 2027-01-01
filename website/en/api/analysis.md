# Indicators, screening and backtesting

Run these examples with the `sdk` instance from [Get started](/en/guide/start) before calling `sdk.close()`.

## Compute indicators and signals

```ts
const range = { startDate: '20241101', endDate: '20241129' }
const bars = await sdk.kline.withIndicators('600519', {
  ...range, indicators: { ma: [5, 20], macd: true },
})
const signals = await sdk.kline.signals('600519', { ...range, maFast: 5, maSlow: 20 })
console.log(bars.at(-1)?.ma, bars.at(-1)?.macd, signals.slice(-3))
```

Moving-average periods count bars. The SDK requests earlier bars to warm up indicators. A recent listing, suspension or missing history can leave early values empty. Preserve those gaps when calculating signals.

## Filter and rank the same sample

```ts
import { screen } from 'stock-node-sdk'

const quotes = await sdk.quotes.cn(['600519', '000001', '600036'])
const picks = screen(quotes)
  .where(q => q.changePercent != null && q.changePercent > 0)
  .sortBy(q => q.changePercent, 'desc').top(2)
console.table(picks)
const page = await sdk.screener.query({ market: 'CN', minChange: 1, limit: 10, page: 1 })
console.log(page)
```

`screen` works locally on your array. `screener.query` uses a market snapshot. `minChange: 1` means at least a 1% gain. Pages range from 1 to 10,000 with 1–50 results per page. Reuse `snapshotId` across pages to keep rankings stable.

## Reconcile trades on a fixed sample

```ts
import { backtest } from 'stock-node-sdk'

const report = backtest({
  klines: [10, 11, 12, 11].map(close => ({ close })),
  initialCapital: 100_000, fee: 0.001, positionSize: 0.5,
  strategy: (_bar, i) => i === 0 ? 'buy' : i === 2 ? 'sell' : 'hold',
})
console.log(report.trades, report.totalReturn, report.maxDrawdown)
```

The example buys at 10 and sells at 12, using half the available cash and charging 0.1% on each side. `totalReturn` and `maxDrawdown` are percentages. This single-asset, long-only model fills at the signal bar’s close, permits fractional shares and omits slippage. Strategies see the entire series. Use only current and preceding bars. Forced exits carry `forced: true`.
