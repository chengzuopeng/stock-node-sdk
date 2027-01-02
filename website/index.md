---
layout: home
hero:
  name: stock-node-sdk
  text: 为 Agent 查询中美港行情
  tagline: 用一次调用查询多个市场。看清哪些标的有报价、何时更新、是否切过数据源。
  image:
    src: /coverage.svg
    alt: 三个标的中两个有报价，一个缺失的模拟结果
  actions:
    - theme: brand
      text: 接入 MCP
      link: /mcp/
    - theme: alt
      text: 试用 Playground
      link: /playground/index.html
features:
  - title: 让 Agent 看见缺失
    details: 两只股票只有一只返回数据时，工具会明确列出缺失标的。
    link: /guide/quality
  - title: 统一证券标识
    details: 批量查询 CN、HK、US。保留原有分市场接口，支持自定义市场和数据源。
    link: /guide/markets
  - title: 控制上下文大小
    details: 在本机筛选、排序和分页，只向模型返回必要字段和覆盖范围。
    link: /mcp/tools
---

## 从一个可以核对的交易日开始

<!--@include: ./guide/counts.md-->

网页需要直接取行情、无需部署后端时，推荐 [stock-sdk](https://github.com/chengzuopeng/stock-sdk)。开发 Agent、定时任务或服务端应用时，推荐 **stock-node-sdk**。Node.js 能接入更多受浏览器跨域等限制的公开数据源，并按标的补查缺失行情。内置源无需申请密钥。

用这条命令检查纽约交易所半日市。结果中的 `kind` 应为 `half_day`，当地收盘时间为 13:00。

```sh
npx -y stock-node-sdk@beta calendar sessions --market US --startDate 2026-11-27
```

[安装与使用](/guide/start) · [下载工具 Schema](/tools.json) · [llms.txt](/llms.txt) · [完整文本](/llms-full.txt)
