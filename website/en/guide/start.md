# Get started

For a browser-only site that needs quotes without a backend, use [stock-sdk](https://github.com/chengzuopeng/stock-sdk). Choose **stock-node-sdk** for agents, scheduled jobs or services. Node.js can access more providers, keep API keys on the server and retry missing quotes across eligible sources.

Use Node.js 18.17+ and select the npm `beta` tag. Check the version and query a US half-day session without contacting a market data provider.

```sh
npm install stock-node-sdk@beta
npx stock-node-sdk --version
npx stock-node-sdk calendar sessions --market US --startDate 2026-11-27
```

Look for `half_day` and a `13:00` close in New York. On Beta 3, try `npx stock-node-sdk quotes cn 600519 --pretty` for a live quote. Cross-market queries, task profiles and Playground require **0.1.0-beta.4 or later**.

## Run Playground

With a compatible version installed, run `npx stock-node-sdk playground`. If npm installed `0.1.0-beta.3`, build the standalone version from source with Node.js 22 and pnpm 10.34.4.

```sh
git clone https://github.com/chengzuopeng/stock-node-sdk.git
cd stock-node-sdk
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js playground
```

Open the loopback URL printed by the CLI. Select `get_trading_sessions` and run the preset US half-day example. Stop with Ctrl+C. The local service reads its process environment. Never paste credentials into the form.

## Query three markets

In a project with a compatible version installed or at the root of the built repository, save this as `demo.mjs` and run `node demo.mjs`.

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

Existing calls such as `quotes.cn`, `quotes.hk`, `quotes.us` and `kline.cn` remain available. Import computation utilities from the `/indicators`, `/signals` and `/screener` subpaths.

[Browse APIs](/en/api/) · [MCP setup](/en/mcp/) · [Static Playground](/playground/index.html?lang=en)
