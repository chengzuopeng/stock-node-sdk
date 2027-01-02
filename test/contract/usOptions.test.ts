import { http, HttpResponse } from 'msw';
import { afterEach, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { dispatchMessage, NODE_MCP_TOOLS, profileTools } from '../../src/mcp';
import { server } from '../mocks/server';

const clients: StockNodeSDK[] = [];
const expiration = '2027-01-15';
const cboe = 'https://cdn.cboe.com/api/global/delayed_quotes/';
const chain = cboe + 'options/AAPL.json';
const nasdaq = 'https://api.nasdaq.com/api/quote/AAPL/option-chain';
const last_trade_time = '2026-07-01T15:30:20';
const identifier = 'AAPL270115C00200500';
const option = {
  option: identifier,
  last_trade_price: 0.25,
  bid: 0,
  ask: 0.26,
  volume: 0,
  open_interest: 100,
  iv: 0.2,
  delta: 0.4,
  gamma: 0.02,
  theta: -0.01,
  last_trade_time,
};

function client(overseas = true) {
  const sdk = new StockNodeSDK({ overseas, retry: { maxRetries: 0 } });
  clients.push(sdk);
  return sdk;
}
afterEach(async () => {
  for (const sdk of clients.splice(0)) await sdk.close();
});

it('retains delayed status and original time through both quote entry points', async () => {
  server.use(
    http.get(cboe + 'quotes/AAPL.json', () =>
      HttpResponse.json({
        data: {
          symbol: 'AAPL',
          current_price: 200.5,
          price_change: -0.5,
          volume: 1200,
          open: 202,
          high: 204,
          low: 199,
          last_trade_time,
        },
      })
    )
  );
  const sdk = client();
  const [quote] = await sdk.quotes.us(['AAPL'], { source: 'cboe' });
  expect(quote).toMatchObject({
    source: 'cboe',
    price: 200.5,
    prevClose: 201,
    change: -0.5,
    feedStatus: 'delayed',
    timestamp: Date.parse('2026-07-01T19:30:20Z'),
  });
  const result = await sdk.quotes.get(['US:AAPL'], {
    source: 'cboe',
    fields: ['amount', 'high', 'low'],
  });
  expect(result.quotes[0]).toMatchObject({
    feedStatus: 'delayed',
    amount: null,
    high: 204,
    low: 199,
  });
});

it('selects exact OCC roots, expiry, strike and side and preserves zero and missing metrics', async () => {
  server.use(
    http.get(chain, () =>
      HttpResponse.json({
        data: {
          symbol: 'AAPL',
          options: [
            option,
            { option: 'AAPL270115P00200500' },
            { option: 'AAPL270115C00200000' },
            { option: 'AAPL270122C00200500' },
            { option: 'AAPL1270115C00200500' },
            { option: 'MSFT270115C00200500' },
          ],
        },
      })
    )
  );
  const rows = await client().options.usChain('US:AAPL', {
    expiration,
    minStrike: 200.5,
    maxStrike: 200.5,
    side: 'call',
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    symbol: 'AAPL',
    contract: identifier,
    expiration,
    side: 'call',
    strike: 200.5,
    bid: 0,
    volume: 0,
    last: 0.25,
    openInterest: 100,
    impliedVolatility: 0.2,
    delta: 0.4,
    theta: -0.01,
    rho: null,
    timestamp: Date.parse('2026-07-01T19:30:20Z'),
    feedStatus: 'delayed',
    source: 'cboe',
  });
});

it.each([503, 200])(
  'falls back to Nasdaq after Cboe status %s without mixing expiries',
  async (status) => {
    let requestUrl = '';
    server.use(
      http.get(chain, () => HttpResponse.json({ data: { options: [] } }, { status })),
      http.get(nasdaq, ({ request }) => {
        requestUrl = request.url;
        return HttpResponse.json({
          data: {
            table: {
              rows: [
                { strike: null, expirygroup: 'January' },
                {
                  strike: '200.50',
                  drillDownURL: '/aapl--270115c00200500',
                  c_Last: '$0.25',
                  c_Openinterest: '1,234',
                  p_Bid: '0.00',
                  p_Ask: '--',
                },
                { strike: '200.50', drillDownURL: '/aapl--270122c00200500', p_Last: '1' },
              ],
            },
          },
        });
      })
    );
    const rows = await client().options.usChain('AAPL', { expiration });
    expect(Object.fromEntries(new URL(requestUrl).searchParams)).toMatchObject({
      fromdate: expiration,
      todate: expiration,
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      contract: identifier,
      last: 0.25,
      openInterest: 1234,
      impliedVolatility: null,
      delta: null,
      source: 'nasdaq',
    });
    expect(rows[1]).toMatchObject({
      contract: 'AAPL270115P00200500',
      bid: 0,
      ask: null,
      timestamp: null,
      side: 'put',
    });
  }
);

it('rejects invalid parameters, reports provider limitations and honors overseas=false', async () => {
  const sdk = client();
  await expect(sdk.options.usChain('00700', { expiration })).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  await expect(
    sdk.options.usChain('AAPL', { expiration, minStrike: 202, maxStrike: 201 })
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  expect(
    sdk.capabilities
      .describe('options.usChain', { symbol: 'AAPL', requiredFields: ['delta'] })
      .providers.filter((r) => r.available)
      .map((r) => r.provider)
  ).toEqual(['cboe']);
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
  server.use(http.get(chain, () => HttpResponse.json({ data: { options: [option] } })));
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
