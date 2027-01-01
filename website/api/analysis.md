# 指标、选股与回测

示例复用[快速开始](/guide/start)里的 `sdk`，在 `sdk.close()` 前执行。

## 计算指标与信号

```ts
const range = { startDate: '20241101', endDate: '20241129' }
const bars = await sdk.kline.withIndicators('600519', {
  ...range, indicators: { ma: [5, 20], macd: true },
})
const signals = await sdk.kline.signals('600519', { ...range, maFast: 5, maSlow: 20 })
console.log(bars.at(-1)?.ma, bars.at(-1)?.macd, signals.slice(-3))
```

均线周期按 K 线根数计算。SDK 尝试补取起始日前的历史以预热指标。上市时间短、停牌或缺数时，首段指标可能为空。请保留缺失值，避免当作零或交易信号。

## 对同一批数据筛选和排序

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

`screen` 在内存中处理传入数组。`screener.query` 使用市场快照，`minChange: 1` 表示至少涨 1%。页码为 1–10000，每页 1–50 条。跨页比较时复用 `snapshotId`，避免行情变化导致排名漂移。

## 用固定样本核对成交和收益

```ts
import { backtest } from 'stock-node-sdk'

const report = backtest({
  klines: [10, 11, 12, 11].map(close => ({ close })),
  initialCapital: 100_000, fee: 0.001, positionSize: 0.5,
  strategy: (_bar, i) => i === 0 ? 'buy' : i === 2 ? 'sell' : 'hold',
})
console.log(report.trades, report.totalReturn, report.maxDrawdown)
```

本例在 10 买入、12 卖出，动用一半现金，买卖各收 0.1% 费用。`totalReturn` 和 `maxDrawdown` 为百分数。引擎仅做单标的多头，按信号当根收盘价成交，允许零股，未模拟滑点。策略能看到完整序列，计算时只用当前及之前的数据。末尾强制平仓有 `forced: true` 标记。
