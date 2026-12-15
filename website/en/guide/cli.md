# CLI

These examples use the local build. After installing its tarball, replace `node dist/cli.js` with `stock-node-sdk`.

```sh
node dist/cli.js --help
node dist/cli.js quotes get CN:600519 HK:00700 US:AAPL --quality --pretty
node dist/cli.js kline history --market US --symbol AAPL --period daily --startDate 2026-05-05 --endDate 2026-05-08
node dist/cli.js agent compareStocks CN:600519 HK:00700 --fields price,changePercent
node dist/cli.js agent screenStocks --market CN --minChange 2.5 --pageSize 20 --quality
node dist/cli.js calendar sessions --market US --startDate 2026-11-27
node dist/cli.js playground --port 0
```

Use `--format` for json, table or csv. `--quality` requires JSON. `--limit` clips ordinary arrays. Use `--pageSize` and `--page` on composite queries, where the SDK and MCP use `limit` for page size. `--source` applies to routed methods. Fixed-source methods retain their provider.

## Playground

The [online demo](/playground/index.html?lang=en) and local app share forms, code snippets and result views. The online demo uses static files and synthetic data only. Filter by **Sample data** or choose one of six workflows covering markets, fundamentals, valuations, indices, holdings and events.

- [Price history](/playground/index.html?lang=en&tool=get_kline_history) includes Q3 2025 samples for Kweichow Moutai, Tencent and Apple. Try different dates, intervals and adjustments, switch chart styles and toggle moving averages. The generated series illustrates the interface and data shape.
- [Market quotes](/playground/index.html?lang=en&tool=get_quotes) demonstrates a partial result. Inspect missing symbols, provider attempts and timestamps in Diagnostics.
- [Stock screener](/playground/index.html?lang=en&tool=screen_stocks) filters the simulated universe by price and change. Table paging browses loaded rows. **Next batch** requests the next result page.
- Copy the current TypeScript, CLI or MCP call after editing inputs. **Copy sample MCP calls** uses the default inputs of each workflow step and emits one JSON-RPC request per line. MCP enables core tools by default. Set `STOCK_SDK_MCP_TOOLS` to a comma-separated list of required tool names.

### Local queries

Run `pnpm build` and then `node dist/cli.js playground` in the standalone repository. Open the loopback URL printed by the CLI. The server listens only on `127.0.0.1`. Initial previews are simulated. Click **Run locally** to execute the SDK. To check the local execution path offline, run `get_trading_sessions` with its default inputs for a US half day.

Configure credentials only in the process environment. The local server applies the MCP output limits. If a result is truncated, narrow the range, paginate or use the SDK directly. The browser stores only language, theme and favorite tool names. Stop the server with Ctrl+C.
