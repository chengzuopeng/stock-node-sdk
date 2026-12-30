# 快速开始

本文档适用于待发布的独立开发版 `0.1.0-beta.4`。目前 `stock-node-sdk@beta` 安装的是 `0.1.0-beta.3`。要使用本页的统一查询、场景工具组和 Playground，请从已授权的源码目录构建。

SDK 运行时要求 Node.js 18.17+。本地开发推荐 Node.js 22 和 pnpm 10.34.4。

```sh
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js --help
node dist/cli.js playground
```

从终端打开打印出的回环地址。选择 `get_trading_sessions`，运行预设的美股半日市查询。按 Ctrl+C 退出。本地服务使用当前进程环境，不需要把授权信息填入网页。

## 查询三地报价

在仓库根目录创建 `demo.mjs` 并运行 `node demo.mjs`。使用已安装的独立包时，将导入路径换为 `stock-node-sdk`。

```js
import { StockNodeSDK } from './dist/index.js'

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
