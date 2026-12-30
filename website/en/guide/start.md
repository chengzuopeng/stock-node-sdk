# Get started

Install the standalone SDK with the `beta` tag. Version `0.1.0-beta.4` includes cross-market queries, task profiles and the local Playground.

The SDK runs on Node.js 18.17+. Use Node.js 22 and pnpm 10.34.4 for development.

```sh
npm install stock-node-sdk@beta
npx stock-node-sdk --help
npx stock-node-sdk playground
```

Open the loopback URL printed by the CLI. Select `get_trading_sessions` and run the preset US half-day example. Stop with Ctrl+C. The local service reads its process environment. Never paste credentials into the form.

## Query three markets

Save the following code as `demo.mjs` in the project where you installed the SDK. Run `node demo.mjs`.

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
