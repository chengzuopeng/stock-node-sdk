const $ = (id) => document.getElementById(id);
const load = async (path) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Cannot load ' + path);
  return response.json();
};
const [catalog, mode] = await Promise.all([load('./catalog.json'), load('./mode.json')]);
const { tools, profiles } = catalog;
const query = new URLSearchParams(location.search);
let english = query.get('lang') === 'en';
let selected,
  tab = 'ts',
  revision = 0;
const t = (zh, en) => (english ? en : zh);
const pretty = (obj) => JSON.stringify(obj, null, 2);
const put = (id, text) => {
  $(id).textContent = text;
};
const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
const label = (tool) =>
  english ? tool.name.replace(/^get_/, '').replaceAll('_', ' ') : tool.description;
function localize() {
  document.documentElement.lang = english ? 'en' : 'zh-CN';
  put(
    'mode',
    mode.live ? t('本机 · 实际查询', 'Local · Live') : t('静态 · 模拟数据', 'Static · Fixtures')
  );
  put('locale', t('EN', '中文'));
  put('directory', t('工具目录', 'Tools'));
  put('request', t('请求参数', 'Parameters'));
  put('reset', t('重置', 'Reset'));
  put('result', t('查询结果', 'Response'));
  put('diagnostic', t('覆盖与选源详情', 'Coverage and routing'));
  put('copy', t('复制', 'Copy'));
  $('search').placeholder = t('搜索工具或方法', 'Find a tool or method');
  put(
    'notice',
    mode.live
      ? t(
          '在本机 Node.js 进程执行，请求将发送到相应的数据提供方。',
          'Queries run in your local Node.js process and reach the selected providers.'
        )
      : t(
          '这里使用固定的模拟样本。编辑参数可以生成调用代码。实际取数请在本机运行 stock-node-sdk playground。',
          'Fixtures are illustrative. Edit inputs to generate calls. For live results run stock-node-sdk playground locally.'
        )
  );
  put(
    'footer',
    'stock-node-sdk · ' +
      catalog.version +
      '   /   ' +
      t('开发版 · 上游授权信息仅由本地进程读取', 'Development build · Credentials stay in Node.js')
  );
}
function list() {
  const needle = $('search').value.toLowerCase().trim();
  const active = profiles[$('profile').value];
  const list = $('tools');
  list.replaceChildren();
  for (const tool of tools.filter(
    (x) =>
      active.includes(x.name) &&
      [x.name, x.description, x.path.join('.')].join(' ').toLowerCase().includes(needle)
  )) {
    const button = element('button', tool.name);
    button.title = label(tool);
    button.setAttribute('aria-current', String(selected?.name === tool.name));
    button.onclick = () => choose(tool);
    list.append(button);
  }
  if (!list.childElementCount) list.append(element('p', t('未找到匹配项', 'No tools found')));
}
function createField(key, schema, value, required) {
  const label = element('label');
  const name = element('span', key + (required ? ' *' : ''));
  const choices = schema.enum ?? (schema.type === 'boolean' ? [true, false] : null);
  const control = element(choices ? 'select' : schema.type === 'object' ? 'textarea' : 'input');
  control.name = key;
  control.required = required;
  if (choices) {
    if (!required)
      control.add(
        new Option(t('默认', 'Default') + (schema.default != null ? ' · ' + schema.default : ''), '')
      );
    for (const c of choices)
      control.add(new Option(c === '' ? t('不复权', 'Unadjusted') : String(c), JSON.stringify(c)));
    if (value != null) control.value = JSON.stringify(value);
    control.dataset.json = 'yes';
  } else {
    if (schema.type === 'number' || schema.type === 'integer') {
      control.type = 'number';
      control.step = schema.type === 'integer' ? '1' : 'any';
    }
    control.value =
      value === undefined
        ? ''
        : Array.isArray(value)
          ? value.join(', ')
          : typeof value === 'object'
            ? pretty(value)
            : String(value);
    control.placeholder =
      schema.default ?? (schema.type === 'array' ? 'CN:600519, US:AAPL' : schema.type);
  }
  label.append(name, control);
  if (schema.description && !english) label.append(element('small', schema.description));
  if (schema.type === 'object') label.append(element('small', 'JSON'));
  $('fields').append(label);
}
function args() {
  const values = {};
  for (const input of $('fields').querySelectorAll('[name]')) {
    const schema = selected.inputSchema.properties[input.name];
    const text = input.value.trim();
    if (text === '') continue;
    values[input.name] =
      input.dataset.json || schema.type === 'object'
        ? JSON.parse(text)
        : schema.type === 'array'
          ? text.split(/[,，\s]+/).filter(Boolean)
          : input.type === 'number'
            ? Number(text)
            : text;
  }
  return values;
}
const shell = (value) => "'" + String(value).replaceAll("'", "'\\''") + "'";
function snippets(a) {
  const method = selected.path.join('.');
  const options = {},
    argv = ['stock-node-sdk', ...selected.path];
  const pos = selected.positional.map((name) => a[name]);
  const codes = selected.argShape.startsWith('codes');
  if (codes) pos.push(a.codes ?? []);
  argv.push(
    ...pos
      .flat()
      .filter((v) => v != null)
      .map(shell)
  );
  const unsupported = [];
  for (const param of selected.params) {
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
    for (const [key, value] of Object.entries(a.indicators)) {
      if (Array.isArray(value)) argv.push('--' + key + '=' + shell(value.join(',')));
      else if (typeof value === 'boolean') argv.push('--' + key + '=' + value);
      else return snippetsWithComplexIndicator(a, options, pos, method);
    }
  }
  if (['options', 'symbol+options', 'codes+options'].includes(selected.argShape)) pos.push(options);
  if (tab === 'cli' && unsupported.length)
    return (
      t('CLI 没有对应选项，请使用 MCP 或 SDK。', 'Use MCP or the SDK for these options. ') +
      unsupported.join(', ')
    );
  if (tab === 'cli') return argv.join(' ');
  if (tab === 'mcp')
    return pretty({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: selected.name, arguments: a },
    });
  return typeScript(method, pos);
}
function typeScript(method, pos) {
  return `import { StockNodeSDK } from 'stock-node-sdk'

const sdk = new StockNodeSDK()
try {
  const data = await sdk.${method}(${pos.map((v) => JSON.stringify(v) ?? 'undefined').join(', ')})
  console.log(data)
} finally {
  await sdk.close()
}`;
}
function snippetsWithComplexIndicator(a, options, pos, method) {
  if (tab === 'cli')
    return t(
      '该嵌套指标配置请用 TypeScript 或 MCP 调用。',
      'Use TypeScript or MCP for nested indicator settings.'
    );
  if (tab === 'mcp')
    return pretty({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: selected.name, arguments: a },
    });
  return typeScript(method, [...pos, options]);
}
function refresh() {
  try {
    put('code', snippets(args()));
  } catch {
    put('code', t('请检查 JSON 参数', 'Check your JSON input'));
  }
}
function choose(tool) {
  selected = tool;
  revision++;
  list();
  const current = $('tools').querySelector('[aria-current=true]');
  if (current)
    $('tools').scrollTop +=
      current.getBoundingClientRect().top - $('tools').getBoundingClientRect().top - 32;
  put('name', tool.name);
  put('namespace', 'sdk.' + tool.path.join('.') + '  /  ' + tool.tier);
  put('description', label(tool));
  $('fields').replaceChildren();
  for (const [key, prop] of Object.entries(tool.inputSchema.properties)) {
    createField(key, prop, tool.example[key], tool.inputSchema.required?.includes(key) ?? false);
  }
  if (!$('fields').childElementCount)
    $('fields').append(element('p', t('无需参数', 'No arguments required')));
  $('run').disabled = false;
  put('run', mode.live ? t('本机执行 →', 'Run locally →') : t('查看模拟样本 →', 'Show fixture →'));
  refresh();
  if (!mode.live) sample();
  else resetResult();
}
function resetResult() {
  put('data', t('执行后将在这里显示数据。', 'Run the tool to see results.'));
  put('meta', '—');
  put('status', '');
  $('stats').replaceChildren();
}
function display(data, meta, routes) {
  put(
    'status',
    !mode.live && meta.partial
      ? t('模拟 · 部分返回', 'Fixture · Partial')
      : meta.partial
        ? t('部分返回', 'Partial')
        : mode.live
          ? t('已执行', 'Complete')
          : t('模拟样本', 'Fixture')
  );
  put('data', pretty(data));
  put('meta', pretty({ ...meta, routes }));
  const stats = $('stats');
  stats.replaceChildren();
  for (const [name, value] of [
    [t('返回', 'Returned'), meta.returned ?? '—'],
    [t('缺失', 'Missing'), meta.missingCount ?? 0],
    [t('备用源', 'Fallback'), meta.degraded ? t('是', 'Yes') : t('否', 'No')],
    [t('截断', 'Truncated'), meta.truncated ? t('是', 'Yes') : t('否', 'No')],
  ]) {
    const card = element('div', name);
    card.append(element('strong', value));
    stats.append(card);
  }
}
function sample() {
  const stamp = '2026-05-08T07:00:00Z';
  const quotes = [
    {
      market: 'CN',
      code: '600519',
      name: '贵州茅台',
      price: 1450.25,
      changePercent: 1.4,
      currency: 'CNY',
      source: 'fixture-a',
      timestamp: Date.parse(stamp),
    },
    {
      market: 'HK',
      code: '00700',
      name: '腾讯控股',
      price: 506.5,
      changePercent: 2.1,
      currency: 'HKD',
      source: 'fixture-b',
      timestamp: Date.parse(stamp),
    },
  ];
  const missing = [{ market: 'US', code: 'AAPL', exchange: 'US', assetType: 'stock' }];
  const fixtures = {
    get_quotes: { quotes, missing },
    compare_stocks: { items: quotes, missing, coverage: { requested: 3, returned: 2, partial: true } },
    get_kline_history: [
      {
        date: '2026-05-08',
        code: 'AAPL',
        open: 207,
        high: 213,
        low: 206,
        close: 211,
        volume: 125000,
        currency: 'USD',
        tz: 'America/New_York',
      },
    ],
    screen_stocks: {
      market: 'CN',
      items: [quotes[0]],
      coverage: { observed: 3, matched: 1, returned: 1, scope: 'observed' },
    },
    get_financial_summary: {
      items: [
        {
          code: '600519',
          reportDate: '2026-03-31',
          noticeDate: '2026-04-29',
          reportingCurrency: 'CNY',
          roe: 8.1,
          source: 'fixture-a',
        },
      ],
    },
    get_trading_sessions: [
      {
        market: 'US',
        date: '2026-11-27',
        kind: 'half_day',
        tz: 'America/New_York',
        periods: [{ open: '09:30', close: '13:00' }],
      },
    ],
  };
  const data = fixtures[selected.name];
  if (!data) {
    resetResult();
    put(
      'data',
      t(
        '此工具没有固定样本。下方可复制调用示例，在本机运行。',
        'No fixture for this tool. Copy a call below or run locally.'
      )
    );
    put('status', t('仅示例', 'Example only'));
    return;
  }
  const partial = !!data.missing;
  display(
    data,
    {
      simulated: true,
      example: selected.example,
      requested: partial ? 3 : null,
      returned: partial ? 2 : 1,
      missingSymbols: partial ? ['US:AAPL'] : [],
      missingCount: partial ? 1 : 0,
      partial,
      degraded: partial,
      truncated: false,
      sources: partial ? ['fixture-a', 'fixture-b'] : ['fixture-a'],
      fetchedAt: '2026-12-14T07:00:05Z',
      asOf: partial ? { earliest: stamp, latest: stamp } : null,
      cacheHit: false,
    },
    [
      { provider: 'fixture-a', status: 'success' },
      ...(partial ? [{ provider: 'fixture-b', status: 'success' }] : []),
    ]
  );
}
$('form').oninput = () => {
  revision++;
  refresh();
  if (mode.live) resetResult();
};
$('form').onsubmit = async (event) => {
  event.preventDefault();
  if (!mode.live) {
    sample();
    return;
  }
  const index = ++revision;
  resetResult();
  $('run').disabled = true;
  put('status', t('查询中', 'Running'));
  try {
    const response = await fetch('./run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stock-Playground': '1' },
      body: JSON.stringify({ name: selected.name, arguments: args() }),
    });
    const payload = await response.json();
    if (index !== revision) return;
    if (!response.ok || payload.isError) {
      put('meta', pretty(payload._meta ?? {}));
      throw new Error(payload.error ?? payload.content[0].text);
    }
    const { data, meta } = JSON.parse(payload.content[0].text);
    display(data, meta, payload._meta?.routes);
  } catch (error) {
    if (index === revision) {
      put('data', error.message);
      put('status', t('错误', 'Error'));
    }
  } finally {
    $('run').disabled = false;
  }
};
for (const [key, names] of Object.entries(profiles))
  $('profile').add(new Option(key + ' · ' + names.length, key));
$('profile').value = 'full';
$('search').oninput = list;
$('profile').onchange = () => {
  $('search').value = '';
  if (!profiles[$('profile').value].includes(selected.name))
    choose(tools.find((x) => profiles[$('profile').value].includes(x.name)));
  else list();
};
$('reset').onclick = () => choose(selected);
$('locale').onclick = () => {
  english = !english;
  localize();
  choose(selected);
};
for (const button of $('tabs').children)
  button.onclick = () => {
    tab = button.dataset.tab;
    for (const other of $('tabs').children) other.setAttribute('aria-pressed', String(other === button));
    refresh();
  };
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('code').textContent);
    put('copy', t('已复制', 'Copied'));
  } catch {
    put('copy', t('请手动复制', 'Select text to copy'));
  }
  setTimeout(() => put('copy', t('复制', 'Copy')), 1800);
};
localize();
choose(tools.find((x) => x.name === query.get('tool')) ?? tools.find((x) => x.name === 'get_quotes'));
