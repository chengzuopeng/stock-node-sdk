# 使用 MCP 提示词

内置技能通过 MCP Prompts 提供。`STOCK_SDK_MCP_PROMPTS` 控制技能范围，可选 `core`、`full` 或逗号分隔的名称。只有依赖工具全部启用时，技能才会出现在 `prompts/list` 中。

```sh
STOCK_SDK_MCP_TOOLS=full STOCK_SDK_MCP_PROMPTS=full node dist/cli.js mcp
```

`screen_stocks` 可以是复合工具或提示词。用 `tools/call` 执行数值筛选，用 `prompts/get` 获取分步分析指导。[查看技能清单](/skills/catalog)
