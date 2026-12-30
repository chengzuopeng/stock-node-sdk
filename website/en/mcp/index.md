# Connect an MCP client

For the default npm tool set, use `npx` as the command and `["-y", "stock-node-sdk@beta", "mcp"]` as the arguments. Keep `STOCK_SDK_MCP_TOOLS` unset on Beta 3. It does not recognize profiles such as `market`.

The following examples use the [Beta 4 source build](/en/guide/start). Replace the path with the absolute path to `dist/cli.js`. The server uses stdio and writes diagnostics to stderr.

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

Use the same command, args and env with a stdio-capable client or a bridge such as mcporter. For mcporter, use the JSON above in its local configuration and verify discovery with `mcporter list stock` before calling it from OpenClaw.

## Limit tool exposure

Choose a `STOCK_SDK_MCP_TOOLS` profile. Use `market` for quotes, `research` for fundamentals, `technical` for indicators, `screening` for ranking or `macro` for series and FX. Other options are `core` (default), `full` or a comma-separated allowlist. This call works with market or full.

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"compare_stocks","arguments":{"codes":["HK:00700","US:AAPL"],"fields":"price,changePercent"}}}
```

Check `meta.partial` and `missingSymbols` first. Describe the scope of a `screen_stocks` ranking using `coverage.observed`. Composite pages allow up to 50 rows. Legacy arrays are limited to 200 rows, with an 80,000-character output budget.

[Tool directory](/en/mcp/tools) · [Skills](/en/skills/)
