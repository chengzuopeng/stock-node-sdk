# 快速开始

网页需要直接取行情、无需部署后端时，推荐 [stock-sdk](https://github.com/chengzuopeng/stock-sdk)。开发 Agent、定时任务或服务端应用时，推荐 **stock-node-sdk**。Node.js 能接入更多受浏览器跨域等限制的数据源，将密钥留在服务端，并按标的补查缺失行情。

需要 Node.js 18.17+。先安装 npm 的 `beta` 版本，再查询一个已知的美股半日市。这个例子无需访问行情源。

```sh
npm install stock-node-sdk@beta
npx stock-node-sdk --version
npx stock-node-sdk calendar sessions --market US --startDate 2026-11-27
```

结果应包含 `half_day`，纽约当地收盘时间为 `13:00`。Beta 3 可以用 `npx stock-node-sdk quotes cn 600519 --pretty` 查询实际报价。跨市场查询、任务工具组和 Playground 需要 **0.1.0-beta.4 或更高版本**。

## 启动 Playground

已安装支持 Playground 的版本时，运行 `npx stock-node-sdk playground`。如果 npm 安装的是 `0.1.0-beta.3`，可用 Node.js 22 和 pnpm 10.34.4 从源码构建独立版。

```sh
git clone https://github.com/chengzuopeng/stock-node-sdk.git
cd stock-node-sdk
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js playground
```

从终端打开打印出的回环地址。选择 `get_trading_sessions`，运行预设的美股半日市查询。按 Ctrl+C 退出。本地服务使用当前进程环境，不需要把授权信息填入网页。

## 查询三地报价

在安装了上述兼容版本的项目目录或构建后的仓库根目录中，将代码保存为 `demo.mjs`，运行 `node demo.mjs`。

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
