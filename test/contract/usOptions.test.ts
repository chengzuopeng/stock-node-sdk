import { http, HttpResponse } from 'msw';
import { afterEach, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { dispatchMessage, NODE_MCP_TOOLS, profileTools } from '../../src/mcp';
import { server } from '../mocks/server';

const clients: StockNodeSDK[] = [];
const expiration = '2027-01-15';
const nasdaq = 'https://api.nasdaq.com/api/quote/AAPL/option-chain';
const identifier = 'AAPL270115C00200500';
const option = {
  strike: '200.50',
  drillDownURL: '/aapl--270115c00200500',
  c_Last: '$0.25',
  c_Bid: '0.00',
  c_Ask: '0.26',
  c_Volume: '0',
  c_Openinterest: '1,234',
  p_Bid: '0.00',
  p_Ask: '--',
};

function optionsResponse(...rows: Record<string, unknown>[]) {
  return HttpResponse.json({ data: { table: { rows } } });
}

function client(overseas = true) {
  const sdk = new StockNodeSDK({ overseas, retry: { maxRetries: 0 } });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  for (const sdk of clients.splice(0)) await sdk.close();
});

it('requests Nasdaq directly and retains the delayed chain with explicit nulls', async () => {
  const sdk = client();
  const requests: string[] = [];
  server.use(
    http.get(nasdaq, ({ request }) => {
      requests.push(request.url);
      return optionsResponse({ strike: null, expirygroup: 'January' }, option);
    })
  );
  const { data: rows, trace } = await sdk.withMeta(() =>
    sdk.options.usChain('AAPL', { expiration })
  );
  expect(requests).toHaveLength(1);
  expect(Object.fromEntries(new URL(requests[0]).searchParams)).toMatchObject({
    fromdate: expiration,
    todate: expiration,
  });
  expect(trace?.attempts.map((a) => a.provider)).toEqual(['nasdaq']);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    symbol: 'AAPL',
    contract: identifier,
    expiration,
    side: 'call',
    strike: 200.5,
    currency: 'USD',
    bid: 0,
    ask: 0.26,
    volume: 0,
    last: 0.25,
    openInterest: 1234,
    feedStatus: 'delayed',
    source: 'nasdaq',
    impliedVolatility: null,
    delta: null,
    gamma: null,
    theta: null,
    vega: null,
    rho: null,
    timestamp: null,
  });
  expect(rows[1]).toMatchObject({
    contract: 'AAPL270115P00200500',
    side: 'put',
    bid: 0,
    ask: null,
    last: null,
    volume: null,
    openInterest: null,
    source: 'nasdaq',
  });
});

it.each(['F', 'GE', 'AMD', 'GOOGL', 'ABCDEF'])(
  'reads the six-character Nasdaq OCC root for %s without changing the compact contract',
  async (symbol) => {
    server.use(
      http.get(nasdaq.replace('AAPL', symbol), () =>
        optionsResponse({
          ...option,
          drillDownURL: '/options/' + symbol.toLowerCase().padEnd(6, '-') + '270115c00200500',
        })
      )
    );
    const rows = await client().options.usChain(symbol, { expiration, side: 'call' });
    expect(rows.map((r) => r.contract)).toEqual([symbol + '270115C00200500']);
  }
);

it('selects the exact root, expiry, inclusive strike and side on Nasdaq', async () => {
  server.use(
    http.get(nasdaq, () =>
      optionsResponse(
        option,
        { ...option, strike: '200', drillDownURL: '/aapl--270115c00200000' },
        { ...option, strike: '205', drillDownURL: '/aapl--270115c00205000' },
        { ...option, drillDownURL: '/aapl--270122c00200500' },
        { ...option, drillDownURL: '/aapl1--270115c00200500' },
        { ...option, drillDownURL: '/msft--270115c00200500' }
      )
    )
  );
  const rows = await client().options.usChain('US:AAPL', {
    expiration,
    side: 'put',
    minStrike: 200.5,
    maxStrike: 200.5,
  });
  expect(rows.map((r) => r.contract)).toEqual(['AAPL270115P00200500']);
});

it('keeps a valid empty response distinct from duplicate or inconsistent option records', async () => {
  const sdk = client();
  server.use(http.get(nasdaq, () => optionsResponse()));
  await expect(sdk.options.usChain('AAPL', { expiration })).resolves.toEqual([]);
  server.use(http.get(nasdaq, () => optionsResponse(option, option)));
  await expect(sdk.options.usChain('AAPL', { expiration })).rejects.toThrow(
    'Duplicate option contract'
  );
  server.use(http.get(nasdaq, () => optionsResponse({ ...option, strike: '205' })));
  await expect(sdk.options.usChain('AAPL', { expiration })).rejects.toThrow(
    'Nasdaq strike mismatch'
  );
});

it.each([{ c_Ask: '-1' }, { c_Volume: '2.5' }, { c_Openinterest: '-10' }])(
  'rejects impossible option prices or contract counts %o',
  async (bad) => {
    server.use(http.get(nasdaq, () => optionsResponse({ ...option, ...bad })));
    await expect(client().options.usChain('AAPL', { expiration })).rejects.toThrow();
  }
);

it('lists only the built-in providers and rejects unavailable option fields before fetching', async () => {
  const sdk = client();
  expect(sdk.capabilities.check('quotes.us').providers).toEqual([
    'tencent',
    'sina',
    'eastmoney',
    'cnbc',
    'nasdaq',
  ]);
  expect(sdk.capabilities.check('options.usChain', { symbol: 'AAPL' }).providers).toEqual([
    'nasdaq',
  ]);
  for (const field of [
    'impliedVolatility',
    'delta',
    'gamma',
    'theta',
    'vega',
    'rho',
    'timestamp',
  ]) {
    const route = { requiredFields: [field] };
    expect(sdk.capabilities.check('options.usChain', route).available).toBe(false);
    await expect(sdk.options.usChain('AAPL', { expiration }, route)).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  }
});

it('rejects invalid parameters and honors overseas=false', async () => {
  const sdk = client();
  await expect(sdk.options.usChain('00700', { expiration })).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  await expect(
    sdk.options.usChain('AAPL', { expiration, minStrike: 202, maxStrike: 201 })
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  const local = client(false);
  expect(local.capabilities.describe('options.usChain').providers.every((r) => !r.available)).toBe(
    true
  );
  await expect(local.options.usChain('AAPL', { expiration })).rejects.toThrow();
});

it('routes the option tool from the MCP market profile and never accepts a local path from the batch tool', async () => {
  const tools = NODE_MCP_TOOLS;
  expect(profileTools('market')).toContain('get_us_option_chain');
  expect(profileTools('research')).toEqual(
    expect.arrayContaining(['get_ccass_holdings', 'get_company_disclosures'])
  );
  expect(profileTools('screening')).toContain('get_cn_history_batch');
  expect(
    tools.find((t) => t.name === 'get_cn_history_batch')?.inputSchema.properties
  ).not.toHaveProperty('tdxArchivePath');
  server.use(http.get(nasdaq, () => optionsResponse(option)));
  const response = await dispatchMessage(
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'get_us_option_chain',
        arguments: { symbol: 'AAPL', expiration, side: 'call' },
      },
    },
    {
      sdk: client(),
      tools,
      toolMap: new Map(tools.map((t) => [t.name, t])),
      prompts: [],
      promptMap: new Map(),
    }
  );
  expect(JSON.stringify(response?.result)).toContain(identifier);
});
