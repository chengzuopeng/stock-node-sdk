import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { chromium } from 'playwright';

const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({ executablePath, headless: true });
const child = spawn(process.execPath, ['dist/cli.js', 'playground', '--port', '0'], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
const timeout = setTimeout(() => child.kill(), 90000);
try {
  const [line] = await once(child.stdout, 'data');
  const url = String(line).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
  assert(url);
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(20000);
  const errors = [],
    external = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.route('**/*', (route) => {
    const uri = new URL(route.request().url());
    if (uri.origin === new URL(url).origin) return route.continue();
    if (
      uri.origin === 'http://docs.test' &&
      uri.pathname.startsWith('/playground/') &&
      route.request().method() === 'GET'
    ) {
      const file = 'website/.vitepress/dist' + uri.pathname;
      if (existsSync(file)) return route.fulfill({ path: file });
    }
    external.push(uri.toString());
    return route.abort();
  });

  const localCalls = [];
  page.on('request', (req) => {
    if (req.method() === 'POST') localCalls.push(req.url());
  });
  const tools = JSON.parse(readFileSync('website/public/tools.json', 'utf8')).tools;
  const docs = 'http://docs.test/playground/index.html';
  const text = (id) => page.locator('#' + id).textContent();
  const json = async (id) => JSON.parse(await text(id));
  const choose = (name) => page.click('[data-tool="' + name + '"]');
  await page.goto(docs);
  await page.waitForSelector('.plot .candle');
  assert.equal(await page.locator('#tools button').count(), tools.length);
  assert.equal(await page.locator('.candle').count(), 66);
  assert.match(await text('code'), /sdk.kline.history/);
  const daily = await json('data');
  const displayClose = (bar) => bar.close.toLocaleString('en-US', { minimumFractionDigits: 2 });
  assert.equal(await page.locator('.ohlc b').last().textContent(), displayClose(daily.at(-1)));
  assert.equal(
    (await text('code')).split('\n').length,
    (await page.locator('#code').getAttribute('data-lines')).split('\n').length
  );
  await page.locator('.plot svg').press('ArrowLeft');
  assert.equal(await page.locator('.ohlc b').last().textContent(), displayClose(daily.at(-2)));
  assert.match(await page.locator('.plot-tip').innerText(), /2025-09-29/);
  await page.locator('.ma5').click();
  assert.equal(await page.locator('.ma5').getAttribute('aria-pressed'), 'false');
  await page.locator('.chart-switch button').last().click();
  assert.equal(await page.locator('.candle').count(), 0);
  await page.click('#expand');
  assert(await page.locator('.response.expanded').count());
  await page.keyboard.press('Escape');
  await page.click('[data-view="table"]');
  await page.locator('#table th button').first().click();
  await page.locator('#table th button').first().click();
  assert.equal(await page.locator('#table td').first().textContent(), '2025-09-30');
  assert.equal(
    await page.locator('#table tbody tr').first().locator('td').nth(5).textContent(),
    displayClose(daily.at(-1))
  );
  await page.locator('#table .paging button').last().click();
  assert.match(await page.locator('#table .paging').innerText(), /26–50/);
  await page.click('[data-view="json"]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-data')]);
  assert.match(download.suggestedFilename(), /get_kline_history.demo.json/);
  assert.deepEqual(JSON.parse(readFileSync(await download.path(), 'utf8')), await json('data'));

  await page.locator('#presets button').last().click();
  assert.equal((await json('data'))[0].currency, 'USD');
  await page.selectOption('[name=period]', JSON.stringify('monthly'));
  await page.selectOption('[name=adjust]', JSON.stringify(''));
  assert.equal(await text('data'), '');
  await page.click('#run');
  assert.equal((await json('data')).length, 3);
  await page.click('[data-tab=cli]');
  assert.match(await text('code'), /--adjust='none'/);
  await page.fill('[name=startDate]', '2025-10-01');
  assert.match(await text('validation'), /开始日期/);
  assert(await page.isDisabled('#copy'));
  await page.click('#reset');
  await page.fill('[name=symbol]', '000001');
  await page.click('#run');
  assert.match(await text('state'), /没有匹配/);
  assert.equal(await text('data'), '');
  await page.click('#install');
  assert.match(await text('guide-body'), /stock-node-sdk playground/);
  await page.keyboard.press('Escape');

  await page.goto(docs + '?tool=get_quotes');
  await page.click('[data-view=table]');
  const columns = await page
    .locator('#table th button')
    .evaluateAll((buttons) => buttons.map((b) => b.title));
  assert.deepEqual(columns.slice(0, 6), [
    'market',
    'code',
    'name',
    'price',
    'changePercent',
    'currency',
  ]);
  await page.click('#diagnostic');
  assert.deepEqual((await json('meta')).missingSymbols, ['US:AAPL']);
  assert.match(await text('diagnostics'), /TIMEOUT/);
  await page.fill('[name=codes]', 'US:MSFT, HK:00700');
  await page.click('[data-tab=cli]');
  assert.match(await text('code'), /quotes get 'US:MSFT' 'HK:00700'/);
  await page.click('[data-tab=mcp]');
  assert.equal((await json('code')).params.arguments.codes[0], 'US:MSFT');
  await page.click('.extra summary');
  await page.fill('[name=maxAge]', '0');
  await page.selectOption('[name=allowStale]', 'false');
  const args = (await json('code')).params.arguments;
  assert.equal(args.maxAge, 0);
  assert.equal(args.allowStale, false);
  await page.click('#locale');
  assert.deepEqual((await json('code')).params.arguments, args);
  assert.match(await text('notice'), /Simulated/);
  await page.click('#theme');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.click('#locale');
  await page.selectOption('#profile', 'screening');
  await page.fill('#search', 'screen_stocks');
  await choose('screen_stocks');
  assert.equal((await json('code')).params.name, 'screen_stocks');
  await page.fill('[name=limit]', '1');
  await page.click('#run');
  await page.click('#next');
  assert.equal((await json('data')).coverage.page, 2);
  assert.equal((await json('code')).params.arguments.page, 2);
  await page.click('#star');
  await page.click('#saved');
  await page.reload();
  await page.click('#saved');
  assert.equal(await page.locator('#tools button').count(), 1);
  await page.click('#saved');
  await page.click('#recipes');
  assert.equal(await page.locator('.recipe').count(), 6);
  assert.equal(await page.locator('.recipe .illustration').count(), 6);
  await page.locator('.recipe').nth(1).click();
  await page.locator('#steps button').nth(2).click();
  await page.selectOption('.metric', 'netIncome');
  assert.match(await page.locator('.price-row').innerText(), /935/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value) => {
          window.copied = value;
        },
      },
    });
  });
  await page.click('#steps .copy-steps');
  const steps = (await page.evaluate(() => window.copied)).split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(
    steps.map((c) => c.id),
    [1, 2, 3]
  );
  assert.deepEqual(
    steps.map((c) => c.params.name),
    ['get_company_profile', 'get_financial_summary', 'get_financial_metrics']
  );
  await page.click('#steps .icon-btn');
  await page.click('[data-tab=mcp]');
  // Visit every generated form, including the tools with no static response.
  const audited = await page.evaluate(() => {
    const names = Array.from(document.querySelectorAll('[data-tool]'), (n) => n.dataset.tool);
    return names.map((name) => {
      document.querySelector('[data-tool="' + name + '"]').click();
      const call = JSON.parse(document.getElementById('code').textContent);
      if (call.params.name !== name) throw Error('Mismatched snippet ' + name);
      const state = document.getElementById('state');
      return { name, fixture: state.hidden, unavailable: state.textContent.includes('代码示例') };
    });
  });
  assert.deepEqual(audited.map((item) => item.name).sort(), tools.map((tool) => tool.name).sort());
  assert(audited.every((item) => item.fixture || item.unavailable));
  const sampled = audited.filter((item) => item.fixture).map((item) => item.name);
  assert.equal(sampled.length, 31);
  for (const name of [
    'get_stock_boards', 'get_stock_concepts', 'get_listing_dates', 'get_share_capital',
    'get_stock_popularity', 'get_hot_stocks', 'get_hot_boards',
  ]) assert(sampled.includes(name), name);
  await page.selectOption('#profile', 'samples');
  assert.equal(await page.locator('#tools button').count(), sampled.length);
  await page.selectOption('#profile', 'full');
  await page.fill('#search', 'kline.withIndicators');
  await choose('get_kline_with_indicators');
  await page.click('#run');
  assert(await page.locator('#code').evaluate((node) => document.activeElement === node));
  await page.fill('[name=indicators]', '{bad JSON');
  assert(await page.isVisible('#validation'));
  await page.fill('[name=indicators]', '{"ma":[5,10]}');
  await page.click('[data-tab=cli]');
  assert.match(await text('code'), /--ma='5,10'/);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.click('#menu');
  await page.fill('#search', '历史 K 线');
  await choose('get_kline_history');
  await page.waitForSelector('.candle');
  assert.equal(await page.locator('#params-toggle').getAttribute('aria-expanded'), 'false');
  assert(await page.isHidden('#fields'));
  assert.match(await text('params-brief'), /600519.*日线.*前复权/);
  await page.click('#params-toggle');
  assert(await page.isVisible('#fields'));
  await page.selectOption('[name=period]', JSON.stringify('monthly'));
  await page.click('#run');
  assert(await page.isHidden('#fields'));
  assert.match(await text('params-brief'), /月线/);
  assert.equal((await json('data')).length, 3);
  await page.click('#params-toggle');
  await page.click('#reset');
  await page.click('#params-toggle');
  for (const lang of ['zh-CN', 'en']) {
    if (lang === 'en') await page.click('#locale');
    for (const width of [320, 375, 390, 760, 768, 961, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 812 });
      // ResizeObserver updates the SVG asynchronously after the viewport changes.
      await page.waitForFunction(() => {
        const plot = document.querySelector('.plot');
        const svg = plot?.querySelector('svg');
        return svg && svg.width.baseVal.value === plot.clientWidth &&
          svg.height.baseVal.value === plot.clientHeight;
      });
      const overflow = await page.evaluate(() =>
        [
          'html',
          'header.top',
          '.response .panel-head',
          '.legend',
          '.chart',
          '.request .panel-head',
          '.side-foot',
        ].filter((selector) => {
          const element = document.querySelector(selector);
          return (
            element.scrollWidth > element.clientWidth + 1 ||
            (selector !== 'html' && element.scrollHeight > element.clientHeight + 1)
          );
        })
      );
      assert.deepEqual(overflow, [], lang + ' overflow at ' + width);
    }
  }
  assert.deepEqual(localCalls, []);
  await page.setViewportSize({ width: 1360, height: 900 });

  // The actual loopback process must remain idle until an explicit query.
  await page.goto(url + '?tool=get_trading_sessions');
  await page.waitForSelector('#run:enabled');
  assert.match(await text('stats'), /模拟预览/);
  assert.deepEqual(localCalls, []);
  await page.click('#run');
  await page.waitForSelector('#run:enabled');
  assert.equal((await json('data'))[0].kind, 'half_day');
  assert.match(await text('meta'), /nyse/);
  assert.doesNotMatch(await text('stats'), /模拟/);
  assert.deepEqual(localCalls, [url + 'run']);
  await page.goto(url + '?tool=list_indices');
  await page.click('#run');
  await page.waitForSelector('#run:enabled');
  assert((await json('data')).items.length > 0);

  // Deterministic provider responses exercise cursor handling, errors and stale requests.
  const queries = [];
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(url + 'run', async (route) => {
    const body = route.request().postDataJSON();
    queries.push(body);
    if (queries.length === 3)
      return route.fulfill({
        json: {
          isError: true,
          content: [{ text: 'Unsupported query' }],
          _meta: {
            code: 'UNSUPPORTED',
            reason: 'unsupported',
            details: { routeAttempts: [{ provider: 'demo-provider', status: 'failed' }] },
          },
        },
      });
    if (queries.length === 4) await gate;
    const data = {
      items: queries.length === 1 ? [{ name: 'Demo index' }] : [],
      nextPageToken: queries.length === 1 ? 'second' : null,
    };
    const meta = { sources: ['demo-provider'], truncated: true };
    return route.fulfill({ json: { content: [{ text: JSON.stringify({ data, meta }) }], _meta: meta } });
  });
  await page.click('#run');
  await page.click('#next');
  await page.waitForSelector('#run:enabled');
  assert.equal(queries[1].arguments.pageToken, 'second');
  assert.match(await text('visual'), /没有数据|过大/);
  assert.match(await text('status'), /截断/);
  await page.click('#run');
  await page.waitForSelector('#run:enabled');
  assert.match(await text('visual'), /Unsupported query/);
  await page.click('#diagnostic');
  assert.match(await text('diagnostics'), /暂不支持/);
  assert.match(await text('diagnostics'), /demo-provider/);
  await page.click('#run');
  await page.waitForSelector('#run:disabled');
  await choose('get_kline_history');
  release();
  await page.waitForSelector('#run:enabled');
  assert.equal(queries.length, 4);
  assert.equal((await json('data'))[0].code, '600519');
  assert.match(await text('stats'), /模拟预览/);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log(
    'All ' + tools.length + ' forms, ' + sampled.length + ' demos, charts, mobile, loopback, paging and error states passed'
  );
} finally {
  clearTimeout(timeout);
  child.kill('SIGTERM');
  await browser.close();
}
