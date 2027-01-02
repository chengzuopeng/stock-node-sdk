import { $, attr, button, copy, el, icon, t, title } from './ui.js';
import { defaults, historyTool } from './samples.js';

const labels = {
  get_kline_history: ['历史 K 线', 'Price history', 'candles'],
  get_quotes: ['实时行情', 'Market quotes', 'pulse'],
  get_kline_intraday: ['分时走势', 'Intraday', 'line'],
  compare_stocks: ['股票对比', 'Compare stocks', 'compare'],
  screen_stocks: ['条件选股', 'Stock screener', 'filter'],
  get_financial_metrics: ['财务指标', 'Financial metrics', 'bar'],
  get_valuation_history: ['历史估值', 'Valuation history', 'plot'],
  get_stock_boards: ['个股所属板块', 'Stock sectors'],
  get_stock_concepts: ['个股概念与理由', 'Stock concepts'],
  get_listing_dates: ['上市日期', 'Listing dates'],
  get_share_capital: ['股本变动', 'Share capital history'],
  get_stock_popularity: ['股票人气榜', 'Stock popularity'],
  get_hot_stocks: ['小时热股', 'Trending stocks'],
  get_hot_boards: ['热门板块', 'Trending sectors'],
  get_stock_news: ['个股新闻', 'Stock news', 'news'],
  get_market_overview: ['市场概览', 'Market breadth'],
  create_market_snapshot: ['创建市场快照', 'Market snapshot'],
  get_stock_overview: ['个股概览', 'Stock overview'],
  get_financial_summary: ['财报摘要', 'Financial summary'],
  get_company_profile: ['公司资料', 'Company profile'],
  get_valuation_percentiles: ['估值分位', 'Valuation percentiles'],
  get_index_constituents: ['指数成分与权重', 'Index members'],
  get_index_changes: ['指数调整', 'Index changes'],
  list_indices: ['指数列表', 'Index directory'],
  list_holding_filings: ['持仓披露文件', 'Holding filings'],
  get_holdings_by_security: ['个股机构持仓', 'Holders by security'],
  get_holding_positions: ['持仓明细', 'Holding positions'],
  get_trading_sessions: ['交易时段', 'Trading sessions'],
  get_calendar_events: ['公司事件日历', 'Company events'],
  get_fx_reference_rates: ['参考汇率', 'FX rates'],
  get_kline_minute: ['分钟 K 线', 'Minute bars'],
  get_kline_batch: ['批量 K 线', 'Batch bars'],
  search: ['搜索证券', 'Security search'],
  is_trading_day: ['是否交易日', 'Trading day check'],
  next_trading_day: ['下一交易日', 'Next trading day'],
  prev_trading_day: ['上一交易日', 'Previous trading day'],
  get_history_kline: ['A 股历史 K 线', 'A-share price history'],
  get_minute_kline: ['A 股分钟 K 线', 'A-share minute bars'],
  get_hk_minute_kline: ['港股分钟 K 线', 'HK minute bars'],
  get_us_minute_kline: ['美股分钟 K 线', 'US minute bars'],
  get_index_option_spot: ['股指期权报价', 'Index options chain'],
  get_index_option_kline: ['股指期权日线', 'Index option bars'],
  get_etf_option_expire_day: ['ETF 期权到期日', 'ETF option expiry'],
  get_etf_option_minute: ['ETF 期权分时', 'ETF option intraday'],
  get_etf_option_daily_kline: ['ETF 期权日线', 'ETF option bars'],
  get_etf_option_five_day_minute: ['ETF 期权五日分时', 'ETF option five-day trend'],
  get_comex_inventory: ['COMEX 金银库存', 'COMEX inventory'],
  get_northbound_holding_rank: ['北向持股排行', 'Northbound holdings'],
  get_individual_stock_changes: ['个股盘口异动', 'Stock activity'],
  get_individual_stock_changes_history: ['历史盘口异动', 'Historical activity'],
  get_unusual_fluctuation: ['异常波动预警', 'Volatility alerts'],
  get_sector_performance: ['板块涨跌排行', 'Sector performance'],
  list_capabilities: ['能力列表', 'List capabilities'],
  describe_capability: ['能力详情', 'Capability details'],
  check_capability: ['能力可用性', 'Check capability'],
  get_financial_indicators: ['财报核心指标', 'Financial indicators'],
  get_income_statement: ['利润表', 'Income statement'],
  get_balance_sheet: ['资产负债表', 'Balance sheet'],
  get_cashflow_statement: ['现金流量表', 'Cash flow statement'],
  get_market_news_flash: ['财经快讯', 'Market news'],
  get_stock_announcements: ['公司公告', 'Announcements'],
  get_top_shareholders: ['十大流通股东', 'Top shareholders'],
  get_shareholder_count: ['股东户数', 'Shareholder count'],
  get_us_option_chain: ['美股期权链', 'US option chain'],
  get_ccass_holdings: ['港股 CCASS 持股', 'HK CCASS holdings'],
  get_company_disclosures: ['公司披露文件', 'Company disclosures'],
  get_cn_history_batch: ['A 股批量历史日线', 'A-share historical batch'],
  get_cn_daily_snapshot: ['A 股最近收盘快照', 'Latest A-share close'],
  get_security_master: ['A 股证券档案', 'Security directory'],
  get_index_constituent_weights: ['A 股指数权重', 'Index weights'],
  get_corporate_actions: ['公司行动', 'Corporate actions'],
  get_macro_series: ['美国宏观指标', 'US macro series'],
  get_annual_indicators: ['世界银行年度指标', 'World Bank annual indicators'],
};
export const toolName = (tool) => {
  const [zh, en] = labels[tool.name] ?? [];
  const text = tool.name.replace(/^get_/, '').replaceAll('_', ' ');
  return t(
    zh ||
      tool.description
        .replace(/^(获取|查询|指定)/, '')
        .split(/[。：（，(,]/)[0]
        .trim(),
    en || text[0].toUpperCase() + text.slice(1)
  );
};
const groups = [
  ['行情与报价', 'Market data', 'pulse', 'quotes codes batch market search'],
  ['K 线与技术指标', 'Bars & indicators', 'candles', 'kline chips'],
  ['公司与财务', 'Fundamentals', 'building', 'company financial valuation corporate'],
  ['指数与持仓', 'Indices & holdings', 'pie', 'indices holdings'],
  ['资讯与日历', 'News & calendar', 'calendar', 'news calendar reference'],
  ['智能分析与选股', 'Research & screening', 'layers', 'agent screener'],
  ['板块与资金', 'Sectors & flows', 'coins', 'board fundFlow northbound'],
  ['市场异动', 'Market activity', 'bar', 'marketEvent dragonTiger blockTrade margin'],
  ['基金与债券', 'Funds & bonds', 'book', 'fund bond'],
  ['期货与期权', 'Derivatives', 'compass', 'options futures'],
  ['宏观与外汇', 'Macro & FX', 'globe', 'macro'],
  ['数据源能力', 'Capabilities', 'network', 'capabilities'],
];
const expanded = new Set(['popular']);
export function list(tools, profiles, selected, favs, saved, select) {
  const needle = $('search').value.toLowerCase().trim(),
    profile = $('profile').value;
  const eligible = tools.filter(
    (tool) =>
      profiles[profile].includes(tool.name) &&
      (!saved || favs.has(tool.name)) &&
      [toolName(tool), tool.name, tool.description, 'sdk.' + tool.path.join('.')]
        .join(' ')
        .toLowerCase()
        .includes(needle)
  );
  const nav = $('tools');
  const previous = nav.scrollTop;
  nav.replaceChildren();
  const popular = Object.keys(labels)
    .filter((k) => labels[k][2])
    .map((k) => eligible.find((tool) => tool.name === k))
    .filter(Boolean);
  const remaining = eligible.filter((tool) => !popular.includes(tool));
  const addGroup = ([zh, en, glyph, id], items) => {
    if (!items.length) return;
    const block = el('details', id === 'popular' ? 'popular' : 'category'),
      summary = el('summary');
    if (id !== 'popular') summary.append(icon(glyph, 17));
    summary.append(el('span', '', t(zh, en)), el('small', '', items.length), icon('chevron', 14));
    block.append(summary);
    block.open = !!needle || saved || expanded.has(id) || items.includes(selected);
    summary.onclick = () => (block.open ? expanded.delete(id) : expanded.add(id));
    for (const tool of items) {
      const b = button(toolName(tool), 'tool', () => select(tool), labels[tool.name]?.[2]);
      title(b, toolName(tool) + ' · ' + tool.name);
      attr(b, { 'aria-current': tool === selected, 'data-tool': tool.name });
      if (favs.has(tool.name)) b.append(icon('star', 13));
      block.append(b);
    }
    nav.append(block);
  };
  addGroup(['常用工具', 'Popular', 'star', 'popular'], popular);
  for (const group of groups)
    addGroup(
      group,
      remaining.filter((tool) => group[3].split(' ').includes(tool.path[0]))
    );
  addGroup(
    ['其他', 'Other', 'grid', 'others'],
    remaining.filter((tool) => !groups.some((g) => g[3].split(' ').includes(tool.path[0])))
  );
  if (!eligible.length)
    nav.append(
      el(
        'p',
        'empty',
        saved
          ? t(
              '暂无匹配的收藏，请点击工具标题旁的星标收藏。',
              'No saved matches. Star a tool to save it.'
            )
          : t('没有匹配的工具', 'No matching tools')
      )
    );
  nav.scrollTop = previous;
  $('tool-count').textContent = eligible.length + t(' 个工具', ' tools');
}
export const recipes = [
  [
    'candles',
    '跨市场行情对比',
    'Compare markets',
    '对比三地报价，查看缺失标的、日线与分时走势。',
    'Check coverage across three markets, then inspect daily and intraday prices.',
    ['get_quotes', 'compare_stocks', historyTool, 'get_kline_intraday'],
  ],
  [
    'building',
    '公司基本面研究',
    'Company research',
    '了解公司业务，对照披露日期、收入与现金流。',
    'Start with the business, then compare filing dates, revenue and cash flow.',
    ['get_company_profile', 'get_financial_summary', 'get_financial_metrics'],
  ],
  [
    'plot',
    '估值区间分析',
    'Valuation analysis',
    '对照价格与估值走势，查看当前估值的历史分位。',
    'Compare price and valuation trends with historical percentiles.',
    [historyTool, 'get_valuation_history', 'get_valuation_percentiles'],
  ],
  [
    'pie',
    '指数成分追踪',
    'Index tracking',
    '查看指数成分股、权重与公开调样记录。',
    'Look up an index, its weights and changes.',
    ['list_indices', 'get_index_constituents', 'get_index_changes'],
  ],
  [
    'layers',
    '机构持仓研究',
    'Institutional holdings',
    '从披露文件查持仓明细，再按证券查持有机构。',
    'Inspect a filing, its positions and a security across a holder sample.',
    ['list_holding_filings', 'get_holding_positions', 'get_holdings_by_security'],
  ],
  [
    'calendar',
    '事件与交易日历',
    'Events & sessions',
    '核对交易时段、公司事件与相关新闻的发布时间。',
    'Review trading hours, company events and publication dates.',
    ['get_trading_sessions', 'get_calendar_events', 'get_stock_news'],
  ],
];
// Miniatures are decorative and never encode a quote or a live result.
const illustrations = {
  candles: [
    'M2 43 14 35 24 38 38 22 49 27 63 14 75 18 86 12 99 17 116 4',
    'M2 34 16 26 29 32 41 29 55 36 68 24 78 29 98 20 109 24 116 21',
  ],
  building: [
    'M5 49V38h8v11zm17 0V28h8v21zm17 0V32h8v17zm17 0V19h8v30zm17 0V26h8v23zm17 0V12h8v37zm17 0V4h8v45z',
    'M9 29 26 19 43 23 60 9 77 17 94 4',
  ],
  plot: [
    'M1 48C25 47 31 35 45 15Q60 -6 75 15C89 35 95 47 119 48',
    'M1 48C25 47 31 35 45 15Q60 -6 75 15V48Z',
  ],
  pie: [
    'M95 4a22 22 0 1 1-22 22h22Z M89 0a22 22 0 0 0-22 22h22Z',
    'M3 12H57V18H3ZM3 24H40V30H3ZM3 36H49V42H3Z',
  ],
  layers: [
    'M9 23v24h30V23zm36-9v33h30V14zm36-9v42h30V5z',
    'M9 23v13h30V23zm36-9v14h30V14zm36-9v14h30V5z',
  ],
  calendar: [
    'M5 11h11v11H5ZM25 11h11v11H25ZM45 11h11v11H45ZM65 11h11v11H65ZM85 11h11v11H85ZM105 11h11v11H105ZM5 30h11v11H5ZM25 30h11v11H25ZM45 30h11v11H45ZM65 30h11v11H65ZM85 30h11v11H85ZM105 30h11v11H105Z',
    'M25 11h11v11H25ZM65 30h11v11H65ZM105 11h11v11H105Z',
  ],
};
function art(glyph) {
  const svg = attr(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), {
    viewBox: '0 0 120 52',
    class: 'illustration',
    'aria-hidden': true,
  });
  for (const d of illustrations[glyph])
    svg.append(attr(document.createElementNS(svg.namespaceURI, 'path'), { d }));
  return svg;
}
export function gallery(lookup, open) {
  const root = $('gallery');
  root.replaceChildren(
    el('h1', '', t('场景示例', 'Workflows')),
    el(
      'p',
      '',
      t(
        '按研究步骤试用 SDK、CLI 与 MCP。每一步使用独立的示例参数，本机请求需手动执行。',
        'Explore the SDK, CLI and MCP step by step. Each step has independent inputs. Local requests run manually.'
      )
    )
  );
  const grid = el('div', 'recipe-grid');
  for (const [i, [glyph, zh, en, desc, description, tools]] of recipes.entries()) {
    const card = button('', 'panel recipe recipe-' + glyph, () => open(i, 0));
    const top = el('div', 'recipe-art');
    top.append(icon(glyph, 26), art(glyph));
    const name = el('strong', '', t(zh, en));
    name.append(icon('arrow', 18));
    const info = el('div', 'recipe-label', tools.length + t(' 个步骤', ' steps'));
    card.append(top, info, name, el('p', '', t(desc, description)));
    const steps = el('div', 'recipe-list');
    for (const name of tools) {
      if (steps.childElementCount) steps.append(icon('right', 12));
      steps.append(el('span', '', toolName(lookup(name))));
    }
    card.append(steps);
    grid.append(card);
  }
  root.append(grid);
}
export function stepper(active, selected, lookup, open, close) {
  const root = $('steps');
  root.replaceChildren();
  root.hidden = active == null;
  if (root.hidden) return;
  const [, zh, en, , , steps] = recipes[active];
  root.append(el('b', '', t(zh, en)));
  steps.forEach((name, i) =>
    root.append(
      attr(
        button(toolName(lookup(name)), 'step', () => open(active, i)),
        { 'data-step': i + 1, 'aria-pressed': name === selected.name }
      )
    )
  );
  const copySteps = button(
    t('复制整组 MCP 示例', 'Copy sample MCP calls'),
    'copy-steps',
    () => {
      const calls = steps.map((name, index) =>
        JSON.stringify({
          jsonrpc: '2.0',
          id: index + 1,
          method: 'tools/call',
          params: { name, arguments: defaults(lookup(name)) },
        })
      );
      copy(calls.join('\n'));
    },
    'copy'
  );
  root.append(
    title(
      copySteps,
      t(
        '复制每一步的默认参数，每行一条 JSON-RPC 请求',
        'One JSON-RPC request per line using default inputs'
      )
    ),
    title(button('', 'icon-btn', close, 'x'), t('退出场景', 'Exit workflow'))
  );
}
