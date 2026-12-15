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

## Playground

[在线演示](/playground/index.html)与本地版共用工具清单、参数表单和结果视图。在线版只加载静态文件，所有行情、财务数字、路由和披露样本均为模拟数据。可用「带模拟样本」筛选工具，或在「场景示例」中依次体验跨市场对比、公司基本面、估值、指数、持仓与事件日历。

- [历史 K 线](/playground/index.html?tool=get_kline_history)支持贵州茅台、腾讯控股和 Apple 的 2025 年第三季度样本。可切换周期、复权方式、日期、K 线或折线，点击均线图例可隐藏或恢复曲线。模拟序列只用于展示交互和数据格式。
- [实时行情](/playground/index.html?tool=get_quotes)演示部分返回与备用源。打开「诊断」可查看缺失标的与数据源尝试记录。查询完成时间和行情时间分别展示。
- [条件选股](/playground/index.html?tool=screen_stocks)支持修改价格和涨幅条件。结果仅在模拟证券池内排序。表格翻页浏览已加载数据，「下一批」按查询参数获取后续结果。
- 修改参数后可以切换 TypeScript、CLI 和 MCP 标签复制当前调用。场景中的整组复制使用每一步的默认参数，每行一条 JSON-RPC 请求。MCP 默认启用核心工具，可将 `STOCK_SDK_MCP_TOOLS` 设为所需工具名的逗号分隔列表。

### 在本机查询

先在独立仓库运行 `pnpm build`，再运行 `node dist/cli.js playground`，打开终端打印的地址。CLI 仅监听 `127.0.0.1`。页面中标为「模拟预览」的结果来自静态样本，点击「本机查询」时才会由 Node.js 调用 SDK。可先搜索 `get_trading_sessions`，用默认参数查询美股半日市，验证无需外网的本机执行路径。

上游凭据只在启动进程的环境中配置。查询遵循 MCP 的输出预算，诊断提示截断时可缩小区间、使用分页或直接调用 SDK。浏览器只保存语言、主题和收藏的工具名。按 Ctrl+C 可停止本地服务。
