# 命令行

以下示例使用本地构建的入口。安装本地 tarball 后，可使用 `stock-node-sdk` 代替 `node dist/cli.js`。

```sh
node dist/cli.js --help
node dist/cli.js quotes get CN:600519 HK:00700 US:AAPL --quality --pretty
node dist/cli.js kline history --market US --symbol AAPL --period daily --startDate 2026-05-05 --endDate 2026-05-08
node dist/cli.js agent compareStocks CN:600519 HK:00700 --fields price,changePercent
node dist/cli.js agent screenStocks --market CN --minChange 2.5 --pageSize 20 --quality
node dist/cli.js calendar sessions --market US --startDate 2026-11-27
node dist/cli.js playground --port 0
```

`--format` 可选 json、table、csv。`--quality` 要求 JSON。`--limit` 裁剪普通数组，复合查询用 `--pageSize` 和 `--page`。SDK 和 MCP 复合查询中的 `limit` 对应 CLI 的 `--pageSize`。`--source` 约束路由，固定单源方法无法更换数据源。
