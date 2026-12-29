# stock-node-sdk

- 在本仓库独立开发。运行时仅支持 Node.js 18.17+。保持 npm 包名、ESM/CJS、类型声明、子路径、CLI 和 MCP 向后兼容。
- HTTP 使用 NodeHttpClient。保留上游返回的 JSONP、JS 变量等格式的纯文本解析。禁止在 SDK 中依赖 DOM、注入脚本、执行上游代码或探测浏览器环境。
- 新接口写明市场、货币、单位、时间、复权和缺失语义。多源适配复用 SourceRouter，按请求能力筛选，不能用其他复权口径静默补齐。
- 用 pnpm install --frozen-lockfile 安装。提交前运行 pnpm typecheck、pnpm build、pnpm test 和 pnpm test:pack。离线测试用 MSW 或本地适配器，真实上游测试单独运行和报告。
- /docs/local/ 仅供本地存放私有文档。不得将其加入版本控制、打包产物、网站或生成器输入。凭据只从调用方环境读取。
- 发布 npm、部署站点和切换仓库可见性需单独安排。
- 维护 src/spec 中的方法定义，修改后运行 pnpm docs:generate、pnpm build:docs 和 pnpm test:playground。静态页面与 SDK 源码分别位于 playground 和 src，两者仅通过工具清单与本机 JSON 接口通信。
