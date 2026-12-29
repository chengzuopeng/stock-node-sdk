---
layout: home
hero:
  name: stock-node-sdk
  text: Market data for agents
  tagline: Request Chinese, Hong Kong and US quotes together. See which symbols returned, how fresh the quotes are and which sources supplied them.
  image:
    src: /coverage.svg
    alt: Simulated response showing two of three requested quotes
  actions:
    - theme: brand
      text: Connect MCP
      link: /en/mcp/
    - theme: alt
      text: Try Playground
      link: /playground/index.html?lang=en
features:
  - title: Identify missing data
    details: See exactly which quotes are missing before comparing stocks.
    link: /en/guide/quality
  - title: Resolve symbols
    details: Keep leading zeros, distinguish exchanges and add market definitions to an SDK instance.
    link: /en/guide/markets
  - title: Limit context
    details: Filter and rank locally. Return selected fields, page counts and the scope of each result.
    link: /en/mcp/tools
---

## Check a known exchange session

<!--@include: ./guide/counts.md-->

After building the development version, verify the published New York half day below. Expect `half_day` and a 13:00 local close.

```sh
node dist/cli.js calendar sessions --market US --startDate 2026-11-27 --quality
```

[Build locally](/en/guide/start) · [Tool schemas](/tools.json) · [llms.txt](/llms.txt) · [Full text](/llms-full.txt)
