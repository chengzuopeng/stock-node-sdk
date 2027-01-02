import { $, attr, button, el, icon, pretty, t } from './ui.js';
import { alias, historyTool, matchSymbol, symbols } from './samples.js';

const names = {
  market: '市场',
  symbol: '证券代码',
  symbols: '证券代码列表',
  codes: '证券代码列表',
  code: '代码',
  exchange: '交易所',
  period: '周期',
  adjust: '复权方式',
  startDate: '开始日期',
  endDate: '结束日期',
  date: '日期',
  tradeDate: '最近收盘交易日',
  indicators: '指标配置',
  keyword: '关键词',
  type: '类型',
  conceptSource: '概念来源',
  includeQuotes: '补充报价',
  includeAnalysis: '包含分析原文',
  fields: '字段',
  limit: '返回条数',
  pageSize: '每页条数',
  page: '页码',
  pageToken: '下一页令牌',
  asOf: '截至日期',
  sortBy: '排序字段',
  order: '排序方式',
  basis: '估值口径',
  frequency: '频率',
  on: '快照日期',
  indexId: '指数 ID',
  holderId: '机构 ID',
  holderIds: '机构 ID 列表',
  periodEnd: '报告期末',
  filingId: '披露文件 ID',
  form: '表单类型',
  weights: '权重',
  sections: '信息范围',
  language: '语言',
  minChange: '最低涨幅 (%)',
  maxChange: '最高涨幅 (%)',
  minPrice: '最低价格',
  maxPrice: '最高价格',
  kinds: '类型列表',
  years: '年数',
  kind: '类型',
  query: '查询词',
  freshness: '时效要求',
  snapshotId: '快照 ID',
  maxAge: '最长缓存',
  allowStale: '允许过期数据',
  capability: '能力名称',
  base: '基准货币',
  quote: '报价货币',
};
const options = {
  daily: '日线',
  weekly: '周线',
  monthly: '月线',
  qfq: '前复权',
  hfq: '后复权',
  true: '是',
  false: '否',
  eastmoney: '东方财富',
  ths: '同花顺',
  concept: '概念',
  industry: '行业',
  region: '地域',
  all: '全部',
  other: '其他',
  asc: '升序',
  desc: '降序',
  annual: '年度',
  quarter: '季度',
  ttm: '滚动十二个月',
  half: '半年',
  optional: '可选',
  required: '必需',
  omit: '忽略',
};
const dates = [
  'startDate',
  'endDate',
  'date',
  'asOf',
  'on',
  'periodEnd',
  'activeOn',
  'tradeDate',
  'reportDate',
];
const labelFor = (key) =>
  t(
    names[key] || key,
    key.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase()).replace(/^./, (c) => c.toUpperCase())
  );
const group = (...nodes) => {
  const row = el('div', 'field-row');
  row.append(...nodes);
  return row;
};

export function buildForm(tool, values, onPreset) {
  const root = $('fields'),
    { properties, required = [] } = tool.inputSchema;
  const history = tool.name === historyTool;
  root.replaceChildren();
  root.scrollTop = 0;
  const field = (key) => {
    const schema = properties[key],
      value = values[key];
    const label = el('label', 'field'),
      caption = el('span', 'field-name', labelFor(key));
    if (required.includes(key)) caption.append(el('span', 'required', '*'));
    if (!history && labelFor(key) !== key) caption.append(el('small', 'param-key', key));
    label.append(caption);
    const choices = schema.enum ?? (schema.type === 'boolean' ? [true, false] : null);
    const input = el(choices ? 'select' : schema.type === 'object' ? 'textarea' : 'input');
    input.name = key;
    input.required = required.includes(key);
    input.setAttribute('aria-label', labelFor(key));
    if (schema.description) input.title = schema.description;
    const wrap = el('div', 'input-wrap');
    wrap.append(input);
    if (choices) {
      if (!required.includes(key) && !history)
        input.add(
          new Option(t('默认', 'Default') + (schema.default != null ? ' · ' + schema.default : ''), '')
        );
      for (const c of choices) {
        input.add(
          new Option(
            c === ''
              ? t('不复权', 'Unadjusted')
              : t(
                  options[c] ?? String(c),
                  {
                    daily: 'Daily',
                    monthly: 'Monthly',
                    weekly: 'Weekly',
                    qfq: 'Forward',
                    hfq: 'Backward',
                  }[c] ?? String(c)
                ),
            JSON.stringify(c)
          )
        );
      }
      if (value != null) input.value = JSON.stringify(value);
      input.dataset.json = '1';
      wrap.append(icon('chevron', 15));
    } else {
      if (['number', 'integer'].includes(schema.type)) {
        input.type = 'number';
        input.step = schema.type === 'integer' ? '1' : 'any';
      } else if (
        dates.includes(key) &&
        !/时间|HH:mm|YYYYMMDD$/.test(schema.description) &&
        (!value || /^\d{4}-\d\d-\d\d$/.test(value))
      )
        input.type = 'date';
      input.value =
        value === undefined
          ? ''
          : Array.isArray(value)
            ? value.join(', ')
            : typeof value === 'object'
              ? pretty(value)
              : String(value);
      input.placeholder =
        schema.default ?? (schema.type === 'array' ? t('用逗号分隔', 'Comma separated') : key);
    }
    if (history && key === 'symbol') {
      const tag = el('span', 'alias', alias(matchSymbol(values.market, value)));
      wrap.append(tag);
      input.addEventListener(
        'input',
        () =>
          (tag.textContent = alias(
            matchSymbol(root.querySelector('[name=market]').value.trim(), input.value.trim())
          ))
      );
    }
    label.append(wrap);
    if (!history && (schema.description || schema.type === 'object')) {
      const text = t(schema.description || '', schema.type === 'array' ? 'Comma separated' : '');
      if ((text && text !== labelFor(key)) || schema.type === 'object')
        label.append(el('small', 'hint', (schema.type === 'object' ? 'JSON · ' : '') + text));
    }
    return label;
  };
  const extra = (keys) => {
    if (!keys.length) return;
    const details = el('details', 'extra'),
      summary = el('summary', '', t('更多参数', 'More options'));
    summary.append(icon('chevron', 14));
    details.append(summary, ...keys.map(field));
    details.ontoggle = () => {
      if (details.open && root.scrollHeight > root.clientHeight)
        root.scrollTop += details.getBoundingClientRect().top - root.getBoundingClientRect().top - 12;
    };
    root.append(details);
  };
  if (history) {
    const market = el('div', 'field');
    const segment = el('div', 'segmented markets');
    for (const [i, s] of symbols.entries()) {
      segment.append(
        attr(
          button(t(['A 股', '港股', '美股'][i], s.market), '', () => onPreset(s)),
          { 'aria-pressed': s.market === values.market }
        )
      );
    }
    market.append(el('span', 'field-name', t('市场', 'Market')), segment);
    root.append(
      market,
      field('symbol'),
      group(field('period'), field('adjust')),
      group(field('startDate'), field('endDate'))
    );
    extra(['exchange', 'market']);
    // Keep custom registry codes available alongside the three built-in shortcuts.
    const marketCode = root.querySelector('[name=market]');
    marketCode.closest('label').querySelector('.field-name').textContent = t('市场代码', 'Market code');
    marketCode.oninput = () => {
      for (const [i, b] of [...segment.children].entries())
        b.setAttribute('aria-pressed', String(symbols[i].market === marketCode.value.trim()));
      root.querySelector('.alias').textContent = alias(
        matchSymbol(marketCode.value.trim(), root.querySelector('[name=symbol]').value.trim())
      );
    };
  } else {
    const keys = Object.keys(properties);
    const primary = keys.filter((key) => required.includes(key) || key in values);
    for (const key of keys)
      if (primary.length < 3 && !primary.includes(key) && !['pageToken', 'snapshotId'].includes(key))
        primary.push(key);
    root.append(...primary.map(field));
    extra(keys.filter((key) => !primary.includes(key)));
    if (!keys.length)
      root.append(el('p', 'hint', t('此工具无需参数，可直接运行。', 'No parameters required.')));
  }
}

export function getArgs(tool) {
  const result = {};
  for (const input of $('fields').querySelectorAll('[name]')) {
    const schema = tool.inputSchema.properties[input.name],
      text = input.value.trim();
    if (!text) {
      if (input.required || input.validity.badInput)
        throw Error(t('请填写有效的', 'Enter a valid ') + labelFor(input.name));
      continue;
    }
    let v = text;
    if (input.dataset.json || schema.type === 'object') {
      try {
        v = JSON.parse(text);
        if (schema.type === 'object' && (!v || typeof v !== 'object' || Array.isArray(v))) throw Error();
      } catch {
        throw Error(labelFor(input.name) + t(' 需要有效的 JSON 对象', ' requires a JSON object'));
      }
    } else if (schema.type === 'array') {
      v = text.split(/[,，\s]+/).filter(Boolean);
      if (!v.length) throw Error(labelFor(input.name) + t(' 不能为空', ' cannot be empty'));
    } else if (input.type === 'number') {
      v = Number(text);
      if (!input.validity.valid) throw Error(labelFor(input.name) + t(' 数值无效', ' is invalid'));
    }
    result[input.name] = v;
  }
  if (
    result.startDate &&
    result.endDate &&
    result.startDate.replaceAll('-', '') > result.endDate.replaceAll('-', '')
  )
    throw Error(t('开始日期不能晚于结束日期', 'Start date must precede end date'));
  return result;
}

const shell = (value) => "'" + String(value).replaceAll("'", "'\\''") + "'";
export function snippet(tool, a, tab) {
  if (tab === 'mcp')
    return pretty({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: tool.name, arguments: a },
    });
  const positional = tool.positional.map((k) => a[k]);
  if (tool.argShape.startsWith('codes')) positional.push(a.codes ?? []);
  const argv = [
    'stock-node-sdk',
    ...tool.path,
    ...positional
      .flat()
      .filter((v) => v != null)
      .map(shell),
  ];
  const options = {},
    unsupported = [];
  for (const param of tool.params) {
    const v = a[param.key];
    if (v === undefined) continue;
    options[param.field] = v;
    if (param.cli === false) {
      unsupported.push(param.key);
      continue;
    }
    const mapped = Object.entries(param.map ?? {}).find(([, to]) => to === v)?.[0] ?? v;
    argv.push('--' + param.flag + '=' + shell(mapped));
  }
  if (a.indicators) {
    options.indicators = a.indicators;
    for (const [k, v] of Object.entries(a.indicators)) {
      if (!/^[a-zA-Z]\w*$/.test(k) || (!Array.isArray(v) && typeof v !== 'boolean'))
        unsupported.push('indicators.' + k);
      else argv.push('--' + k + '=' + shell(v));
    }
  }
  if (tab === 'cli')
    return unsupported.length
      ? t('请使用 SDK 或 MCP 传入 ', 'Use the SDK or MCP for ') + unsupported.join(', ')
      : argv.join(' ');
  if (['options', 'symbol+options', 'codes+options'].includes(tool.argShape)) positional.push(options);
  const code = positional
    .map((v) =>
      typeof v === 'object' && !Array.isArray(v)
        ? pretty(v).replaceAll('\n', '\n  ')
        : (JSON.stringify(v) ?? 'undefined')
    )
    .join(', ');
  return `import { StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const data = await sdk.${tool.path.join('.')}(${code})
  console.log(data)
} finally {
  await sdk.close()
}`;
}

export function highlight(target, code) {
  const tokens =
    /(["'])(?:\\.|(?!\1)[^\\\n])*\1|\b(?:import|from|const|await|new|finally|try|true|false|null)\b|\bStockNodeSDK\b|\b\d+(?:\.\d+)?\b|\w+(?=\()/g;
  // The line gutter is decorative. Preserve the exact snippet for the clipboard.
  target.dataset.lines = code
    .split('\n')
    .map((_, i) => i + 1)
    .join('\n');
  target.replaceChildren();
  let last = 0;
  for (const m of code.matchAll(tokens)) {
    const word = m[0];
    const cls = m[1]
      ? code[m.index + word.length] === ':'
        ? 'key'
        : 'str'
      : word === 'StockNodeSDK'
        ? 'type'
        : /^\d/.test(word)
          ? 'num'
          : code[m.index + word.length] === '('
            ? 'fn'
            : 'kw';
    target.append(code.slice(last, m.index), el('span', cls, word));
    last = m.index + word.length;
  }
  target.append(code.slice(last));
}
