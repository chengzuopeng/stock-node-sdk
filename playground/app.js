import { $, attr, button, copy, el, icon, read, save, t, title, toast } from './ui.js';
import { alias, defaults, example, historyTool, symbols } from './samples.js';
import { buildForm, getArgs, highlight, snippet } from './forms.js';
import { setView, showResult } from './result.js';
import { gallery, list, recipes, stepper, toolName } from './directory.js';

async function load(path) {
  const res = await fetch('./' + path + '.json');
  if (!res.ok) throw Error('Cannot load ' + path);
  return res.json();
}
const [{ tools, profiles, version }, { live }] = await Promise.all([load('catalog'), load('mode')]);
// A discovery filter for the UI. The MCP profiles still come from the SDK catalog.
profiles.samples = tools
  .filter((tool) => example(tool, defaults(tool)).meta?.simulated)
  .map((tool) => tool.name);
const lookup = (name) => tools.find((tool) => tool.name === name);
const query = new URLSearchParams(location.search);
let selected = lookup(query.get('tool')) ?? lookup(historyTool);
let english = (query.get('lang') ?? read('lang', 'zh')) === 'en',
  dark = read('dark', false);
let favoriteOnly = false,
  activeRecipe = null,
  busy = false,
  revision = 0,
  tab = 'ts';
let args, result;
const saved = read('favorites', []);
const favorites = new Set(Array.isArray(saved) ? saved : []);
const put = (id, text) => ($(id).textContent = text);
const caption = (id, text) => ($(id).querySelector('span').textContent = text);
for (const n of document.querySelectorAll('[data-icon]')) n.prepend(icon(n.dataset.icon));
function showTheme() {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  title($('theme'), dark ? t('浅色模式', 'Light mode') : t('深色模式', 'Dark mode')).replaceChildren(
    icon(dark ? 'sun' : 'moon', 18)
  );
}
const codeOnly = () => !live && !profiles.samples.includes(selected.name);
function runLabel() {
  $('run').disabled = busy;
  if (codeOnly()) {
    $('run').replaceChildren(icon('braces', 16), el('span', '', t('查看调用代码', 'View code')));
    $('notice').replaceChildren(
      icon('info', 14),
      el('span', '', t('此工具在本地模式下可执行', 'Run this tool in local mode'))
    );
    return;
  }
  updateNotice();
  $('run').replaceChildren(
    icon(busy ? 'clock' : 'play', 16),
    el(
      'span',
      '',
      busy
        ? t('查询中…', 'Running…')
        : live
          ? t('本机查询', 'Run locally')
          : t('运行示例', 'Run example')
    )
  );
}
function localize() {
  document.documentElement.lang = english ? 'en' : 'zh-CN';
  showTheme();
  caption('editor', t('工具调试', 'Tools'));
  caption('recipes', t('场景示例', 'Workflows'));
  caption('locale', t('EN', '中文'));
  title($('locale'), t('English', '简体中文'));
  const installLabel = live ? t('本机服务', 'Local server') : t('本地运行', 'Run locally');
  caption('install', installLabel);
  title($('install'), installLabel);
  put('mode', live ? t('本地模式', 'Local') : t('在线演示', 'Demo'));
  put('request', t('请求参数', 'Parameters'));
  put('params-label', t('请求参数', 'Parameters'));
  caption('reset', t('重置', 'Reset'));
  caption('copy', t('复制代码', 'Copy code'));
  caption('copy-json', t('复制 JSON', 'Copy JSON'));
  const labels = {
    menu: t('工具目录', 'Tools'),
    copy: t('复制代码', 'Copy code'),
    star: t('收藏此工具', 'Star this tool'),
    saved: t('仅看收藏', 'Favorites only'),
    profile: t('工具分组', 'Tool group'),
    search: t('搜索工具或方法', 'Search tools'),
    response: t('查询结果', 'Results'),
    views: t('结果视图', 'Result view'),
    'save-data': t('下载 JSON', 'Download JSON'),
    'close-guide': t('关闭', 'Close'),
  };
  for (const [id, text] of Object.entries(labels)) title($(id), text);
  $('search').placeholder = labels.search;
  for (const [i, b] of [...$('views').children].entries())
    b.querySelector('span').textContent = t(
      ['图表', '表格', 'JSON', '诊断'],
      ['Chart', 'Table', 'JSON', 'Diagnostics']
    )[i];
  put('next', t('下一批', 'Next batch'));
  const profile = $('profile').value || 'full';
  $('profile').replaceChildren();
  const names = {
    full: '全部工具',
    core: '核心工具',
    research: '研究分析',
    technical: '技术分析',
    screening: '选股工具',
    market: '市场数据',
    macro: '宏观数据',
  };
  const option = (key, name) => new Option(name + '  (' + profiles[key].length + ')', key);
  $('profile').add(option('full', t('全部工具', 'All tools')));
  $('profile').add(option('samples', t('带模拟样本', 'Sample data')));
  const groups = attr(el('optgroup'), { label: t('MCP 工具组', 'MCP profiles') });
  for (const key of Object.keys(profiles).filter((k) => !['full', 'samples'].includes(k)))
    groups.append(option(key, t(names[key] || key, key)));
  $('profile').append(groups);
  $('profile').value = profile;
  put('version', 'v' + version);
  runLabel();
  expand($('response').classList.contains('expanded'));
  gallery(lookup, openStep);
}
function updateNotice() {
  $('notice').replaceChildren(
    icon('info', 14),
    el(
      'span',
      '',
      live
        ? t('点击查询后由本机 Node.js 执行', 'Run via your local Node.js process')
        : t('仅使用模拟数据，不请求真实行情', 'Simulated data · No provider requests')
    )
  );
}
function guide() {
  const root = $('guide-body');
  put(
    'guide-title',
    live ? t('本机服务', 'Local server') : t('在本地运行 Playground', 'Run Playground locally')
  );
  root.replaceChildren(
    el(
      'p',
      '',
      live
        ? t(
            '服务仅监听本机地址。点击本机查询时，SDK 会按工具选择数据源。',
            'The server listens on loopback. Running a query lets the SDK select providers.'
          )
        : t(
            '在线演示只使用固定模拟样本。在安装了独立开发版的终端运行以下命令，即可使用真实 SDK。',
            'This demo uses synthetic samples. With the standalone development build installed, start the local SDK in a terminal.'
          )
    )
  );
  const command = live ? location.origin : 'stock-node-sdk playground';
  const code = el('div', 'command');
  code.append(
    el('code', '', command),
    title(
      button('', 'icon-btn', () => copy(command), 'copy'),
      t('复制', 'Copy')
    )
  );
  root.append(code);
  if (!live)
    root.append(
      el(
        'p',
        '',
        t(
          '打开终端显示的 127.0.0.1 地址。源码开发可在项目根目录执行以下命令。',
          'Open the 127.0.0.1 URL printed in the terminal. From a source checkout use the following command.'
        )
      ),
      el('code', 'dev-command', 'pnpm build && node dist/cli.js playground')
    );
  root.append(
    el(
      'p',
      'hint',
      t(
        '需要 Node.js 18.17+。内置数据源无需密钥。按 Ctrl+C 停止服务。',
        'Requires Node.js 18.17+. Built-in sources require no API keys. Stop with Ctrl+C.'
      )
    )
  );
  $('guide').showModal();
}
function directory() {
  $('star').setAttribute('aria-pressed', String(favorites.has(selected.name)));
  $('saved').setAttribute('aria-pressed', String(favoriteOnly));
  list(tools, profiles, selected, favorites, favoriteOnly, (tool) => choose(tool));
}
function revealCurrent() {
  const nav = $('tools'),
    item = nav.querySelector('[aria-current=true]');
  if (!item || !nav.clientHeight) return;
  const frame = nav.getBoundingClientRect(),
    box = item.getBoundingClientRect();
  if (box.top < frame.top || box.bottom > frame.bottom)
    nav.scrollTop += box.top - frame.top - nav.clientHeight / 2;
}
function drawer(on) {
  document.body.classList.toggle('drawer', on);
  if (on) revealCurrent();
  $('shade').hidden = !on;
  $('menu').setAttribute('aria-expanded', String(on));
}
function expand(on) {
  $('response').classList.toggle('expanded', on);
  document.body.classList.toggle('locked', on);
  title($('expand'), on ? t('退出放大', 'Collapse') : t('放大结果', 'Expand')).replaceChildren(
    icon(on ? 'shrink' : 'expand')
  );
}
function switchPage(recipes) {
  $('workbench').hidden = recipes;
  $('gallery').hidden = !recipes;
  for (const id of ['editor', 'recipes'])
    $(id).setAttribute('aria-current', recipes === (id === 'recipes') ? 'page' : 'false');
  drawer(false);
  window.scrollTo(0, 0);
}
function openStep(index, step) {
  $('profile').value = 'full';
  $('search').value = '';
  favoriteOnly = false;
  choose(lookup(recipes[index][5][step]), index);
}
function heading() {
  put('name', toolName(selected));
  put('namespace', 'sdk.' + selected.path.join('.'));
  $('name').title = selected.name;
  put(
    'description',
    selected.name === historyTool
      ? t(
          '查询 A 股、港股和美股的历史行情，支持多种周期与复权方式。',
          'Compare CN, HK and US prices across intervals and adjustments.'
        )
      : t(selected.description, selected.name + ' · MCP ' + selected.tier)
  );
  stepper(activeRecipe, selected, lookup, openStep, () => {
    activeRecipe = null;
    heading();
  });
  const presets = $('presets');
  presets.replaceChildren();
  if (selected.name === historyTool) {
    const label = el('span', '', t('快速示例', 'Examples'));
    label.prepend(icon('spark', 15));
    presets.append(label);
    for (const s of symbols) {
      const preset = button(alias(s), 'preset', () => changeMarket(s, true));
      preset.prepend(el('small', 'market-tag', s.market));
      presets.append(preset);
    }
  }
}
function expandParameters(open) {
  $('request-panel').classList.toggle('compact', !open);
  $('params-toggle').setAttribute('aria-expanded', String(open));
}
$('params-toggle').onclick = () =>
  expandParameters($('params-toggle').getAttribute('aria-expanded') !== 'true');

function refreshCode() {
  $('mcp-hint').hidden = tab !== 'mcp' || selected.tier === 'core';
  put(
    'mcp-hint',
    t('在 MCP 服务中启用此工具　', 'Enable this tool in the MCP server · ') +
      'STOCK_SDK_MCP_TOOLS=' +
      selected.name
  );
  $('validation').hidden = true;
  try {
    args = getArgs(selected);
    highlight($('code'), snippet(selected, args, tab));
    $('copy').disabled = false;
  } catch (err) {
    args = null;
    $('validation').hidden = false;
    put('validation', err.message);
    delete $('code').dataset.lines;
    put('code', t('请修正参数后生成调用代码。', 'Fix the inputs to generate code.'));
    $('copy').disabled = true;
  }
  if (selected.name === historyTool) {
    const controls = $('form').elements;
    const brief = [
      args?.symbol,
      ...['period', 'adjust'].map((key) => controls.namedItem(key).selectedOptions[0]?.text),
    ];
    put('params-brief', brief.filter(Boolean).join(' · '));
    if (!args) expandParameters(true);
  }
  for (const [i, b] of [...$('presets').querySelectorAll('button')].entries())
    b.setAttribute(
      'aria-pressed',
      String(symbols[i].code === args?.symbol && symbols[i].market === args?.market)
    );
}
function render(next) {
  result = next;
  showResult(selected, args, result, live, () => reset(), guide);
}
function preview() {
  setView('visual');
  if (!args) return render({ state: 'invalid', message: $('validation').textContent });
  const sample = example(selected, args);
  render(live && sample.state ? { state: 'changed' } : sample);
}
function reset(values = defaults(selected)) {
  revision++;
  // The static catalog illustrates the date format. A live close requires the actual session.
  if (live && selected.name === 'get_cn_daily_snapshot') values = { ...values, tradeDate: undefined };
  buildForm(selected, values, changeMarket);
  refreshCode();
  preview();
}
function changeMarket(stock, restore = false) {
  const values =
    restore || !args ? defaults(selected, stock) : { ...args, market: stock.market, symbol: stock.code };
  delete values.exchange;
  reset(values);
}
function choose(tool, recipe = null) {
  selected = tool;
  $('request-panel').classList.toggle('history', tool.name === historyTool);
  expandParameters(tool.name !== historyTool);
  activeRecipe = recipe;
  switchPage(false);
  heading();
  directory();
  revealCurrent();
  runLabel();
  reset();
  const url = new URL(location.href);
  url.searchParams.set('tool', tool.name);
  history.replaceState(null, '', url);
}
async function run(event) {
  event?.preventDefault();
  if (busy) return;
  refreshCode();
  if (args && codeOnly()) {
    $('code').focus({ preventScroll: true });
    $('code').scrollIntoView({ block: 'center' });
    return;
  }
  if (args && event && window.matchMedia('(max-width: 760px)').matches) {
    if (selected.name === historyTool) expandParameters(false);
    $('response').scrollIntoView({ block: 'nearest' });
  }
  if (!live || !args) {
    preview();
    if (!live && result.meta?.simulated) toast(t('已加载模拟数据', 'Sample loaded'));
    return;
  }
  busy = true;
  runLabel();
  setView('visual');
  const index = ++revision,
    start = performance.now();
  render({ state: 'loading' });
  try {
    const response = await fetch('./run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stock-Playground': '1' },
      body: JSON.stringify({ name: selected.name, arguments: args }),
    });
    const payload = await response.json();
    if (index !== revision) return;
    const elapsed = Math.round(performance.now() - start);
    if (!response.ok || payload.isError)
      return render({
        error: payload.error || payload.content?.[0]?.text || response.statusText,
        meta: payload._meta ?? {},
        elapsed,
      });
    const { data, meta } = JSON.parse(payload.content[0].text);
    render({ data, meta: { ...payload._meta, ...meta }, elapsed });
  } catch (error) {
    if (index === revision) render({ error: error.message, meta: {} });
  } finally {
    busy = false;
    runLabel();
  }
}
$('form').oninput = () => {
  revision++;
  refreshCode();
  render(
    args
      ? { state: codeOnly() ? 'unavailable' : 'changed' }
      : { state: 'invalid', message: $('validation').textContent }
  );
};
$('form').onsubmit = run;
$('next').onclick = () => {
  const { nextPageToken, snapshotId } = result.data;
  if (busy) return;
  const fields = $('form').elements;
  if (nextPageToken) fields.namedItem('pageToken').value = nextPageToken;
  else fields.namedItem('page').value = (args.page ?? 1) + 1;
  if (live && snapshotId && fields.namedItem('snapshotId'))
    fields.namedItem('snapshotId').value = snapshotId;
  run();
};
$('reset').onclick = () => reset();
$('search').oninput = directory;
$('profile').onchange = () => {
  $('search').value = '';
  const active = profiles[$('profile').value];
  if (!active.includes(selected.name) && !favoriteOnly) choose(lookup(active[0]));
  else directory();
};
$('star').onclick = () => {
  const name = selected.name;
  if (favorites.has(name)) favorites.delete(name);
  else favorites.add(name);
  save('favorites', [...favorites]);
  directory();
};
$('saved').onclick = () => {
  favoriteOnly = !favoriteOnly;
  directory();
};
$('menu').onclick = () => drawer($('shade').hidden);
$('shade').onclick = () => drawer(false);
$('install').onclick = guide;
$('close-guide').onclick = () => $('guide').close();
$('theme').onclick = () => {
  dark = !dark;
  save('dark', dark);
  showTheme();
};
$('locale').onclick = () => {
  english = !english;
  save('lang', english ? 'en' : 'zh');
  const params = new URL(location.href);
  params.searchParams.set('lang', english ? 'en' : 'zh');
  history.replaceState(null, '', params);
  const before = [...$('fields').querySelectorAll('[name]')].map((n) => [n.name, n.value]);
  const more = $('fields').querySelector('details')?.open;
  localize();
  directory();
  heading();
  buildForm(selected, args ?? defaults(selected), changeMarket);
  for (const [key, value] of before) $('form').elements.namedItem(key).value = value;
  const details = $('fields').querySelector('details');
  if (details) details.open = !!more;
  refreshCode();
  render(result);
};
$('expand').onclick = () => expand(!$('response').classList.contains('expanded'));
$('recipes').onclick = () => switchPage(true);
$('editor').onclick = () => switchPage(false);
for (const b of $('views').children) b.onclick = () => setView(b.dataset.view);
for (const b of $('tabs').children)
  b.onclick = () => {
    tab = b.dataset.tab;
    for (const other of $('tabs').children) attr(other, { 'aria-pressed': other === b });
    refreshCode();
  };
$('copy').onclick = () => copy($('code').textContent);
document.addEventListener('keydown', (event) => {
  if ($('guide').open) return;
  if (event.key === 'Escape') {
    expand(false);
    drawer(false);
  }
  if (
    event.key === '/' &&
    !event.ctrlKey &&
    !event.metaKey &&
    !/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)
  ) {
    event.preventDefault();
    expand(false);
    if (window.matchMedia('(max-width: 960px)').matches) drawer(true);
    $('search').focus();
  }
});
localize();
choose(selected);
