// Exercise the tarball from a separate project. No workspace or source imports.
import { once } from 'node:events';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const temp = mkdtempSync(join(tmpdir(), 'stock-node-consumer-'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const { surface } = JSON.parse(readFileSync('test/contract/beta3.json', 'utf8'));
const run = (exe, args, input) =>
  execFileSync(exe, args, {
    cwd: temp,
    encoding: 'utf8',
    timeout: 90000,
    input,
  });
try {
  // npm 10/11 return an array. npm 12 keys the same entries by package name.
  const target = process.argv[2] ?? '.';
  const report = JSON.parse(execFileSync('npm', [
    'pack', '--ignore-scripts', '--json', '--pack-destination', temp, target,
  ]));
  const packages = Object.values(report);
  assert.equal(packages.length, 1, 'Expected exactly one stock-node-sdk package');
  const [packed] = packages;
  assert.equal(packed.name, 'stock-node-sdk');
  assert.equal(packed.version, pkg.version);
  assert.equal(packed.filename, `${pkg.name}-${pkg.version}.tgz`);
  const tarball = join(temp, packed.filename);
  if (target !== '.') {
    assert.ok(readFileSync(tarball).equals(readFileSync(target)), 'Checked tarball contents changed');
  }
  assert.ok(
    packed.files.every(({ path }) => /^(dist\/|README(?:\.md)?$|THIRD_PARTY_NOTICES\.txt$|LICENSE$|package\.json$)/.test(path))
  );
  assert.ok(packed.files.some(({ path }) => path === 'THIRD_PARTY_NOTICES.txt'));
  writeFileSync(join(temp, 'package.json'), '{"private":true,"type":"module"}');
  run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', './' + packed.filename]);
  writeFileSync(
    join(temp, 'consumer.mjs'),
    `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    const require = createRequire(import.meta.url);
    for (const [entry, keys] of Object.entries(${JSON.stringify(surface)})) {
      const spec = entry === 'index' ? 'stock-node-sdk' : 'stock-node-sdk/' + entry;
      for (const mod of [require(spec), await import(spec)]) {
        if (entry === 'index') {
          for (const name of ['TradingCalendarService', 'FundService', 'parseJsVars', 'extractJsonFromJsonp'])
            assert.equal(typeof mod[name], 'function', 'Missing ' + name);
          assert.deepEqual(mod.parseJsVars('var prices=[1,2];', ['prices']), { prices: [1, 2] });
          assert.equal(mod.extractJsonFromJsonp('cb(42)'), 42);
        }
        for (const key of keys) assert.ok(key in mod, spec + ' missing ' + key);
      }
    }
    const { StockNodeSDK, TradingCalendarService, FundService } = await import('stock-node-sdk');
    const sdk = new StockNodeSDK();
    assert.equal((await sdk.calendar.sessions({market:'US', startDate:'2026-11-27'}))[0].kind, 'half_day');
    assert.equal(await new TradingCalendarService(sdk.router).nextTradingDay('2026-12-31'), '2027-01-04');
    assert.equal(typeof new FundService(sdk.client).getFundProfile, 'function');
    await sdk.close();
  `
  );
  run(process.execPath, ['consumer.mjs']);
  // Type-check every default Playground call against the published declaration surface.
  const playground = join(temp, 'node_modules/stock-node-sdk/dist/playground');
  const { snippet } = await import(pathToFileURL(join(playground, 'forms.js')).href);
  const { defaults } = await import(pathToFileURL(join(playground, 'samples.js')).href);
  const { tools } = JSON.parse(readFileSync(join(playground, 'catalog.json'), 'utf8'));
  const calls = tools.map((tool, index) => {
    const code = snippet(tool, defaults(tool), 'ts');
    assert.match(code, /^import \{ StockNodeSDK \} from 'stock-node-sdk'/);
    return `async function example${index}() {\n${code.slice(code.indexOf('\n'))}\n}`;
  });
  const sample = [
    "import { StockNodeSDK } from 'stock-node-sdk'",
    "import { NODE_MCP_TOOLS } from 'stock-node-sdk/mcp'",
    'const sdk = new StockNodeSDK()',
    "const data = sdk.quotes.cn(['600519'])",
    'NODE_MCP_TOOLS[0].invoke(sdk, {})',
    ...calls,
    ...Object.keys(surface)
      .filter((k) => k !== 'index')
      .map((k) => "import 'stock-node-sdk/" + k + "'"),
  ].join('\n');
  // Check runnable JS/TS examples in both languages using only the packed
  // declarations. Short snippets use the shared SDK from Get started.
  const examples = [];
  for (const locale of ['', 'en/']) {
    const pages = [
      locale ? 'README_EN.md' : 'README.md',
      ...['api/details', 'api/quotes-kline', 'api/analysis', 'guide/start', 'guide/quality',
        'guide/markets', 'guide/requests'].map(page => 'website/' + locale + page + '.md'),
    ];
    for (const path of pages) {
      const page = readFileSync(path, 'utf8');
      const blocks = [...page.matchAll(/^```(?:ts|js|typescript|javascript)\n([\s\S]*?)^```$/gm)]
        .map(([, code]) => code).filter(code => !code.startsWith('export interface '));
      assert.ok(blocks.length, 'Missing code examples in ' + path);
      for (const [i, code] of blocks.entries()) {
        const file = path.replaceAll('/', '-').replace('.md', '-' + (i + 1) + '.mts');
        const setup = /\b(?:const|let) sdk\s*=/.test(code) ? '' :
          "declare const sdk: import('stock-node-sdk').StockNodeSDK;\n";
        writeFileSync(join(temp, file), setup + code);
        examples.push(file);
      }
    }
  }
  for (const ext of ['mts', 'cts']) writeFileSync(join(temp, 'consumer.' + ext), sample);
  run(process.execPath, [
    join(process.cwd(), 'node_modules/typescript/bin/tsc'),
    '--strict',
    '--noEmit',
    '--target',
    'ES2022',
    '--module',
    'NodeNext',
    '--lib',
    'ES2022',
    '--typeRoots',
    join(process.cwd(), 'node_modules/@types'),
    '--types',
    'node',
    'consumer.mts',
    'consumer.cts',
    ...examples,
  ]);
  console.log('Type-checked', examples.length, 'documentation examples and', calls.length, 'Playground forms');
  const cli = 'node_modules/stock-node-sdk/dist/cli.js';
  assert.equal(run(process.execPath, [cli, '--version']).trim().split(' ').pop(), pkg.version);
  const initialize = JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'pack-check', version: '1' } },
  });
  const { serverInfo } = JSON.parse(run(process.execPath, [cli, 'mcp'], initialize + '\n')).result;
  assert.equal(serverInfo.name, pkg.name);
  assert.equal(serverInfo.version, pkg.version);
  const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
  assert.deepEqual(JSON.parse(run(process.execPath, [cli, 'mcp'], ping + '\n')).result, {});
  const local = spawn(process.execPath, [cli, 'playground'], {
    cwd: temp,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const timer = setTimeout(() => local.kill(), 10000);
  try {
    const [line] = await Promise.race([
      once(local.stdout, 'data'),
      once(local, 'exit').then(() => {
        throw new Error('playground exited');
      }),
    ]);
    const url = String(line).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
    assert(url);
    const catalog = await (await fetch(url + 'catalog.json')).json();
    assert.equal(catalog.version, pkg.version);
    assert(catalog.tools.some((t) => t.name === 'get_quotes'));
    assert.match(await (await fetch(url)).text(), /stock-node-sdk/);
    for (const file of readdirSync(playground).filter((name) => name.endsWith('.js'))) {
      const resource = await fetch(url + file);
      assert.equal(resource.status, 200, file);
      assert.match(resource.headers.get('content-type'), /javascript/);
      await resource.arrayBuffer();
    }
  } finally {
    clearTimeout(timer);
    local.kill();
  }
  // The release job publishes these exact bytes after verification.
  if (process.env.CHECKED_TARBALL) {
    copyFileSync(tarball, process.env.CHECKED_TARBALL);
  }
  console.log('Packed ESM, CommonJS, Node types, CLI, MCP and Playground passed');
} catch (error) {
  if (error.stdout) console.error(String(error.stdout));
  throw error;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
