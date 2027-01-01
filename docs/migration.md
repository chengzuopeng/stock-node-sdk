# 迁移记录

以 [stock-sdk 20970b5](https://github.com/chengzuopeng/stock-sdk/tree/20970b5b5e90f2bf42986ce66c61046c5f7f691e) 的 `packages/stock-node-sdk` 和 `packages/core` 为基础，原始代码延续 [ISC 许可](../LICENSE)。在独立仓库中合并为 `src` 和 `test`，保留 Node 门面、数据源、命令和工具。去除浏览器门面、DOM 协议分支和专属测试。旧版共享回归用例在测试仅提供不复权数据的备源时显式指定不复权，Node 版继续默认严格校验。

## 对照基线

`test/contract/beta3.json` 记录 npm 发布包 `stock-node-sdk@0.1.0-beta.3` 的运行时导出和所有 MCP 工具的层级、输入 Schema 摘要。摘要采用省略 description 的 JSON 串的 SHA-256。另从源提交提取 114 个方法声明的摘要，检查路径、参数映射、默认值和选项。使用原测试样本校验方法和选源行为，另用独立消费工程验证 tarball 的双模块格式、类型、CLI 和 MCP。线上数据源实测与离线回归分开运行。

## 拆仓后的行为对照

第二次对照使用 [stock-sdk 6b9d5c8](https://github.com/chengzuopeng/stock-sdk/tree/6b9d5c8f631275b85b1de5a48191556185a3335b)。沿用原仓库的 ISC 许可，保留独立 Node 端的传输、路由、质量报告和工具组。

- [#92](https://github.com/chengzuopeng/stock-sdk/pull/92)、[#93](https://github.com/chengzuopeng/stock-sdk/pull/93)、[#95](https://github.com/chengzuopeng/stock-sdk/pull/95) 的 CCI、BIAS、MACD、交叉信号及 TA-Lib 参考用例，包含 mario4tier、juno-kyojin、Link cheng 和 chengzuopeng 的工作。
- [#94](https://github.com/chengzuopeng/stock-sdk/pull/94) 的 Cookie 范围、巨潮 HTTPS、MCP 退出与 RSI 边界，来自 linkdiary 和 chengzuopeng。
- [#96](https://github.com/chengzuopeng/stock-sdk/pull/96) 的东财分页、板块、股本、上市日期和情绪榜单，来自 chengzuopeng。[#98](https://github.com/chengzuopeng/stock-sdk/pull/98) 的美股特殊指数代码回读来自 Boombroke。

`pnpm test` 在独立检出中验证 Beta 3 基线、七个新方法和跨仓行为快照。对照上游时，在两个可信的本地仓库分别安装锁定依赖，再从本仓库运行 `pnpm test:parity ../stock-sdk`。此命令优先加载单包仓库的 `src`，也兼容旧版 `packages/core/src`。当前对照 101 个共享方法、111 个 CLI 命令（含快捷命令）、100 个实际注册的共享 MCP 工具和 22 组离线行为。检查参数、别名、工具分级和输入 Schema，也覆盖美股代码、复权降级、休市、半日市及指标计算。原有 20 个 Node 扩展的契约由本仓库的 Beta 3 基线验证。Cookie、代理和会话仅在本仓库测试，运行对照命令无需原仓库保留任何 Node 包源码。

[跨仓检查](../.github/workflows/stock-sdk-parity.yml) 每周一及手动触发时读取 `stock-sdk/master`。差异会列在任务摘要并使该任务失败。独立 PR 不依赖另一个仓库的分支或检查结果。任务只使用固定仓库和本地样本，不写入上游。

更新基线时，先审查上游差异，再更新 `test/contract/stockSdkCases.ts` 的用例和路径，以及对应的快照。保留已发布版本的 `beta3.json`。测试和运行时都无需把另一个仓库加入工作区。

## 原始提交与作者

以下索引链接到原仓库的完整提交和署名。原仓库保留更早的 [拆包前历史](https://github.com/chengzuopeng/stock-sdk/commits/e3686ca~1/)。

- [b13529f](https://github.com/chengzuopeng/stock-sdk/commit/b13529f4ffd639690410697c9e30209ec057adde) · chengzuopeng · chore(release): 准备 stock-node-sdk Beta 3
- [45c1614](https://github.com/chengzuopeng/stock-sdk/commit/45c1614e41ba87283f20902523a1760a3edf7485) · Link cheng · fix(node): 收紧 A 股历史 K 线重试与冷却
- [85a22a4](https://github.com/chengzuopeng/stock-sdk/commit/85a22a4bfeee53e8031dbaba375515d9a494d0dc) · Link Cheng · fix(node): preserve quote and pagination integrity
- [923c524](https://github.com/chengzuopeng/stock-sdk/commit/923c5241f1c6d719532b964e6a0c2a644e42dc04) · lindacheng625 · fix(node): 修复 SEC 局部限流泄漏、Nasdaq PSE 映射、clist 末页抖动与美股特殊标的
- [cb20c3a](https://github.com/chengzuopeng/stock-sdk/commit/cb20c3a797b12357158b602f0a253ff637830aa8) · lindacheng625 · fix(node): 修复多源行情/分页/SEC限流/美股财报币种与Nasdaq ETF兼容问题
- [42bdec4](https://github.com/chengzuopeng/stock-sdk/commit/42bdec4b22b7142c4e12b66258dd7d14af1df2d9) · Link cheng · feat(node): 扩展历史与参考数据并准备 Beta 2
- [4c1ae91](https://github.com/chengzuopeng/stock-sdk/commit/4c1ae915c5cd8fcc1854e694580c916c6295498e) · Link · fix: 兼容旧版取消信号与跨上下文 JSON 错误
- [cb58d5e](https://github.com/chengzuopeng/stock-sdk/commit/cb58d5e1f3700242bdcd554105775b3b7d6f7f12) · Link cheng · fix: 使用 Nasdaq 固定日期窗口偏移分页
- [d7fba55](https://github.com/chengzuopeng/stock-sdk/commit/d7fba55b889c6350efe116e2b663defbaed00923) · Link cheng · fix: 拒绝 Nasdaq 历史窗口的空集与缺口
- [95131ac](https://github.com/chengzuopeng/stock-sdk/commit/95131ac7afc5708f6950d350401bcc28f1049b56) · Link cheng · test: 记录 Nasdaq 长区间实测响应
- [f9d5a0a](https://github.com/chengzuopeng/stock-sdk/commit/f9d5a0ae7d6813d3235ecc32af546b9e423b288f) · Link cheng · fix: 完成 stock-node-sdk 首发准备与回归校验
- [b67a779](https://github.com/chengzuopeng/stock-sdk/commit/b67a779ea51d4d6e2f5ab5d8efef4de003c8d88f) · Link cheng · Merge origin/master into feat/monorepo-stock-node-sdk
- [6de0964](https://github.com/chengzuopeng/stock-sdk/commit/6de09647a123d696d01ff09aa6f5a0b66859a61f) · chengzuopeng · feat(node-sdk): add stock-node-sdk beta with multi-source failover, financials, news, and filings
- [e3686ca](https://github.com/chengzuopeng/stock-sdk/commit/e3686ca1ddfac9574481e1e149c1c35bb3c6c104) · chengzuopeng · refactor(core): migrate to pnpm monorepo with shared @stock-sdk/core and router
