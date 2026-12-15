import { readFile, realpath } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { dispatchMessage, NODE_MCP_TOOLS, type DispatchContext } from './mcp';
import { StockNodeSDK } from './sdk';
import { playgroundAssets } from './playgroundAssets';

const assets = new Map<string, [string, string]>([
  ['/', ['index.html', 'text/html']],
  ['/catalog.json', ['catalog.json', 'application/json']],
]);
for (const file of playgroundAssets) {
  const mime = file.endsWith('.js')
    ? 'text/javascript'
    : file.endsWith('.css')
      ? 'text/css'
      : 'text/html';
  assets.set('/' + file, [file, mime]);
}
const json = (res: ServerResponse, status: number, value: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
};

/** One local, read-only tool endpoint. No proxy URLs, SDK options or credentials in the request. */
export async function servePlayground(root: string, port = 0, sdk = new StockNodeSDK()) {
  const ctx: DispatchContext = {
    sdk,
    quality: true,
    tools: NODE_MCP_TOOLS,
    toolMap: new Map(NODE_MCP_TOOLS.map((t) => [t.name, t])),
    prompts: [],
    promptMap: new Map(),
  };
  let host = '';
  let running = false;
  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    );
    if (!host || req.headers.host !== host) return json(res, 403, { error: 'Local requests only' });
    const url = req.url?.split('?')[0] ?? '';
    if (req.method === 'GET') {
      if (url === '/mode.json') return json(res, 200, { live: true });
      const asset = assets.get(url);
      if (!asset) return json(res, 404, { error: 'Unknown asset' });
      const bytes = await readFile(join(root, asset[0]));
      res.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' });
      return res.end(bytes);
    }
    if (req.method !== 'POST' || url !== '/run') return json(res, 404, { error: 'Unknown endpoint' });
    if (
      req.headers.origin !== 'http://' + host ||
      req.headers['x-stock-playground'] !== '1' ||
      req.headers['content-type'] !== 'application/json'
    )
      return json(res, 403, { error: 'Same-origin JSON required' });
    if (running) return json(res, 429, { error: 'A query is already running' });
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 64 * 1024) return json(res, 413, { error: 'Request too large' });
      chunks.push(chunk);
    }
    let params;
    try {
      params = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      return json(res, 400, { error: 'Invalid JSON' });
    }
    if (!ctx.toolMap.has(params?.name)) return json(res, 400, { error: 'Unknown tool' });
    if (running) return json(res, 429, { error: 'A query is already running' });
    running = true;
    try {
      const response = await dispatchMessage(
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params },
        ctx
      );
      return json(res, 200, response?.result);
    } finally {
      running = false;
    }
  }
  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) json(res, 500, { error: 'Local request failed' });
      else res.end();
    });
  });
  server.once('close', () => {
    void sdk.close();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      const addr = server.address();
      if (!addr || typeof addr === 'string') return reject(new Error('Missing local address'));
      host = '127.0.0.1:' + addr.port;
      resolve();
    });
  }).catch(async (e) => {
    await sdk.close();
    throw e;
  });
  return { server, url: 'http://' + host + '/' };
}

export async function startPlayground(argv: string[]) {
  const usage = 'stock-node-sdk playground [--port 0-65535]';
  if (['-h', '--help'].includes(argv[0])) {
    console.log(usage);
    return;
  }
  if (
    argv.length &&
    (argv.length !== 2 || argv[0] !== '--port' || !/^\d{1,5}$/.test(argv[1]) || +argv[1] > 65535)
  ) {
    throw new Error(usage);
  }
  const root = join(dirname(await realpath(process.argv[1])), 'playground');
  const { server, url } = await servePlayground(root, Number(argv[1] ?? 0));
  console.log('stock-node-sdk Playground ' + url);
  const stop = () => {
    server.close();
    server.closeIdleConnections();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
