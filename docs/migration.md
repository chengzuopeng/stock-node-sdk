# 迁移记录

以 [stock-sdk 20970b5](https://github.com/chengzuopeng/stock-sdk/tree/20970b5b5e90f2bf42986ce66c61046c5f7f691e) 的 `packages/stock-node-sdk` 和 `packages/core` 为基础，原始代码延续 [ISC 许可](../LICENSE)。在独立仓库中合并为 `src` 和 `test`，保留 Node 门面、数据源、命令和工具。去除浏览器门面、DOM 协议分支和专属测试。旧版共享回归用例在测试仅提供不复权数据的备源时显式指定不复权，Node 版继续默认严格校验。

## 对照基线

`test/contract/beta3.json` 记录 npm 发布包 `stock-node-sdk@0.1.0-beta.3` 的运行时导出和所有 MCP 工具的层级、输入 Schema 摘要。摘要采用省略 description 的 JSON 串的 SHA-256。另从源提交提取 114 个方法声明的摘要，检查路径、参数映射、默认值和选项。使用原测试样本校验方法和选源行为，另用独立消费工程验证 tarball 的双模块格式、类型、CLI 和 MCP。线上数据源实测与离线回归分开运行。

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
