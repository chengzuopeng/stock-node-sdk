# Get started

These pages describe the unreleased standalone build `0.1.0-beta.4`. The current npm package `stock-node-sdk@beta` installs `0.1.0-beta.3`, which predates the new queries, task profiles and Playground. Build from an authorized source checkout to try them.

The SDK runs on Node.js 18.17+. Use Node.js 22 and pnpm 10.34.4 for development.

```sh
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js --help
node dist/cli.js playground
```

Open the loopback URL printed by the CLI. Select `get_trading_sessions` and run the preset US half-day example. Stop with Ctrl+C. The local service reads its process environment. Never paste credentials into the form.

## Query three markets

Save this as `demo.mjs` at the repository root and run `node demo.mjs`. If you installed the local tarball, import from `stock-node-sdk`.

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

Existing calls such as `quotes.cn`, `quotes.hk`, `quotes.us` and `kline.cn` remain available. Import computation utilities from the `/indicators`, `/signals` and `/screener` subpaths.

[Browse APIs](/en/api/) · [MCP setup](/en/mcp/) · [Static Playground](/playground/index.html?lang=en)
