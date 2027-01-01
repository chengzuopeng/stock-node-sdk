# Agent 查询的兼容边界

[stock-sdk-mcp](https://github.com/chengzuopeng/stock-sdk-mcp) 中有单股分析、对比、选股、市场和板块分析。这里保留任务语义，复用本包已有的行情、财报、公告和路由能力。原服务的 Skills 和配置保持独立。工具入参以本包 Schema 为准。

| 原有任务 | 本包 MCP 工具 | 取数约束 |
| --- | --- | --- |
| analyze_stock | get_stock_overview | 取一只标的的行情与日线。最近 20 根有效收盘价不足时均价为 null |
| compare_stocks | compare_stocks | 2–50 个标的，缺失项单列，禁止跨币种直接比较价格 |
| scan_market | screen_stocks | 先去重筛选，再排序分页，涨幅为百分数 |
| get_market_overview | get_market_overview | 对当前快照统计涨跌家数，涨跌榜分别限制条数 |
| get_sector_analysis | get_sector_performance | 按 A 股行业或概念排名，保留领涨股 |
| 财报 | get_financial_summary | 分开记录报表币种和交易币种，保留报告期和披露日期 |
| 公告 | get_recent_announcements | 在每页内去重并保留公告链接 |

例如比较三只股票只需一次 compare_stocks 调用，底层按市场分组取数。筛选时放弃重复行、非正价格和缺少排序字段的记录。在同一个 SDK 实例或常驻 MCP 会话内，可传回首个结果的 `snapshotId`，对同一批报价分页。省略 ID 会重新获取行情，排名可能变化。日期和字段覆盖由具体数据源决定。
