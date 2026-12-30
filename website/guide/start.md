# 快速开始

从 `0.1.0-beta.4` 开始，使用 `beta` 标签安装独立版 SDK，即可使用统一查询、场景工具组和本机 Playground。

SDK 运行时要求 Node.js 18.17+。本地开发推荐 Node.js 22 和 pnpm 10.34.4。

```sh
npm install stock-node-sdk@beta
npx stock-node-sdk --help
npx stock-node-sdk playground
```

从终端打开打印出的回环地址。选择 `get_trading_sessions`，运行预设的美股半日市查询。按 Ctrl+C 退出。本地服务使用当前进程环境，不需要把授权信息填入网页。

## 查询三地报价

在安装 SDK 的项目目录创建 `demo.mjs`，保存以下代码后运行 `node demo.mjs`。

```js
import { StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const { data, meta } = await sdk.withQuality(() =>
    sdk.quotes.get(['CN:600519', 'HK:00700', 'US:AAPL'])
  )
  console.table(data.quotes)
  console.log(meta.missingSymbols, meta.sources, meta.asOf)
} finally {
  await sdk.close()
}
```

旧方法 `quotes.cn`、`quotes.hk`、`quotes.us` 和 `kline.cn` 继续可用。纯计算模块可通过 `/indicators`、`/signals` 和 `/screener` 子路径加载。

[查看所有 API](/api/) · [MCP 接入](/mcp/) · [静态 Playground](/playground/index.html)
