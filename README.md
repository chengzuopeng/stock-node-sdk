# stock-node-sdk

面向 AI Agent 和 Node.js 开发者的金融数据 SDK。通过 MCP、CLI 和 TypeScript API 查询 A 股、港股、美股行情及相关金融数据。调用方默认无需指定数据源，SDK 按查询条件选择可用数据源，并为支持多源的接口提供自动切换。

**独立开发中，尚未发版。** 本仓库已迁入 Node 版及其测试。[迁移记录](docs/migration.md)保留了源码基线和作者信息。现有 npm Beta 版本仍来自 [stock-sdk 单仓双包工程](https://github.com/chengzuopeng/stock-sdk/tree/20970b5b5e90f2bf42986ce66c61046c5f7f691e/packages/stock-node-sdk)。

## 设计与迁移

- [独立仓库设计与迁移方案](docs/design.md)
- [市场扩展与统一查询](docs/design.md#市场扩展与统一查询)
- [Agent 如何识别数据缺失](docs/design.md#面向-agent-的数据契约)
- [迁移顺序与验收标准](docs/design.md#迁移顺序与验收标准)

## 使用现有 Beta

在 Node.js 18.17 或更高版本中，可以直接启动基于标准输入输出的 MCP 服务。

```sh
npx -y stock-node-sdk@beta mcp
```

也可以先通过 CLI 查询单只股票的行情。

```sh
npx -y stock-node-sdk@beta quotes cn 600519 --pretty
```

[npm 包](https://www.npmjs.com/package/stock-node-sdk) · [现有 Beta 指南](https://stock-sdk.linkdiary.cn/guide/node-sdk) · [浏览器直连版 stock-sdk](https://github.com/chengzuopeng/stock-sdk)

## 本地开发

使用 Node.js 22+ 和 pnpm 10.34.4，SDK 运行时仍支持 Node.js 18.17+。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test
pnpm test:pack
node dist/cli.js mcp
```

默认测试使用离线样本。单独运行 `pnpm test:integration` 会访问真实上游，部分接口需要用户自己的数据源授权。
