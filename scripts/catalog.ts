import { mkdirSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { dirname } from 'node:path';
import assert from 'node:assert/strict';
import { NODE_MCP_TOOLS, TOOL_PROFILES, profileTools } from '../src/mcp';
import { ALL_NODE_METHOD_SPECS } from '../src/spec/nodeMethods';
import { jsonKeyOf } from '../src/spec/derive-mcp';
import { StockNodeSDK } from '../src/sdk';
import { resolveSdkMethod } from '../src/spec/resolve';
import { validateArgs } from '../src/mcp/server';
import type { ToolDef } from '../src/mcp/types';
import { playgroundAssets } from '../src/playgroundAssets';
import { PROMPT_SPECS } from '../src/spec/prompts';

const mode = process.argv[2] ?? 'generate';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const sdk = new StockNodeSDK();
const core = NODE_MCP_TOOLS.filter((t) => t.tier === 'core').map((t) => t.name);
const profiles = {
  core,
  ...Object.fromEntries(TOOL_PROFILES.map((p) => [p, profileTools(p)])),
  full: NODE_MCP_TOOLS.map((t) => t.name),
};
const specs = ALL_NODE_METHOD_SPECS;
const paths = new Set(specs.map((s) => s.path.join('.')));
assert.equal(paths.size, specs.length);
assert.equal(new Set(profiles.full).size, profiles.full.length);
for (const spec of specs) assert(resolveSdkMethod(sdk, spec.path), spec.path.join('.'));
for (const prompt of PROMPT_SPECS)
  for (const name of prompt.usesTools) assert(profiles.full.includes(name), name);

function example(tool: ToolDef) {
  const { name, inputSchema: schema } = tool;
  const symbol = name.includes('hk_')
    ? '00700'
    : name.includes('us_')
      ? 'AAPL'
      : /industry|concept|sector/.test(name)
        ? 'BK0475'
        : name.includes('futures')
          ? name.includes('global')
            ? 'CONC'
            : 'rb2605'
          : name.includes('option')
            ? 'IO2606-C-4000'
            : '600519';
  const values: Record<string, unknown> = {
    capability:'kline.history',
    symbols:['CN:600519','HK:00700','US:AAPL'],
    holderId:'US:CIK:0001067983',
    holderIds:['CN:FUND:000001'],
    periodEnd:'2025-12-31',
    filingId:'CN:EM:000001:20250331:AN202504220001',
    indexId:'CN:CSI:000300',
    market:'CN',
    code: name.includes('fund') ? '000001' : name.includes('option') ? '10004336' : symbol,
    symbol,
    codes: /compare_stocks|^get_quotes$/.test(name) ? ['CN:600519', 'HK:00700', 'US:AAPL'] : [symbol],
    keyword: '腾讯',
    date: '2026-05-08',
    tradeDate: '2026-05-08',
    startDate: '2026-05-05',
    endDate: '2026-05-08',
    index: '000300',
    base: 'EUR',
    quote: 'USD',
    series: 'DGS10',
    economies: ['CHN', 'HKG', 'USA'],
    startYear: 2020,
    endYear: 2023,
    expiration: '2027-01-15',
    month: '2026-06',
    product: 'IO',
    contract: '2606',
    cate: '50ETF',
    variety: 'm',
  };
  const args: Record<string, unknown> = {};
  for (const key of schema.required ?? []) {
    const prop = schema.properties[key];
    args[key] = prop.enum?.[0] ?? prop.default ?? values[key];
  }
  if (name === 'get_index_constituent_weights')
    Object.assign(args, { index: '399001.SZ', startDate: '2025-01-01', endDate: '2025-12-31' });
  if (name === 'get_ccass_holdings') Object.assign(args, { symbol:'00700', compareDate:'2026-05-07' });
  if (name === 'get_cn_history_batch') args.symbols = ['600519', '000001'];
  if (name === 'get_index_changes')
    Object.assign(args, { indexId: 'US:SPDJI:SPX', startDate: '2025-01-01', endDate: '2025-12-31' });
  if (name === 'get_stock_boards' || name === 'get_stock_concepts') args.codes = ['600519'];
  if (name === 'get_listing_dates') args.symbol = '600519';
  if (name === 'get_share_capital') args.pageSize = 5;
  if (['get_hot_boards', 'get_hot_stocks', 'get_stock_popularity'].includes(name)) args.pageSize = 10;
  if (name === 'get_fund_quotes') args.codes = ['510300'];
  if (name === 'get_commodity_option_kline') args.symbol = 'm2609-C-3000';
  if (name === 'get_trading_sessions') Object.assign(args, { market: 'US', startDate: '2026-11-27' });
  if (name === 'get_kline_history')
    Object.assign(args, {
      market: 'US',
      symbol: 'AAPL',
      period: 'daily',
      startDate: '2026-05-05',
      endDate: '2026-05-08',
    });
  if (name === 'screen_stocks') Object.assign(args, { market: 'CN', minChange: 1, limit: 3 });
  if (name === 'get_kline_with_indicators') args.indicators = { ma: [5, 10] };
  assert.equal(validateArgs(schema, args), null, name + ' invalid example');
  return args;
}

const tools = NODE_MCP_TOOLS.map((tool) => {
  const spec = specs.find((s) => s.toolName === tool.name)!;
  const { name, description, inputSchema, tier } = tool;
  return {
    name,
    description,
    inputSchema,
    tier,
    path: spec.path,
    argShape: spec.argShape,
    positional: spec.positional?.map((p) => p.name) ?? [],
    params: (spec.params ?? []).map((p) => ({
      key: jsonKeyOf(p),
      field: p.field ?? p.flag,
      flag: p.flag,
      map: p.map,
      cli: p.cli,
    })),
    example: example(tool),
  };
});
const marketCount = sdk.markets.list().length;
await sdk.close();

const save = (file: string, value: string, tracked = false) => {
  if (tracked && mode === 'check') {
    assert(readFileSync(file, 'utf8') === value, file + ' needs pnpm docs:generate');
    return;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, value);
};
function stageAssets(path: string) {
  for (const file of playgroundAssets)
    cpSync('playground/' + file, path + '/' + file);
  save(path + '/mode.json', '{"live":false}\n');
  save(path + '/catalog.json', JSON.stringify({ version, profiles, tools }));
}
if (mode === 'assets') {
  stageAssets('dist/playground');
} else {
  stageAssets('website/public/playground');
  save(
    'website/public/tools.json',
    JSON.stringify(
      {
        version,
        profiles,
        tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      },
      null,
      2
    ) + '\n'
  );
  const escape = (text: string) =>
    text.replaceAll('|', '\\|').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/\s+/g, ' ');
  const code = (text: string) => String.fromCharCode(96) + text + String.fromCharCode(96);
  const counts = [specs.length, tools.length, core.length];
  for (const en of [false, true]) {
    const prefix = en ? '/en/' : '/';
    const root = 'website' + prefix;
    const releases = readFileSync(root + 'guide/releases.md', 'utf8');
    assert.equal(releases.match(/^## ([^\s]+)/m)?.[1], version, root + 'guide/releases.md must start with ' + version);
    const readme = en ? 'README_EN.md' : 'README.md';
    const text = readFileSync(readme, 'utf8');
    const start = '<!-- sdk-summary:start -->';
    const end = '<!-- sdk-summary:end -->';
    assert(text.split(start).length === 2 && text.split(end).length === 2 &&
      text.indexOf(start) < text.indexOf(end), readme + ' needs one SDK summary block');
    const current = en
      ? '**Repository version ' + version + '** · ' + specs.length + ' SDK methods · ' + tools.length +
        ' MCP tools (' + core.length + ' enabled by default) · ' + marketCount + ' built-in markets · ESM, CommonJS and TypeScript'
      : '**仓库版本 ' + version + '** · ' + specs.length + ' 个 SDK 方法 · ' + tools.length +
        ' 个 MCP 工具（默认启用 ' + core.length + ' 个） · ' + marketCount + ' 个内置市场 · 支持 ESM、CommonJS 和 TypeScript';
    save(readme, text.slice(0, text.indexOf(start) + start.length) + '\n' + current + '\n' +
      text.slice(text.indexOf(end)), true);
    for (const file of [readme, root + 'index.md', root + 'guide/start.md']) {
      assert(readFileSync(file, 'utf8').includes('](https://github.com/chengzuopeng/stock-sdk)'),
        file + ' needs a browser SDK link');
    }
    const heading = en ? '# API reference' : '# API 索引';
    const summary = en
      ? `${counts[0]} SDK methods and CLI commands · ${counts[1]} MCP tools · ${counts[2]} enabled by default`
      : `${counts[0]} 个 SDK 方法与 CLI 命令 · ${counts[1]} 个 MCP 工具 · 默认启用 ${counts[2]} 个`;
    const rows = specs.map((s) => {
      const label = en
        ? (s.toolName ?? 'raw_batch').replace(/^get_/, '').replaceAll('_', ' ')
        : escape(s.summary);
      const flags = (s.params ?? [])
        .filter((p) => p.cli !== false)
        .map((p) => '--' + p.flag + (p.required ? '*' : ''));
      const position = s.argShape.startsWith('codes')
        ? ['<codes...>']
        : (s.positional ?? []).map((p) => '<' + p.name + '>');
      return [
        code('sdk.' + s.path.join('.')),
        label,
        code([...s.path, ...position, ...flags].join(' ')),
        s.toolName ? code(s.toolName) : '—',
      ].join(' | ');
    });
    const api =
      [
        heading,
        summary,
        en
          ? 'Append a command to `stock-node-sdk`. An asterisk marks a required flag. Use `--help` for options.'
          : '将命令接在 `stock-node-sdk` 后面。星号表示必填选项，用 `--help` 查看取值。',
        en
          ? '[Quotes and bars](/en/api/quotes-kline) · [Indicators and backtesting](/en/api/analysis) · [Request controls](/en/guide/requests)'
          : '[行情与 K 线](/api/quotes-kline) · [指标、选股与回测](/api/analysis) · [请求治理](/guide/requests)',
        ['SDK | ' + (en ? 'Purpose' : '功能') + ' | CLI | MCP', '--- | --- | --- | ---', ...rows].join(
          '\n'
        ),
      ].join('\n\n') + '\n';
    save(root + 'api/index.md', api, true);
    const matrix = Object.entries(profiles).map(([name, items]) => code(name) + ' | ' + items.length);
    const toolRows = tools.map((t) => {
      const names = Object.entries(profiles)
        .filter(([p, n]) => p !== 'full' && n.includes(t.name))
        .map(([p]) => p);
      const props = Object.keys(t.inputSchema.properties).map(
        (k) => k + (t.inputSchema.required?.includes(k) ? '*' : '')
      );
      return [
        code(t.name),
        code(t.path.join('.')),
        names.join(', ') || 'full',
        props.length ? code(props.join(', ')) : '—',
      ].join(' | ');
    });
    const index =
      [
        en ? '# Tool directory' : '# 工具目录',
        summary,
        '[JSON Schema](/tools.json) · [Playground](/playground/index.html)',
        [en ? 'Profile | Tools' : '工具组 | 数量', '--- | ---', ...matrix].join('\n'),
        en
          ? 'Required inputs are marked with an asterisk. All tools are in full.'
          : '星号表示必填输入。full 包含所有工具。',
        [
          en ? 'Tool | SDK | Profiles | Inputs' : '工具 | SDK | 工具组 | 输入',
          '--- | --- | --- | ---',
          ...toolRows,
        ].join('\n'),
      ].join('\n\n') + '\n';
    save(root + 'mcp/tools.md', index, true);
    save(root + 'guide/counts.md', summary + '\n', true);
  }
  // Fixed allowlist. Never traverse local drafts or include workstation-specific files.
  const pages = [
    'guide/start',
    'guide/quality',
    'guide/requests',
    'guide/markets',
    'guide/cli',
    'mcp/index',
    'skills/catalog',
    'api/index',
    'api/quotes-kline',
    'api/analysis',
    'api/details',
    'mcp/tools',
    'guide/releases',
  ];
  const short =
    '# stock-node-sdk\n\nNode.js · CN / HK / US · MCP, CLI and TypeScript. Development build ' +
    version +
    '. Check missingSymbols before ranking and separate data time from retrieval time.\n\n' +
    pages
      .map(
        (path) =>
          '- [' +
          path +
          '](/en/' +
          path.replace(/index$/, '') +
          (path.endsWith('/index') ? '' : '.html') +
          ')'
      )
      .join('\n') +
    '\n- [MCP Schema](/tools.json)\n- [Browser SDK](https://github.com/chengzuopeng/stock-sdk)\n';
  save('website/public/llms.txt', short);
  save(
    'website/public/llms-full.txt',
    short +
      '\n' +
      ['en/', '']
        .flatMap((lang) => pages.map((p) => readFileSync('website/' + lang + p + '.md', 'utf8')))
        .join('\n\n')
  );
}
console.log(mode, version, specs.length, 'methods', core.length, 'core', tools.length, 'tools');
