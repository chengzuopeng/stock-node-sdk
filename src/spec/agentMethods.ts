import { numericFields } from '../markets/fields';
import type { MethodSpec, ParamSpec } from './methods';

const symbol = [{ name: 'symbol', required: true, desc: '证券代码，如 600519、00700、AAPL' }];
const market: ParamSpec = {
  flag: 'market',
  type: 'enum',
  enum: ['CN', 'A', 'HK', 'US'],
  upper: true,
  desc: '市场',
};
const limit: ParamSpec = {
  flag: 'pageSize',
  field: 'limit',
  type: 'number',
  default: 10,
  desc: '每页 1–50 条',
};
const page: ParamSpec[] = [{ flag: 'page', type: 'number', default: 1, desc: '页码从 1 开始' }, limit];
const order: ParamSpec = {
  flag: 'order',
  type: 'enum',
  enum: ['asc', 'desc'],
  default: 'desc',
  desc: '升序或降序',
};
const projection: ParamSpec[] = [
  {
    flag: 'fields',
    type: 'string',
    desc: '逗号分隔，如 name,price,changePercent,volume,amount,marketCap,peTTM,pb,source,timestamp，始终保留市场和代码',
  },
  {
    flag: 'sortBy',
    type: 'enum',
    enum: ['price', 'changePercent', ...numericFields],
    desc: '排序字段，跨币种不可按价格排序',
  },
  order,
  ...page,
];
const snapshotId: ParamSpec = {
  flag: 'snapshotId',
  type: 'string',
  desc: '同一 SDK 实例或 MCP 会话内的快照 ID，分页时复用。CLI 单次运行有效',
};
const methods: MethodSpec[] = [
  {
    path: ['market', 'snapshot'],
    toolName: 'create_market_snapshot',
    argShape: 'options',
    summary: '获取市场快照 ID、已观测数量、行情时间和过期时间，默认保存 60 秒',
    params: [market, { flag: 'ttlMs', type: 'number', desc: '保留毫秒数，最大 300000' }],
  },
  {
    path: ['agent', 'stockOverview'],
    toolName: 'get_stock_overview',
    argShape: 'positional',
    positional: symbol,
    summary: '个股报价与最近 20 根前复权日线的均价和可用范围',
  },
  {
    path: ['agent', 'compareStocks'],
    toolName: 'compare_stocks',
    argShape: 'codes+options',
    codesDesc: '2–50 个证券代码，支持 CN:600519、HK:00700、US:AAPL',
    summary: '跨市场对比报价，默认保持输入顺序，标注缺失证券',
    params: projection,
  },
  {
    path: ['agent', 'marketOverview'],
    toolName: 'get_market_overview',
    argShape: 'options',
    params: [market, snapshotId, limit],
    summary: '当前市场已获取报价的涨跌家数与涨跌榜，两侧各返回至多 limit 条',
  },
  {
    path: ['agent', 'financialSummary'],
    toolName: 'get_financial_summary',
    argShape: 'symbol+options',
    positional: symbol,
    params: page,
    summary: '财报摘要，含报告期、披露日期、收入利润、ROE 和报表币种',
  },
  {
    path: ['agent', 'recentAnnouncements'],
    toolName: 'get_recent_announcements',
    argShape: 'symbol+options',
    positional: symbol,
    params: page,
    summary: '按页查询近期公告，在当前页内去重并按发布日期排序，保留原文链接',
  },
  {
    path: ['agent', 'sectorPerformance'],
    toolName: 'get_sector_performance',
    argShape: 'options',
    params: [
      {
        flag: 'kind',
        type: 'enum',
        enum: ['industry', 'concept'],
        default: 'industry',
        desc: '行业或概念',
      },
      order,
      ...page,
    ],
    summary: 'A 股行业或概念涨跌幅排名及领涨股',
  },
  {
    path: ['agent', 'screenStocks'],
    toolName: 'screen_stocks',
    argShape: 'options',
    summary: '在已获取的有效报价中筛选、去重和分页排名，默认按涨跌幅降序',
    params: [
      market,
      snapshotId,
      ...projection,
      { flag: 'minPrice', type: 'number', decimal: true, desc: '最低价，含边界' },
      { flag: 'maxPrice', type: 'number', decimal: true, desc: '最高价，含边界' },
      { flag: 'minChange', type: 'number', decimal: true, desc: '最低涨跌幅，单位 %' },
      { flag: 'maxChange', type: 'number', decimal: true, desc: '最高涨跌幅，单位 %' },
    ],
  },
];

methods.push({
  ...methods.find((m) => m.toolName === 'screen_stocks')!,
  path: ['screener', 'query'],
  toolName: 'query_screener',
  summary: '在同一快照内筛选和分页，使用 snapshotId 可复现排名',
});

export const AGENT_METHODS = methods.map((spec) => ({
  ...spec,
  runtime: 'node' as const,
  tier: 'full' as const,
}));
