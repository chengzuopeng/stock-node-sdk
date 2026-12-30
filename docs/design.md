# stock-node-sdk 独立仓库设计与迁移方案

**设计基线**　2026-12-14 · [stock-sdk@20970b5](https://github.com/chengzuopeng/stock-sdk/tree/20970b5b5e90f2bf42986ce66c61046c5f7f691e) · [stock-node-sdk@0.1.0-beta.3](https://www.npmjs.com/package/stock-node-sdk/v/0.1.0-beta.3)

**决策**　将 `stock-node-sdk` 拆为面向 AI Agent 的独立 Node.js 项目。优先保证现有用户无需改动调用方式，再逐步完善多市场查询、数据质量说明和 Agent 工具。两个项目独立开发、测试、发布和维护文档。

本文保留原始设计基线。独立仓库开发版已完成 P0–P4 的代码迁移、市场注册、质量提示、Agent 工具组和独立文档。下文的提案与检查表记录最初计划，实际接口以 [README](../README.md)、[方法目录](../website/api/index.md) 和 [工具目录](../website/mcp/tools.md) 为准。发布切换和旧仓库调整仍单独安排。

## 产品边界

| 维度 | stock-sdk | stock-node-sdk |
| --- | --- | --- |
| 主要用户 | 构建行情面板和可视化应用的前端开发者 | AI Agent、服务端开发者和量化研究者 |
| 对外承诺 | 浏览器直接取数、零运行时依赖、无需自建后端或 Python | 统一输入输出、自动选源、可追溯、可判断数据是否完整 |
| 首选入口 | JavaScript / TypeScript API | MCP、CLI、TypeScript API |
| 数据源 | 浏览器能直接使用的公开接口 | 公开源、官方接口及用户授权的数据源 |
| 工程重点 | 浏览器兼容、体积、可视化示例 | 数据语义、可靠性、批量查询、工具上下文开销 |
| 使用体验 | 浏览器 Playground 即时执行 | 工具参数调试、结果样本、路由诊断和本地运行 |

首期聚焦 A 股、港股、美股，保留现有基金、期货、期权、宏观、技术指标和选股能力。新市场先设计接入方式，实际覆盖范围由已验证的数据源决定。

两个项目保持报价、时间、单位、复权和错误等基础语义一致。迁移后各自决定新功能的优先级，取消 Node 包永远覆盖前端包所有新增 API 的约束。原项目在 2.x 保留已发布的 Node.js、CLI 和 MCP 入口，官网突出前端场景。将来移除旧入口需单独评估重大版本升级和迁移指南。

## 为什么现在拆仓

原仓库的 GitHub 简介突出前端直连，README 和官网同时介绍两个产品。浏览器 Playground 只执行前端包，但文档部署需要两个 npm 包的对应版本都可用。Node 版迭代至 Beta 3 时，浏览器版仍为 2.5.0。拆分让两个项目可以各自解释支持范围，并独立发布修复。

### 迁移基线

| 指标 | stock-sdk 2.5.0 | stock-node-sdk 0.1.0-beta.3 |
| --- | ---: | ---: |
| SDK 方法及对应 CLI 命令 | 94 | 114 |
| MCP 默认工具 | 26 | 32 |
| MCP 全量工具 | 93 | 113 |
| 运行时依赖 | 无 | undici |

Node 的 114 个方法由 94 个通用方法和 20 个扩展方法组成。`batch.raw` 未注册为 MCP 工具。迁移时比较名称、参数、默认值和行为，数量只用于快速发现遗漏。

### 共享代码的处理

按基线提交统计，`packages/stock-sdk/src` 仅有 9 个薄入口文件。Node 包的 46 个源文件中有 41 个直接引用私有工作区包 `@stock-sdk/core`，涉及 25 个导入路径。沿两端入口追踪静态导入、再导出和类型引用，158 个核心源文件中有 156 个被双方引用。这反映源码耦合程度，不能据此推算发布包体积。

| 选择 | 收益 | 成本与结论 |
| --- | --- | --- |
| 只拆官网，保留单仓 | 改动最小 | 构建、变更和版本仍会互相影响 |
| Node 包依赖 npm 的 stock-sdk | 少维护一份实现 | 已发布的公共 API 无法提供全部内部请求、路由、解析和工具生成能力 |
| 立即发布第三个 core 包 | 统一维护底层实现 | 需先稳定内部接口，另行管理版本、权限与发布顺序 |
| **从同一提交迁入所需核心和测试** | 两仓独立构建，保留现有实现 | **采用此方案**，用回归样本和修复记录控制后续差异 |

迁移时保留相关提交历史、作者归属、许可证和源提交标识。先用仓库内模块承接现有代码，不引入对旧仓库目录、Git 子模块或私有工作区包的外部依赖。原仓库仍需保留其 A 股 K 线用到的路由及备用源逻辑。

修复两端通用的数据解析、单位换算或指标公式时，在变更说明中标明另一端是否受影响，并使用相同的输入样本验证。稳定模块若反复需要同步修复，再评估提取为独立版本的共享库。

## 技术架构

沿用 TypeScript、pnpm、tsup、Vitest、MSW、VitePress 和 undici。首轮迁移保留 Beta 3 的 Node.js 18.17+ 兼容目标、ESM、CommonJS、类型声明和子路径导出。后续运行时版本策略独立评估。

### 目标目录（提案）

首轮按现有模块边界迁入，目录整理与行为变更分开提交。

```text
stock-node-sdk/
├── src/
│   ├── sdk.ts                 # StockNodeSDK 门面
│   ├── index.ts               # 公共导出
│   ├── core/                  # 请求策略、时间、错误、内存缓存
│   ├── transport/             # Node HTTP、代理、Cookie 和会话
│   ├── router/                # 能力过滤、选源、健康度、调用轨迹
│   ├── markets/               # 市场注册表和 cn、hk、us 定义
│   ├── symbols/               # 证券解析和标准标识
│   ├── providers/             # 上游请求与原始响应解析
│   ├── adapters/              # 声明源能力并转换到通用数据模型
│   ├── schemas/               # 输入、输出与元信息类型
│   ├── services/              # 行情、财报、公告等业务编排
│   ├── storage/               # 磁盘缓存和可插拔存储
│   ├── indicators/            # 指标与筹码分布
│   ├── signals/               # 信号
│   ├── screener/              # 选股和回测
│   ├── spec/                  # 方法参数、工具描述和输出规则
│   ├── mcp/                   # MCP 服务
│   └── cli/                   # 命令行
├── test/                      # unit、contract、fixtures、integration
├── docs/                      # 架构决策与迁移方案
├── website/                   # 独立文档站与 Playground
├── scripts/                   # 构建和文档生成
└── package.json
```

### 查询流程

```mermaid
flowchart TD
    A["MCP / CLI / TypeScript"] --> B["业务服务与证券身份校验"]
    B --> C["SourceRouter 按能力和健康度选源"]
    C --> D["SourceAdapter 调用匹配的 provider"]
    D --> E["统一字段、单位和时间"]
    E --> F{"符合请求口径且覆盖完整？"}
    F -->|是| G["返回结果与来源"]
    F -->|否| H{"还有符合条件的备源？"}
    H -->|有| I["保留有效报价，仅补查缺失标的"]
    I --> C
    H -->|无| J["明确报告部分结果、合法空集或错误"]
```

该流程描述多源批量报价。单一数据源接口应在能力表中标明限制。历史 K 线按序列校验，不随意拼接复权基准不同的结果。

- **选源**　默认无需传入源名称。复用 `SourceRouter`、`SourceAdapter.supports()`、`requiredFields` 和健康度记录。保留显式选源与 `registerAdapter()` 扩展方式。
- **口径**　A 股前复权或后复权查询跳过只提供不复权数据的源。严格模式下找不到合格数据时返回明确错误。筹码分布还需要有效换手率。
- **请求治理**　沿用 `NodeHttpClient`、代理池、Cookie、会话和取消信号。保留 Beta 3 的 A 股历史 K 线按源排队、限速、退避和冷却。避免将某一源的临时故障扩大到无关市场。
- **缓存与溯源**　保留 `FileCacheStore` 和 `withMeta()`。缓存键区分证券、日期范围、复权、数据口径与选源约束。降级或不完整结果不能覆盖有效完整快照。

### 现有数据源举例

| 能力 | 数据来源 | 约束 |
| --- | --- | --- |
| 中美港报价 | 腾讯、新浪、东方财富，港美股另有 CNBC，美股另有 Nasdaq | 按证券身份校验，保留首个有效报价 |
| 日线与公司行动 | 东方财富、腾讯、新浪及部分海外源 | 市场、复权方式、起始日期、字段覆盖各有差异 |
| 财报与公告 | 东方财富、巨潮、港交所披露易、Nasdaq、SEC EDGAR | 区分报表币种、交易币种、报告期和实际披露时间 |
| 历史参考数据与宏观数据 | Tushare Pro、ECB、FRED、Alpaca | Tushare Pro、FRED、Alpaca 需相应凭据和数据权限 |

新增源先核实使用条件、频率限制与覆盖范围，再对真实上游做小规模验证，并为正常、缺字段、限流和异常响应补充离线样本。公开可访问不代表允许再分发。

## 市场扩展与统一查询

### 用市场定义承接差异（提案）

当前行情使用 `CN`、`HK`、`US`，部分日历和指标参数使用 `A`、`HK`、`US`。符号模型还包含 `GLOBAL`。在兼容入口将 `A` 映射为内部标识 `CN`，保留已有输入和输出格式。未来具体证券市场使用各自的标识。

市场定义负责代码解析、交易所、时区、交易时段、休市日、半日市及默认币种。数据源适配器声明自己能提供的能力。调用时取两者与用户授权范围的交集。

```ts
interface MarketDefinition {
  id: string
  name: string
  timezone: string
  defaultCurrency: string
  exchanges: readonly ExchangeDefinition[]
  normalizeSymbol(input: string): NormalizedSymbol
  calendar: TradingCalendar
  capabilities: readonly MarketCapability[]
}

marketRegistry.register(cnMarket)
marketRegistry.register(hkMarket)
marketRegistry.register(usMarket)
```

| 市场 | 标识 | 默认币种 | IANA 时区 | 范围 |
| --- | --- | --- | --- | --- |
| 中国大陆 | CN | CNY | Asia/Shanghai | 首期 |
| 中国香港 | HK | HKD | Asia/Hong_Kong | 首期 |
| 美国 | US | USD | America/New_York | 首期 |
| 日本 | JP | JPY | Asia/Tokyo | 扩展示例 |
| 新加坡 | SG | SGD | Asia/Singapore | 扩展示例 |
| 英国 | GB | GBP | Europe/London | 扩展示例 |

使用市场、交易所、资产类型和代码共同标识证券。保留前导零、不同股类及交易所别名。默认币种仅供参考，实际交易币种、财报币种和金额单位分别记录。交易日使用市场本地日期，时间点给出 UTC 时间戳和市场时区。

例如，Beta 3 将裸代码 `7203` 推断为港股 `07203`。接入日本后，`7203` 也可能指东京上市的丰田汽车。现有港股入口保留原规则。新入口遇到多种有效解释时要求补充市场或交易所，避免查询到错误标的。

### 调用方式

保留 Beta 3 的分市场方法。

```ts
await sdk.quotes.cn(['600519'])
await sdk.quotes.hk(['00700'])
await sdk.quotes.us(['AAPL'])
```

拟新增以下统一入口。跨市场批量请求按市场分组执行，再按请求顺序返回结果和缺失项。

```ts
await sdk.quotes.get([
  { market: 'CN', code: '600519' },
  { market: 'HK', code: '00700' },
  { market: 'US', code: 'AAPL' }
])

await sdk.kline.history({
  market: 'US',
  symbol: 'AAPL',
  period: 'daily',
  startDate: '2025-01-01',
  endDate: '2025-12-31'
})
```

新增市场时，注册市场定义和已验证的适配器，更新能力矩阵、工具参数和文档。用跨市场同码、节假日、半日市、夏令时、币种和不支持的复权方式做契约测试。保持现有查询方法签名稳定。

## 面向 Agent 的数据契约

### 让调用方识别部分成功

在 Beta 3 上用离线适配器模拟请求 `600519` 和 `000001`，上游仅返回前者。SDK 的 `withMeta()` 可从 `trace.coverage.missingSymbols` 读到后者，MCP 成功响应中却只有一条报价。Agent 可能据此得出两只股票都已参与比较的错误结论。

提案为新工具或显式选择结构化输出的调用提供 `data` 和 `meta`。保留现有 SDK 的数组和对象返回值，旧工具的响应格式不能在迁移时静默改变。缺失、延迟和截断等重要信息需出现在模型可以读取的内容中，详细路由轨迹可放入 MCP 的 `_meta`。

以下为模拟结果，字段和价格仅供说明。

```json
{
  "data": [
    {
      "market": "CN",
      "symbol": "600519",
      "price": 1450.25,
      "currency": "CNY",
      "source": "tencent",
      "asOf": "2026-12-14T07:00:00Z"
    }
  ],
  "meta": {
    "requested": 2,
    "returned": 1,
    "missingSymbols": ["000001"],
    "partial": true,
    "degraded": false,
    "truncated": false,
    "cacheHit": false,
    "fetchedAt": "2026-12-14T07:00:05Z"
  }
}
```

| 状态 | 含义 | Agent 应如何处理 |
| --- | --- | --- |
| `partial` | 请求的标的或区间未完全覆盖 | 标注缺口，避免给出覆盖全部标的的排名或结论 |
| `degraded` | 使用了备用源 | 检查字段和时间口径。切源后也可能获得完整结果 |
| `truncated` | 工具为控制上下文只返回部分已取得的数据 | 按页、日期或字段继续查询 |
| `cacheHit` | 读取了缓存 | 使用数据时间判断新鲜度，不以读取时间代替数据时间 |

多源混合结果逐条记录来源和时间。区分行情时间、抓取时间、申报时间及历史查询截止日。对适用数据附上原始披露链接、延迟状态、单位和复权口径。未知字段保留为空，避免把缺失价格当作零。

合法空集、未授权、能力不支持、限流和网络错误需可区分。失败时保留稳定错误码和可用的 HTTP 状态、网络错误码。错误信息、缓存与日志不得暴露凭据。

### 控制工具数量和输出规模

保留 Beta 3 的 `core`、`full` 和工具名称白名单。提案按任务增设工具组，由同一份方法定义派生 CLI 参数、MCP 输入 Schema、文档和 Playground 表单。只有启用所依赖工具时才展示对应提示词。

| 工具组 | 主要用途 |
| --- | --- |
| `core` | 高频行情、搜索、日历和基础研究 |
| `market` | 报价、K 线、资金流向 |
| `research` | 财报、公告、新闻、股东 |
| `technical` | 指标和信号 |
| `screening` | 批量行情、筛选和排序 |
| `macro` | 宏观序列和汇率 |
| `full` | 全部工具 |

例如查询“今日 A 股涨幅前 20”时，在 SDK 内完成取数、去重、筛选和排序，只向模型返回结果、实际覆盖范围和必要字段。覆盖不完整时明确写成“已获取范围内的前 20”。

复合工具候选包括 `get_stock_overview`、`compare_stocks`、`get_market_overview`、`get_financial_summary`、`get_recent_announcements`、`get_sector_performance` 和 `screen_stocks`。先评估 [stock-sdk-mcp](https://github.com/chengzuopeng/stock-sdk-mcp) 已有 Skills、Prompts 和复合工具的复用价值，再决定兼容方式。旧项目的下线或迁移单独决策。

## 文档站和 Playground

前端站保留浏览器直连示例、Vue / React 接入、可视化、指标和在线 Playground。原 Node 指南、扩展 API 和 AI 文档地址保留跳转或迁移说明，避免已发布包中的链接失效。

Node 站拟使用独立域名，候选为 `stock-node-sdk.linkdiary.cn`。首页以 MCP 接入和一次可核验查询为主，提供 Codex、Claude、Cursor、OpenClaw 等客户端配置。独立维护 CLI、SDK API、市场与源覆盖矩阵、错误处理、版本记录、`llms.txt`、`llms-full.txt` 和工具 Schema。方法及工具数量从实际注册表生成。

1. **在线静态体验**。从方法定义生成参数表单、TypeScript、CLI 和 MCP 调用示例。展示带日期、来源和说明的授权样本或模拟结果，清楚标识数据时效与切源轨迹。
2. **本地真实执行**。计划通过 `npx stock-node-sdk playground` 启动本机服务，由用户自己的 Node.js 环境请求上游。默认绑定本机回环地址，凭据由本地进程读取，避免向公共站点上传。该命令尚未发布。

## 迁移顺序与验收标准

### 阶段一　迁入现有实现并验证兼容性

- [ ] 固定原仓库的源提交，核对与 Beta 3 之间的差异。保留原始历史、作者和 ISC 许可声明。迁入 Node 源码、所需核心模块、方法定义、测试、Mock、构建与类型配置。
- [ ] 从干净目录安装依赖、类型检查、构建、运行离线测试和打包。在仓库外安装生成的 tarball，验证其 JavaScript 和类型声明没有残留的工作区引用。
- [ ] 对照 Beta 3 验证 114 个方法及命令、32 个默认 MCP 工具和 113 个全量工具。检查实际调用、选项默认值、工具名称、参数 Schema、环境变量和错误码。
- [ ] 验证 ESM、CommonJS、TypeScript、CLI、MCP stdio 初始化和工具调用。检查 `router`、`indicators`、`symbols`、`signals`、`screener`、`cache`、`errors`、`mcp` 及 `package.json` 子路径。
- [ ] 对两版运行相同的固定样本。覆盖跨市场证券匹配、逐标的补齐、分页缺页、严格复权、取消、限流冷却、SEC 历史可见性、财报币种和半日市。
- [ ] 单独报告真实数据源测试。标明成功、失败、网络环境受限以及因缺少授权跳过的用例，区分离线验证与真实可用性。

### 阶段二　独立文档与发布

- [ ] 建立独立 CI、数据源健康检查、双语文档、文档一致性校验、打包及部署流程。文档只检查本项目的发布版本。
- [x] 沿用 npm 包名 `stock-node-sdk`，更新 `repository`、`homepage`、`bugs` 和安装示例。首个独立开发版为 `0.1.0-beta.4`，尚未发布。
- [ ] 核对旧工作流没有待发布任务，停用旧仓库的 Node 发布入口，再将 npm Trusted Publisher 指向新仓库和实际发布工作流。确保同一时间只有一处可以发布 Node 包。
- [ ] 仓库初期保持私有。公开仓库、部署公开站点及发布 npm 包分别安排。公开发布前检查访问范围、包内容、来源证明和链接可访问性。
- [ ] 公开仓库并配置 npm Trusted Publisher 后，核对版本未占用、`beta` 和 `latest` 指向，更新双语版本记录与 README 的发布状态。确认发布时，仅给已通过 CI 的 `main` 提交打与 `package.json` 匹配的 `vX.Y.Z-beta.N` 标签。独立仓库的 [release.yml](../.github/workflows/release.yml) 会重新校验并通过 OIDC 发布到 `beta`，保留现有安装路径。用公开 registry 安装实际发布版本，验证 CLI、MCP、类型和文档链接。正式版发布单独决定 `latest` 的切换。

### 阶段三　原仓库恢复前端定位

- [ ] 新仓库独立构建、兼容验证和发布验证完成后，再移除原仓库中的 Node 专属包、脚本、探活任务和文档生成依赖。保留浏览器版依赖的核心逻辑及历史发布记录。
- [ ] 同步原仓库简介、README、站点首页、导航、Playground 与 AI 文档，提供迁移链接。核验旧版用户访问 Node 指南和扩展 API 的路径。
- [ ] 单独验证前端包构建、浏览器直连、现有 Node.js 兼容入口、CLI、MCP 和前端文档部署。两个工程均不依赖对方的本地目录。

### 阶段四　按独立产品迭代

- [ ] 优先补齐 MCP 部分成功提示，用“两只股票仅返回一只”的样本验证模型可见的缺失信息。
- [ ] 抽取市场定义，增加统一报价和历史查询，通过模拟第四市场验证可扩展性。保留旧方法并对比调用结果。
- [ ] 逐步上线场景工具组、复合工具和两阶段 Playground。记录典型任务的工具调用次数、返回大小与数据覆盖率。

### 风险与回退

| 风险 | 处理方式 |
| --- | --- |
| 新仓库缺少隐式依赖 | 从全新克隆构建并在仓库外消费 tarball，失败时保留原包和原文档 |
| 同一上游在两仓出现解析差异 | 记录源提交及相关修复，优先共享可重放样本和契约断言 |
| 旧入口行为发生变化 | 基于相同样本与 Beta 3 比对，将新接口和结果格式放入后续迭代 |
| 发布切换失败 | 暂停新发布，保留上一可用版本和文档。需要退回旧流程时先核对唯一发布方，已发布的版本号不复用 |
| 文档与真实能力不一致 | 从方法注册表生成工具清单，按市场、口径和授权要求维护覆盖表 |

## 基线参考

以下链接固定到评估时的原仓库提交，便于拆仓后回查实现与测试。

- [Node SDK 入口与服务编排](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/packages/stock-node-sdk/src/sdk.ts)
- [路由与数据源契约](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/packages/core/src/router/types.ts)
- [证券代码解析](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/packages/core/src/symbols/normalize.ts)
- [方法与产物冒烟测试](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/packages/stock-node-sdk/test/unit/dist-smoke.test.ts)
- [MCP 结果处理](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/packages/core/src/mcp/result.ts)
- [原发布工作流](https://github.com/chengzuopeng/stock-sdk/blob/20970b5b5e90f2bf42986ce66c61046c5f7f691e/.github/workflows/release.yml)
