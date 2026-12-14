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
const timeout = setTimeout(() => child.kill(), 45000);
try {
  const [line] = await once(child.stdout, 'data');
  const url = String(line).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
  assert(url);
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.setDefaultTimeout(6000);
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
  const tools = JSON.parse(readFileSync('website/public/tools.json', 'utf8')).tools;
  await page.goto('http://docs.test/playground/index.html');
  await page.locator('#run:enabled').waitFor();
  assert.equal(await page.locator('#tools button').count(), tools.length);
  await page.click('#diagnostic');
  assert.match(await page.locator('#meta').innerText(), /US:AAPL/);
  await page.fill('[name=codes]', 'US:MSFT, HK:00700');
  await page.click('[data-tab=cli]');
  assert.match(await page.locator('#code').innerText(), /quotes get 'US:MSFT' 'HK:00700'/);
  await page.click('[data-tab=mcp]');
  assert.equal(JSON.parse(await page.locator('#code').innerText()).params.arguments.codes[0], 'US:MSFT');
  await page.selectOption('#profile', 'screening');
  await page.fill('#search', 'screen_stocks');
  await page.locator('#tools button').first().click();
  assert.equal(await page.locator('#name').innerText(), 'screen_stocks');
  await page.click('#locale');
  assert.match(await page.locator('#notice').innerText(), /Fixtures/);
  await page.setViewportSize({ width: 375, height: 812 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  await page.goto(url + '?tool=get_trading_sessions');
  await page.locator('#run:enabled').click();
  await page.locator('#data').filter({ hasText: 'half_day' }).waitFor();
  assert.match(await page.locator('#meta').textContent(), /nyse/);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('Static fixtures, tool selection, mobile layout and loopback execution passed');
} finally {
  clearTimeout(timeout);
  child.kill('SIGTERM');
  await browser.close();
}
