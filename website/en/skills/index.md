# Use MCP prompts

Skills are MCP prompts. Set `STOCK_SDK_MCP_PROMPTS` to `core`, `full` or a list of names. A prompt appears in `prompts/list` only when every tool it needs is enabled.

```sh
STOCK_SDK_MCP_TOOLS=full STOCK_SDK_MCP_PROMPTS=full node dist/cli.js mcp
```

For `screen_stocks`, use `tools/call` to run numeric filters or `prompts/get` to request a step-by-step workflow. [Browse the catalog](/en/skills/catalog)
