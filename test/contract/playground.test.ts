import { fetch } from 'undici';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { servePlayground } from '../../src/playground';

let instance: Awaited<ReturnType<typeof servePlayground>>;
beforeAll(async () => {
  instance = await servePlayground('playground');
});
afterAll(async () => {
  await new Promise<void>((resolve) => {
    instance.server.close(() => resolve());
    instance.server.closeAllConnections();
  });
});

const call = (name: string, args: object, origin?: string) =>
  fetch(instance.url + 'run', {
    method: 'POST',
    headers: {
      Origin: origin ?? new URL(instance.url).origin,
      'Content-Type': 'application/json',
      'X-Stock-Playground': '1',
    },
    body: JSON.stringify({ name, arguments: args }),
  });

it('serves only allowlisted assets on loopback and never accepts cross-site execution', async () => {
  expect(instance.server.address()).toMatchObject({ address: '127.0.0.1' });
  const page = await fetch(instance.url);
  expect(await page.text()).toContain('stock-node-sdk');
  expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  expect((await fetch(instance.url + 'docs/local/test.md')).status).toBe(404);
  expect((await fetch(instance.url + 'mode.json')).headers.get('access-control-allow-origin')).toBeNull();
  expect((await call('get_trading_sessions', {}, 'https://other.example')).status).toBe(403);
  expect((await call('unknown', {})).status).toBe(400);
  expect((await call('search', { keyword: 'a'.repeat(65536) })).status).toBe(413);
});

it('runs a real SDK method offline and validates arguments through the MCP schema', async () => {
  const response = await call('get_trading_sessions', { market: 'US', startDate: '2026-11-27' });
  const result = (await response.json()) as { content: { text: string }[] };
  expect(JSON.parse(result.content[0].text)).toMatchObject({
    data: [{ kind: 'half_day' }],
    meta: { sources: ['nyse'] },
  });
  const bad = await call('get_trading_sessions', { market: 'US', startDate: 123 });
  expect(await bad.json()).toMatchObject({ isError: true, _meta: { code: 'INVALID_ARGUMENT' } });
});
