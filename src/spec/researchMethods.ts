import type { MethodSpec, ParamSpec } from './methods';
function param(
  flag: string,
  desc: string,
  type: ParamSpec['type'] = 'string',
  required = false
): ParamSpec {
  return { flag, type, desc, required };
}
function one(flag: string, desc: string, ...values: string[]): ParamSpec {
  return { ...param(flag, desc, 'enum'), enum: values };
}
const start = param('startDate', '当地起始日期 YYYY-MM-DD，含当天'),
  end = param('endDate', '当地结束日期 YYYY-MM-DD，含当天');
const range = [
  { ...start, required: true },
  { ...end, required: true },
];
const asOf = param('asOf', '仅使用截至当地该日已公开的版本');
const cursor = param('pageToken', '同一查询的下一页令牌'),
  page = [param('pageSize', '每页 1–200 条，默认 50', 'number'), cursor];
const language = param('language', '语言代码，如 zh、en');
const valuation = [
  param('fields', 'peTTM、pb、psTTM、marketCap', 'string[]'),
  one('basis', '直接序列或未复权收盘价重算', 'auto', 'provider', 'derived'),
  one('frequency', '交易日或月末', 'daily', 'monthly'),
  asOf,
];
function method(
  path: string,
  toolName: string,
  summary: string,
  params: ParamSpec[],
  name?: string
): MethodSpec {
  return {
    path: path.split('.'),
    toolName,
    summary,
    runtime: 'node',
    tier: 'full',
    argShape: name ? 'symbol+options' : 'options',
    ...(name
      ? {
          positional: [
            {
              name,
              required: true,
              desc: (
                {
                  symbol: '含市场前缀，如 HK:00700、US:AAPL、CN:600519',
                  indexId: '编制方限定的指数 ID，如 CN:CSI:000300',
                  holderId: '基金或管理人，如 CN:FUND:000001、US:CIK:0001067983',
                  filingId: '由 holdings.filings 返回的完整文件 ID',
                } as Record<string, string>
              )[name],
            },
          ],
        }
      : {}),
    params,
  };
}
export const RESEARCH_METHODS: MethodSpec[] = [
  method(
    'company.profile',
    'get_company_profile',
    '中美港股当前发行人资料、上市身份、主营业务、行业及可选管理层。按分组返回来源和缺失原因。',
    [
      param('sections', 'identity、business、industry、management', 'string[]'),
      language,
      param('managementLimit', '管理层人数上限 50', 'number'),
    ],
    'symbol'
  ),
  method(
    'financial.metrics',
    'get_financial_metrics',
    '财务指标与版本依据，金额为报表原币，Pct 为百分数。缺项返回 null。',
    [
      one('period', '独立期间或滚动十二月', 'annual', 'half', 'quarter', 'ttm'),
      param(
        'fields',
        'revenue、netIncome、netIncomeToParent、operatingCashFlow、fcf、roicPct、debtToAssetsPct、cashConversion',
        'string[]'
      ),
      param('limit', '默认 8 期，最多 40 期', 'number'),
      asOf,
    ],
    'symbol'
  ),
  method(
    'valuation.history',
    'get_valuation_history',
    '历史估值，单一口径，交易币种市值、滚动 PE、滚动 PS 与 PB。',
    [...range, ...valuation, ...page],
    'symbol'
  ),
  method(
    'valuation.percentiles',
    'get_valuation_percentiles',
    '估值历史分位，返回可比样本、覆盖率及拒算原因。',
    [
      start,
      end,
      param('years', '1、3、5、10 年，与 startDate 互斥', 'number'),
      param('minSamples', '日频默认 252，月频默认 12', 'number'),
      param('allowPartialWindow', '允许不足完整区间的样本分位', 'boolean'),
      ...valuation,
    ],
    'symbol'
  ),
  method(
    'calendar.events',
    'get_calendar_events',
    '多证券业绩、分红、解禁及停复牌日历。日期为当地日期，现金按每股原币。',
    [
      param('symbols', '1–20 个带市场前缀的证券代码', 'string[]', true),
      ...range,
      asOf,
      param('kinds', 'earnings、dividend、unlock、suspension、resumption', 'string[]'),
      one('dateRole', '按业务日期筛选', 'occurrence', 'announcement', 'record', 'payment'),
      param('includeEstimated', '包含预计事件', 'boolean'),
      param('includeCancelled', '包含取消事件', 'boolean'),
      ...page,
    ]
  ),
  method('indices.list', 'list_indices', '列出市场已登记的指数、编制方和别名。目录不保证权重可用。', [
    param('market', 'CN、HK 或 US', 'string', true),
    param('family', '编制方代码'),
    param('query', '名称或别名'),
    ...page,
  ]),
  method(
    'indices.constituents',
    'get_index_constituents',
    '指数成员快照及百分数权重。标普 500 指定 on 按生效日回溯至 1996-01-02，不提供历史权重或公告时点 asOf。',
    [
      param('on', '成员有效日 YYYY-MM-DD'),
      asOf,
      one('match', '匹配方式', 'exact', 'previous'),
      param('maxLagDays', 'previous 需要指定 1–31 天', 'number'),
      one('weights', '权重要求', 'optional', 'omit', 'required'),
      ...page,
    ],
    'indexId'
  ),
  method(
    'indices.changes',
    'get_index_changes',
    '公告调仓与相邻完整快照间的增删。观察区间不代表确定的生效日。',
    [...range, asOf, one('mode', '默认按公布的调整记录', 'announced', 'observed'), ...page],
    'indexId'
  ),
  method(
    'holdings.filings',
    'list_holding_filings',
    '按披露日查询基金或 13F 管理人文件。报告期和提交日期独立。',
    [...range, asOf, param('form', '申报类型'), ...page],
    'holderId'
  ),
  method(
    'holdings.positions',
    'get_holding_positions',
    '单份文件原始持仓、股数或本金、市场价值和币种。未知单位留空。',
    [param('securityClass', '证券类别'), ...page],
    'filingId'
  ),
  method(
    'holdings.bySecurity',
    'get_holdings_by_security',
    '在指定机构样本内按期末和可见版本查找持仓，无法确认不等于清仓。',
    [
      param('holderIds', '1–20 个同市场持有人 ID', 'string[]', true),
      param('periodEnd', '报告期末 YYYY-MM-DD', 'string', true),
      asOf,
      ...page,
    ],
    'symbol'
  ),
  method(
    'news.stock',
    'get_stock_news',
    '按证券检索去重报道，保留媒体、原文、关联证券和更正。',
    [
      start,
      end,
      language,
      param(
        'kinds',
        'earnings、dividend、merger、regulatory、repurchase、suspension、resumption、other',
        'string[]'
      ),
      one('mode', '单源容错或并查', 'fallback', 'merge'),
      param('includeAnnouncements', '包含独立标记的公告', 'boolean'),
      param('limit', '每页 1–100 条，默认 20', 'number'),
      cursor,
    ],
    'symbol'
  ),
];
