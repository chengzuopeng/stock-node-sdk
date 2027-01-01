import { defineConfig } from 'vitepress';

function theme(en = false) {
  const path = en ? '/en/' : '/';
  const item = (zh: string, eng: string, target: string) => ({
    text: en ? eng : zh,
    link: path + target,
  });
  const first = item('快速开始', 'Get started', 'guide/start');
  const mcp = item('接入 MCP', 'MCP setup', 'mcp/');
  const api = item('API 索引', 'API reference', 'api/');
  const playground = {
    text: 'Playground',
    link: '/playground/index.html' + (en ? '?lang=en' : ''),
    target: '_self',
  };
  return {
    nav: [first, mcp, api, playground, {
      text: en ? 'Browser SDK' : '浏览器 SDK',
      link: 'https://github.com/chengzuopeng/stock-sdk',
    }],
    sidebar: [
      {
        text: en ? 'Essentials' : '使用指南',
        items: [
          first,
          item('市场与数据源', 'Markets and sources', 'guide/markets'),
          item('数据质量与错误', 'Quality and errors', 'guide/quality'),
          item('请求治理', 'Request controls', 'guide/requests'),
          item('命令行', 'CLI', 'guide/cli'),
          playground,
        ],
      },
      {
        text: 'Agent',
        items: [
          mcp,
          item('工具目录', 'Tool directory', 'mcp/tools'),
          item('技能配置', 'Skills', 'skills/'),
          item('技能清单', 'Skill catalog', 'skills/catalog'),
        ],
      },
      {
        text: 'SDK',
        items: [
          api,
          item('行情与 K 线', 'Quotes and bars', 'api/quotes-kline'),
          item('指标、选股与回测', 'Indicators and backtesting', 'api/analysis'),
          item('财报与参考数据', 'Financial and reference data', 'api/details'),
          item('版本记录', 'Releases', 'guide/releases'),
        ],
      },
    ],
    outline: { label: en ? 'On this page' : '本页导航' },
  };
}

export default defineConfig({
  title: 'stock-node-sdk',
  description: 'Node.js market data for agents · MCP, CLI and TypeScript',
  lang: 'zh-CN',
  lastUpdated: false,
  cleanUrls: false,
  locales: {
    root: { label: '简体中文', lang: 'zh-CN', themeConfig: theme() },
    en: { label: 'English', lang: 'en-US', themeConfig: theme(true) },
  },
  themeConfig: {
    logo: '/mark.svg',
    search: { provider: 'local' },
    footer: { message: 'stock-node-sdk · ISC', copyright: 'Development documentation' },
  },
});
