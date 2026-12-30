import { RequestClient } from '../../src/core';
import { StockNodeSDK } from '../../src/sdk';
import * as indicators from '../../src/indicators';
import { calcSignals } from '../../src/signals';
import * as symbols from '../../src/symbols';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fetchEastmoneyF10 } from '../../src/providers/eastmoney/f10';
import type { HistoryKline } from '../../src/types';

export const local = {
  SDK: StockNodeSDK,
  indicators,
  calcSignals,
  symbols,
  RequestClient,
  fetchEastmoneyF10,
};

// No live data, credentials or clock-dependent assertions. Both implementations
// receive the very same upstream payloads, including an incomplete F10 report.
const stock = { SECUCODE: '600519.SH', SECURITY_CODE: '600519' };
export async function fixture(input: string | URL | Request): Promise<Response> {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  const page = (row: object) =>
    Response.json({
      success: true,
      code: 0,
      result: { count: 1, pages: 1, data: [row] },
    });
  switch (url.searchParams.get('reportName')) {
    case 'RPT_F10_CORETHEME_BOARDTYPE':
      return page({
        ...stock,
        SECURITY_NAME_ABBR: '样本',
        BOARD_NAME: '消费',
        BOARD_TYPE: '概念',
        IS_PRECISE: '1',
        BOARD_CODE: '12',
        BOARD_RANK: '2',
        SELECTED_BOARD_REASON: '主营消费品',
      });
    case 'RPTA_APP_IPOAPPLY':
      return page({
        ...stock,
        SECURITY_NAME: '样本',
        TRADE_MARKET: '上海证券交易所',
        LISTING_DATE: '2001-08-27',
      });
    case 'RPT_F10_EH_EQUITY':
      return page({
        ...stock,
        END_DATE: '2025-01-10 00:00:00',
        TOTAL_SHARES: '1234',
        LIMITED_SHARES: 0,
      });
  }
  if (url.pathname.endsWith('/concept.html')) {
    return new Response(
      '<table class="gnContent"><tbody><tr><td>1</td><td class="gnName" clid="885001">Demo</td><td>Reason</td></tr><tr class="extend_content"><td></td></tr></tbody></table>'
    );
  }
  if (url.pathname.endsWith('/getAllCurrentList')) {
    return Response.json({ code: 0, data: [{ sc: 'SH600519', rk: 1 }] });
  }
  const rank = { order: '1', name: '样本', rise_and_fall: '0.35', rate: '100' };
  if (url.pathname.endsWith('/plate')) {
    return Response.json({ status_code: 0, data: { plate_list: [{ ...rank, code: '885001' }] } });
  }
  if (url.pathname.endsWith('/stock')) {
    return Response.json({
      status_code: 0,
      data: { stock_list: [{ ...rank, code: '600519', analyse: '说明' }] },
    });
  }
  throw new Error('Unexpected fixture request: ' + url.pathname);
}

export async function observe(api: typeof local) {
  const { calcCCI, calcBIAS, calcRSI, addIndicators } = api.indicators;
  const bars = Array.from({ length: 120 }, (_, i) => ({
    timestamp: i,
    close: Number((0.6 + Math.sin(i / 7) * 0.02 + Math.sin(i / 2) * 0.006).toFixed(3)),
  })) as HistoryKline[];
  const crosses = [0, 3, 10].map((decimals) =>
    api
      .calcSignals(addIndicators(bars, { macd: { decimals } }), { macd: true })
      .map((s) => [s.index, s.type])
  );
  const indices = ['100.DJIA', '100.SPX', '100.NDX'].map((secid) => {
    const s = api.symbols.normalizeSymbol(secid);
    return [s.market, s.assetType, s.code, api.symbols.toEastmoneySecid(s)];
  });
  const client = new api.RequestClient({
    fetchImpl: async () =>
      Response.json({ code: 0, result: { count: 3, pages: 2, data: [stock] } }),
  });
  const incomplete = await api.fetchEastmoneyF10(client, { reportName: 'sample' }).then(
    (rows) => rows.length,
    (error) => error.code
  );
  const sdk = new api.SDK({ fetchImpl: fixture, retry: { maxRetries: 0 } });
  try {
    return {
      indices,
      crosses,
      rsi: calcRSI(Array(15).fill(10), { periods: [6] }).at(-1),
      cci: calcCCI(Array(14).fill({ high: 10.1, low: 10.1, close: 10.1 })).at(-1),
      bias: calcBIAS([0.6, 0.601], { periods: [2] }).at(-1),
      incomplete,
      boards: await sdk.board.byStock(['600519', 'sh600519']),
      precise: await sdk.board.concept.byStock(['600519']),
      ths: await sdk.board.concept.byStock(['600519'], { conceptSource: 'ths' }),
      capital: await sdk.reference.shareCapital('600519', { startDate: '20250110' }),
      dates: await sdk.reference.listingDates({ symbol: '600519' }),
      popularity: await sdk.sentiment.popularity({ includeQuotes: false }),
      hotStocks: await sdk.sentiment.hotStocks({ includeAnalysis: true }),
      hotBoards: await sdk.sentiment.hotBoards({ type: 'industry' }),
    };
  } finally {
    await sdk.close?.();
  }
}

export const contract = (data: unknown) =>
  JSON.parse(
    JSON.stringify(data, (key, value) =>
      ['desc', 'summary', 'description', 'mcpDesc'].includes(key) ? undefined : value
    )
  );

export const researchPaths = [
  'board.byStock',
  'board.concept.byStock',
  'reference.shareCapital',
  'reference.listingDates',
  'sentiment.popularity',
  'sentiment.hotStocks',
  'sentiment.hotBoards',
];

// Only recognize a stock-sdk source tree. A stale packages/ directory is not sufficient.
export function stockSdkSource(root: string) {
  for (const subdir of ['src', 'packages/core/src']) {
    const source = resolve(root, subdir);
    if (existsSync(resolve(source, 'spec/methods.ts'))) return source;
  }
  throw new Error('No stock-sdk method spec under src or packages/core/src in ' + root);
}
