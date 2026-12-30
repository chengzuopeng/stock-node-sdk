# 接入 MCP

使用 npm 默认工具组时，命令为 `npx`，参数为 `["-y", "stock-node-sdk@beta", "mcp"]`。Beta 3 不识别 `market` 等任务工具组，请保留默认配置，不设置 `STOCK_SDK_MCP_TOOLS`。

以下示例使用[从源码构建的 Beta 4](/guide/start)。将示例路径替换为本机 `dist/cli.js` 的绝对路径。服务使用 stdio，诊断日志写到 stderr。

## Codex

```toml
[mcp_servers.stock]
command = "node"
args = ["/absolute/path/stock-node-sdk/dist/cli.js", "mcp"]

[mcp_servers.stock.env]
STOCK_SDK_MCP_TOOLS = "market"
```

## Claude Desktop · Cursor

```json
{
  "mcpServers": {
    "stock": {
      "command": "node",
      "args": ["/absolute/path/stock-node-sdk/dist/cli.js", "mcp"],
      "env": { "STOCK_SDK_MCP_TOOLS": "research" }
    }
  }
}
```

## OpenClaw

在支持 stdio 的 MCP 客户端或 mcporter 桥接配置中使用相同的 `command`、`args`、`env`。通过 mcporter 启动时，可将上方 JSON 写入 mcporter 的本地配置文件。先用 `mcporter list stock` 确认工具可见，再从 OpenClaw 通过 mcporter 调用。

## 缩小工具范围

按任务将 `STOCK_SDK_MCP_TOOLS` 设为 `market` 行情、`research` 财报、`technical` 技术分析、`screening` 筛选或 `macro` 宏观。也可选 `core`（默认）、`full` 或逗号分隔的工具白名单。以下调用适用于 market 或 full。

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"compare_stocks","arguments":{"codes":["HK:00700","US:AAPL"],"fields":"price,changePercent"}}}
```

先核对 `meta.partial` 和 `missingSymbols`。使用 `screen_stocks` 时根据 `coverage.observed` 说明排名范围。复合工具只返回当前页，单页至多 50 条。旧数组结果最多保留 200 行，工具还有 80,000 字符的输出预算。

[浏览工具目录](/mcp/tools) · [查看技能](/skills/)
