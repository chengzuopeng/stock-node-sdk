/**
 * Node.js 专属方法 Spec（供 stock-node-sdk CLI / MCP / 文档统一派生）。
 *
 * 与 `methods.ts` 中的 `METHOD_SPECS`（基础 方法）严格分离：
 * - `stock-node-sdk` CLI / MCP / 文档同时消费 `METHOD_SPECS` + `NODE_METHOD_SPECS`。
 */
import { RESEARCH_METHODS } from './researchMethods';
import { AGENT_METHODS } from './agentMethods';
import { ADJUST, PERIOD_MIN, PERIOD_DWM, METHOD_SPECS, SUPPORTED_MARKETS, type MethodSpec, type ParamSpec } from './methods';

const NODE_PAGE: ParamSpec = {
  flag: 'page',
  type: 'number',
  default: 1,
  desc: '页码（默认 1）',
};

const NODE_PAGE_SIZE: ParamSpec = {
  flag: 'pageSize',
  type: 'number',
  default: 20,
  desc: '每页条数（默认 20）',
};

const START_DATE: ParamSpec = { flag: 'startDate', type: 'string', desc: '开始日期 YYYY-MM-DD（含）' };
const END_DATE: ParamSpec = { flag: 'endDate', type: 'string', desc: '结束日期 YYYY-MM-DD（含）' };
const REQUIRED_RANGE = [{ ...START_DATE, required: true }, { ...END_DATE, required: true }];
const AS_OF: ParamSpec = { flag: 'asOf', type: 'string', desc: '截至该日的已公开版本，格式 YYYY-MM-DD' };
const STATEMENT_PERIOD: ParamSpec = {
  flag: 'period', type: 'enum', enum: ['annual', 'quarterly', 'ytd'], desc: 'SEC 年度、单季或跨季度累计口径（美股）',
};
const CN_EXCHANGE: ParamSpec = { flag: 'exchange', type: 'enum', enum: ['SSE', 'SZSE', 'BSE'], upper: true, desc: 'A 股交易所' };

export const NODE_METHOD_SPECS: MethodSpec[] = [
  ...AGENT_METHODS,
  ...RESEARCH_METHODS,
  {
    path: ['capabilities', 'list'],
    toolName: 'list_capabilities',
    tier: 'full',
    runtime: 'node',
    argShape: 'none',
    summary: '离线列出已注册能力、启用的来源和缺少凭据的可选来源',
  },
  ...(['describe', 'check'] as const).map(
    (method): MethodSpec => ({
      path: ['capabilities', method],
      toolName: method + '_capability',
      tier: 'full',
      runtime: 'node',
      argShape: 'symbol+options',
      positional: [
        {
          name: 'capability',
          required: true,
          desc: '能力名，如 kline.history、quotes.get 或 reference.indexWeights',
        },
      ],
      summary:
        method === 'describe'
          ? '查询能力的源、字段、复权和周期组合、凭据状态与本地健康度'
          : '按市场、周期、复权等条件判断本地能否路由，不请求上游',
      params: [
        { flag: 'market', type: 'string', desc: '市场，如 CN / HK / US' },
        { flag: 'period', type: 'string', desc: '周期，如 daily 或 5' },
        { ...ADJUST, default: undefined, desc: '查询指定复权口径', mcpDesc: '查询指定复权口径' },
        START_DATE,
        END_DATE,
        { flag: 'extended', type: 'boolean', desc: '需要美股盘前盘后时段' },
        { flag: 'indexId', type: 'string', desc: '限定指数，如 CN:CSI:000300' },
        { flag: 'weights', type: 'enum', enum: ['required', 'optional', 'omit'], desc: '指数权重要求' },
        { flag: 'on', type: 'string', desc: '指数快照日期' },
        { flag: 'mode', type: 'string', desc: '变更查询方式 announced 或 observed' },
        { flag: 'kind', type: 'string', desc: '事件类别' },
        { flag: 'section', type: 'string', desc: '公司资料分组' },
        { flag: 'holderId', type: 'string', desc: '持有人 ID' },
        { flag: 'filingId', type: 'string', desc: '文件 ID' },
        { flag: 'fields', type: 'string[]', desc: '研究查询字段' },
        AS_OF,
      ],
    })
  ),
  {
    path: ['quotes', 'get'],
    toolName: 'get_quotes',
    tier: 'full',
    runtime: 'node',
    summary: '跨市场批量行情，按请求顺序返回报价和缺失标的',
    argShape: 'codes+options',
    codesDesc: '代码数组，建议指定市场，如 CN:600519、HK:00700、US:AAPL',
    params: [
      {
        flag: 'fields',
        type: 'string',
        desc: '附加字段，逗号分隔，如 volume,amount,marketCap,peTTM,pb。量为股，金额和市值为原币，缺失为 null',
      },
      {
        flag: 'freshness',
        type: 'enum',
        enum: ['any', 'latest'],
        desc: 'any 采用首个有效报价，latest 按交易时段补查过期或未知时间的报价',
      },
      { flag: 'maxAge', type: 'number', desc: '比最近应有行情时刻最多落后多少毫秒，默认 60000' },
      { flag: 'allowStale', type: 'boolean', desc: '用尽来源后允许返回旧报价并标明原因' },
    ],
  },
  {
    path: ['kline', 'history'],
    toolName: 'get_kline_history',
    tier: 'full',
    runtime: 'node',
    summary: '按市场查询历史 K 线，默认严格前复权',
    argShape: 'options',
    mcpOutput: 'recentSeries',
    params: [
      { flag: 'symbol', type: 'string', required: true, desc: '证券代码，如 AAPL' },
      { flag: 'market', type: 'string', desc: '市场标识 CN / HK / US，A 等价于 CN' },
      { flag: 'exchange', type: 'string', desc: '交易所，如 NASDAQ' },
      PERIOD_DWM,
      ADJUST,
      START_DATE,
      END_DATE,
    ],
  },
  ...(['minute', 'intraday'] as const).map(
    (method): MethodSpec => ({
      path: ['kline', method],
      toolName: 'get_kline_' + method,
      tier: 'full',
      runtime: 'node',
      summary:
        method === 'minute'
          ? '三地 1/5/15/30/60 分钟线，默认不复权，量为股，金额为交易币种'
          : '按交易所当地时间查询最近交易日的一分钟分时，量为股，金额为交易币种',
      argShape: 'options',
      mcpOutput: 'recentSeries',
      params: [
        { flag: 'symbol', type: 'string', required: true, desc: '证券代码，如 US:AAPL' },
        { flag: 'market', type: 'string', desc: '市场 CN / HK / US' },
        ...(method === 'minute'
          ? [
              PERIOD_MIN,
              {
                ...ADJUST,
                default: '',
                desc: '默认不复权，1 分钟仅支持不复权',
                mcpDesc: '空字符串为不复权，1 分钟只支持空字符串',
              },
            ]
          : []),
        { flag: 'startDate', type: 'string', desc: '当地开始时间 YYYY-MM-DD HH:mm 或日期' },
        { flag: 'endDate', type: 'string', desc: '当地结束时间 YYYY-MM-DD HH:mm 或日期' },
        { flag: 'ndays', type: 'number', desc: '最近 1–5 个交易日，仅 1 分钟分时' },
        { flag: 'extended', type: 'boolean', desc: '包含美股盘前盘后，仅不复权' },
      ],
    })
  ),
  {
    path: ['kline', 'batch'],
    toolName: 'get_kline_batch',
    mcpOutput: 'batchSeries',
    tier: 'full',
    runtime: 'node',
    argShape: 'codes+options',
    summary: '按输入顺序获取多只股票的历史 K 线，逐个返回错误，最多 100 只。请限定日期以控制输出大小',
    codesDesc: '证券代码数组，如 CN:600519、HK:00700、US:AAPL',
    params: [
      PERIOD_DWM,
      ADJUST,
      START_DATE,
      END_DATE,
      { flag: 'concurrency', type: 'number', desc: '并发 1–8，默认 4' },
    ],
  },
  // ---------- financial（财务与基本面，自动识别 A/HK/US 三市场） ----------
  {
    path: ['financial', 'indicators'],
    toolName: 'get_financial_indicators',
    tier: 'core',
    runtime: 'node',
    summary: 'A/HK/US 个股核心财务指标（EPS/ROE/营收/净利/毛利率）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股多报告期核心财务指标（EPS、每股净资产、ROE、营收及归母净利同比、销售毛利率等）。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['financial', 'income'],
    toolName: 'get_income_statement',
    tier: 'full',
    runtime: 'node',
    summary: 'A/HK/US 个股利润表（多报告期）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股利润表（营收、营业成本、三费、营业利润、净利润；美股支持东财、Nasdaq 与 SEC 容错）。美股可传 asOf 获取指定申报日可见的 SEC 版本，或按 period 筛选年度、单季和累计口径。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE, AS_OF, STATEMENT_PERIOD],
  },
  {
    path: ['financial', 'balance'],
    toolName: 'get_balance_sheet',
    tier: 'full',
    runtime: 'node',
    summary: 'A/HK/US 个股资产负债表（多报告期）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股资产负债表（总资产、货币资金、应收账款、存货、总负债、股东权益、资产负债率等；美股支持东财、Nasdaq 与 SEC 容错）。美股可传 asOf 获取指定申报日可见的 SEC 版本。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE, AS_OF],
  },
  {
    path: ['financial', 'cashflow'],
    toolName: 'get_cashflow_statement',
    tier: 'full',
    runtime: 'node',
    summary: 'A/HK/US 个股现金流量表（多报告期）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股现金流量表（经营、投资、筹资现金流净额及现金净增加额；美股支持东财、Nasdaq 与 SEC 容错）。美股可传 asOf 获取指定申报日可见的 SEC 版本，或按 period 筛选年度、单季和累计口径。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE, AS_OF, STATEMENT_PERIOD],
  },
  {
    path: ['financial', 'forecast'],
    toolName: 'get_performance_forecast',
    tier: 'core',
    runtime: 'node',
    summary: '业绩预告列表（可按代码或报告期筛选）',
    mcpDesc: '获取 A 股业绩预告列表，支持按股票代码或报告期过滤。',
    argShape: 'options',
    params: [
      { flag: 'symbol', type: 'string', desc: '可选按股票代码过滤，如 600519' },
      { flag: 'reportDate', type: 'string', desc: '可选报告期 YYYY-MM-DD，如 2026-12-31' },
      NODE_PAGE,
      NODE_PAGE_SIZE,
    ],
  },
  {
    path: ['financial', 'express'],
    toolName: 'get_performance_express',
    tier: 'full',
    runtime: 'node',
    summary: '业绩快报列表（可按代码或报告期筛选）',
    mcpDesc: '获取 A 股业绩快报列表，支持按股票代码或报告期过滤。',
    argShape: 'options',
    params: [
      { flag: 'symbol', type: 'string', desc: '可选按股票代码过滤，如 688235' },
      { flag: 'reportDate', type: 'string', desc: '可选报告期 YYYY-MM-DD，如 2026-09-30' },
      NODE_PAGE,
      NODE_PAGE_SIZE,
    ],
  },

  // ---------- news（7×24 快讯与上市公司公告，双源容错） ----------
  {
    path: ['news', 'flash'],
    toolName: 'get_market_news_flash',
    tier: 'core',
    runtime: 'node',
    summary: '7×24 实时财经快讯（东财 + 新浪双源容错）',
    mcpDesc: '获取 7×24 小时实时财经快讯流，默认自动在东方财富与新浪财经快讯间容错切换。',
    argShape: 'options',
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['news', 'announcements'],
    toolName: 'get_stock_announcements',
    tier: 'core',
    runtime: 'node',
    summary: 'A/HK/US 上市公司公告（东财/巨潮 + 港交所披露易 + SEC EDGAR）',
    mcpDesc: '获取上市公司最新公告与官方原文链接，按代码市场自动路由：A 股东财/巨潮双源、港股港交所披露易（HKEXnews）、美股 SEC EDGAR。',
    argShape: 'options',
    params: [
      { flag: 'symbol', type: 'string', desc: '可选按股票代码筛选，如 600519 / 00700 / AAPL' },
      { flag: 'keyword', type: 'string', desc: '可选公告标题或表格类型关键词筛选（如 分红 / 10-K）' },
      NODE_PAGE,
      NODE_PAGE_SIZE,
    ],
  },

  // ---------- corporate（公司治理与股东数据） ----------
  {
    path: ['corporate', 'topHolders'],
    toolName: 'get_top_shareholders',
    tier: 'core',
    runtime: 'node',
    summary: '个股十大流通股东',
    mcpDesc: '获取 A 股个股各报告期十大流通股东持股与变动明细。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['corporate', 'holderCount'],
    toolName: 'get_shareholder_count',
    tier: 'full',
    runtime: 'node',
    summary: '个股股东户数与筹码集中度变化',
    mcpDesc: '获取 A 股个股历期股东户数、较上期变动比例及户均持股。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },

  // ---------- bond（可转债） ----------
  {
    path: ['bond', 'convertibleList'],
    toolName: 'get_convertible_bond_list',
    tier: 'full',
    runtime: 'node',
    summary: '可转债发行与条款列表',
    mcpDesc: '获取 A 股可转债列表，含正股代码、信用评级、发行规模、转股价与到期日等基础条款。',
    argShape: 'options',
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['calendar', 'sessions'], toolName: 'get_trading_sessions', tier: 'core', runtime: 'node',
    summary: 'A 股、港股和美股的交易所日历及半日市', argShape: 'options',
    params: [{ ...START_DATE, required: true }, END_DATE,
      { flag: 'market', type: 'enum', enum: SUPPORTED_MARKETS, upper: true, default: 'A', desc: '市场 A / HK / US' }],
  },
  {
    path: ['batch', 'cnDaily'], toolName: 'get_cn_daily_snapshot', runtime: 'node',
    summary: 'A 股历史日终快照与同日估值（Tushare Pro）', argShape: 'options',
    params: [{ flag: 'tradeDate', type: 'string', required: true, desc: '交易日 YYYY-MM-DD' }, CN_EXCHANGE,
      { flag: 'includeValuation', type: 'boolean', default: true, desc: '附带当日市值及估值字段' }],
  },
  {
    path: ['reference', 'securities'], toolName: 'get_security_master', runtime: 'node',
    summary: 'A 股证券档案、上市和退市日期（Tushare Pro）', argShape: 'options',
    params: [CN_EXCHANGE, { flag: 'activeOn', type: 'string', desc: '按该日的上市有效区间过滤' },
      { flag: 'status', type: 'enum', enum: ['listed', 'delisted', 'suspended'], desc: '当前上市状态' }],
  },
  {
    path: ['reference', 'indexWeights'], toolName: 'get_index_constituent_weights', runtime: 'node',
    summary: 'A 股指数成分与历史权重快照（Tushare Pro）', argShape: 'symbol+options',
    positional: [{ name: 'index', required: true, desc: '完整指数代码，如 000300.SH' }], params: REQUIRED_RANGE,
  },
  {
    path: ['corporate', 'actions'], toolName: 'get_corporate_actions', runtime: 'node',
    summary: '分红、回购、配股、股本变动或拆合股', argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 000001 或 AAPL' }],
    params: [{ flag: 'type', type: 'enum', enum: ['dividend', 'repurchase', 'rights', 'shareChange', 'split'], required: true, desc: '公司行动类型' },
      START_DATE, END_DATE],
  },
  {
    path: ['corporate', 'adjustmentFactors'], toolName: 'get_cn_adjustment_factors', runtime: 'node',
    summary: 'A 股日度累计复权因子（Tushare Pro）', argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: 'A 股股票代码，如 600519' }], params: [START_DATE, END_DATE],
  },
  {
    path: ['macro', 'fx'], toolName: 'get_fx_reference_rates', runtime: 'node',
    summary: 'ECB 日度参考汇率和欧元交叉汇率', argShape: 'options',
    params: [{ flag: 'base', type: 'string', required: true, desc: '基准货币代码，如 EUR' },
      { flag: 'quote', type: 'string', required: true, desc: '报价货币代码，如 USD' }, ...REQUIRED_RANGE],
  },
  {
    path: ['macro', 'series'], toolName: 'get_macro_series', runtime: 'node',
    summary: 'FRED 宏观时间序列及历史版本', argShape: 'symbol+options',
    positional: [{ name: 'series', required: true, desc: 'FRED 序列标识，如 GDP 或 DGS10' }], params: [START_DATE, END_DATE, AS_OF],
  },
  {
    path: ['kline', 'usBars'], toolName: 'get_us_feed_daily_bars', runtime: 'node',
    summary: '美股日线，支持 SIP / IEX 与显式复权口径（Alpaca）', argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '美股股票代码，如 AAPL' }],
    params: [...REQUIRED_RANGE,
      { flag: 'feed', type: 'enum', enum: ['sip', 'iex'], default: 'sip', desc: '成交数据覆盖范围' },
      { flag: 'adjustment', type: 'enum', enum: ['raw', 'split', 'dividend', 'all'], default: 'raw', desc: '复权方式' }],
  },
];

/** `stock-node-sdk` 的全量方法 Spec（universal + node）。 */
export const ALL_NODE_METHOD_SPECS: MethodSpec[] = [
  ...METHOD_SPECS,
  ...NODE_METHOD_SPECS,
];
