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
