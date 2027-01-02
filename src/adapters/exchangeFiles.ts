import { UpstreamError } from '../core';
import { valid } from '../research/common';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type {
  SecurityMasterEntry,
  SecurityMasterOptions,
  SecurityStatus,
  CnEquityExchange,
} from '../dataTypes';
import type { SourceAdapter } from '../router';
import { inferAShareExchange } from '../symbols';
import { isoDate } from '../dateRange';
import { str, type Raw } from './research';

const suffix = { SSE: 'SH', SZSE: 'SZ', BSE: 'BJ' };

export function mainland(value: unknown) {
  const input = String(value ?? '').trim();
  valid(/^\d{1,6}$/.test(input), 'Invalid security code');
  const code = input.padStart(6, '0');
  valid(
    /^(?:[03468]\d{5}|92\d{4})$/.test(code) && code !== '000000',
    'Invalid mainland security code'
  );
  const exchange = inferAShareExchange(code) as CnEquityExchange;
  return { code, exchange, symbol: code + '.' + suffix[exchange] };
}

// The SZSE listing directory is OOXML. CSI still publishes BIFF workbooks.
export async function sheet(
  client: NodeHttpClient,
  url: string,
  provider: 'exchanges' | 'csindex' | 'cnindex'
) {
  const raw = await client.get<ArrayBuffer>(url, {
    provider,
    responseType: 'arraybuffer',
    hostFallback: false,
  });
  const bytes = new Uint8Array(raw);
  valid(
    bytes.length < 8 * 1024 * 1024 &&
      ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)),
    'Invalid exchange workbook'
  );
  const { read, utils } = await import('@e965/xlsx');
  const maxRows = provider === 'cnindex' ? 120000 : 10000;
  const book = read(bytes, {
    type: 'array',
    sheets: 0,
    cellHTML: false,
    cellFormula: false,
    sheetRows: maxRows + 1,
    dateNF: 'yyyy-mm-dd',
  });
  const table = book.Sheets[book.SheetNames[0]];
  valid(table?.['!ref'] && !table['!fullref'], 'Missing or truncated exchange sheet');
  const range = utils.decode_range(table['!ref']);
  valid(
    range.e.c < (provider === 'cnindex' ? 16 : 128) && range.e.r < maxRows,
    'Unexpected exchange sheet dimensions'
  );
  return utils.sheet_to_json<string[]>(table, {
    header: 1,
    blankrows: false,
    raw: false,
    defval: '',
    dateNF: 'yyyy-mm-dd',
  });
}

// A date may be an Excel formatted cell or an unpadded text value.
export function exchangeDate(value: unknown) {
  const text = str(value) ?? '';
  const short = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?: 00:00:00)?$/.exec(text);
  return isoDate(
    short ? [short[1], short[2].padStart(2, '0'), short[3].padStart(2, '0')].join('-') : text
  );
}

function entry(
  exchange: CnEquityExchange,
  status: SecurityStatus,
  code: unknown,
  name: unknown,
  start: unknown,
  end?: unknown,
  board?: unknown
): SecurityMasterEntry {
  const id = mainland(code);
  const listDate = exchangeDate(start);
  const delistDate = exchangeDate(end);
  valid(
    id.exchange === exchange &&
      str(name) &&
      listDate &&
      (status !== 'delisted' || (delistDate && delistDate >= listDate)),
    'Invalid exchange listing'
  );
  return {
    ...id,
    name: str(name)!,
    board: str(board) ?? null,
    currency: 'CNY',
    listDate,
    delistDate,
    status,
    source: 'exchanges',
  };
}

async function shanghai(client: NodeHttpClient, status: SecurityStatus, board: string) {
  const rows: SecurityMasterEntry[] = [];
  const delisted = status === 'delisted';
  const base = 'https://query.sse.com.cn/' + (delisted ? '' : 'sseQuery/') + 'commonQuery.do?';
  for (let page = 1; page <= 100; page++) {
    const params = new URLSearchParams({
      sqlId: 'COMMON_SSE_CP_GPJCTPZ_GPLB_GP_L',
      isPagination: 'true',
      type: 'inParams',
      STOCK_TYPE: board,
      COMPANY_STATUS: delisted ? '3' : '2,4,5,7,8',
      'pageHelp.pageSize': '500',
      'pageHelp.pageNo': String(page),
      'pageHelp.beginPage': String(page),
      'pageHelp.endPage': String(page),
      'pageHelp.cacheSize': '1',
    });
    const data = await client.get<{
      result: Raw[];
      pageHelp?: { pageCount?: number; total?: number };
    }>(base + params, {
      provider: 'exchanges',
      hostFallback: false,
      responseType: 'json',
      headers: { Referer: 'https://www.sse.com.cn/assortment/stock/list/share/' },
    });
    valid(Array.isArray(data?.result), 'Invalid Shanghai directory');
    for (const r of data.result) {
      rows.push(
        entry(
          'SSE',
          status,
          r.A_STOCK_CODE || r.COMPANY_CODE,
          r.SEC_NAME_CN || r.COMPANY_ABBR,
          r.LIST_DATE,
          delisted ? r.DELIST_DATE : null,
          board === '8' ? '科创板' : '主板'
        )
      );
    }
    const count = Number(data.pageHelp?.pageCount);
    const total = Number(data.pageHelp?.total);
    if (
      Number.isSafeInteger(count)
        ? page >= count
        : Number.isSafeInteger(total)
          ? rows.length >= total
          : data.result.length < 500
    ) {
      valid(
        (!Number.isSafeInteger(total) || total === rows.length) && (delisted || rows.length),
        'Incomplete Shanghai directory'
      );
      return rows;
    }
  }
  throw new UpstreamError('Shanghai directory exceeded page limit');
}

async function shenzhen(client: NodeHttpClient, status: SecurityStatus) {
  const listed = status === 'listed';
  const params = new URLSearchParams({
    SHOWTYPE: 'xlsx',
    CATALOGID: listed ? '1110' : '1793_ssgs',
    TABKEY: status === 'delisted' ? 'tab2' : 'tab1',
  });
  const [header, ...rows] = await sheet(
    client,
    'https://www.szse.cn/api/report/ShowReport?' + params,
    'exchanges'
  );
  const cols = header?.map((v) => v.replace(/\s/g, ''));
  const code = cols?.indexOf(listed ? 'A股代码' : '证券代码');
  const name = cols?.indexOf(listed ? 'A股简称' : '证券简称');
  const start = cols?.indexOf(listed ? 'A股上市日期' : '上市日期');
  const end = cols?.indexOf('终止上市日期');
  valid(
    code >= 0 &&
      name >= 0 &&
      start >= 0 &&
      (status !== 'delisted' || end >= 0) &&
      (!listed || rows.length),
    'Invalid Shenzhen directory'
  );
  return rows.map((r) =>
    entry('SZSE', status, r[code], r[name], r[start], r[end], r[cols.indexOf('板块')])
  );
}

async function beijing(client: NodeHttpClient) {
  const entries: SecurityMasterEntry[] = [];
  for (let page = 0; page < 100; page++) {
    const body = new URLSearchParams({
      page: String(page),
      typejb: 'T',
      'xxfcbj[]': '2',
      xxzqdm: '',
      sortfield: 'xxzqdm',
      sorttype: 'asc',
    });
    const raw = await client.post<string>('https://www.bse.cn/nqxxController/nqxxCnzq.do', body, {
      provider: 'exchanges',
      headers: { Referer: 'https://www.bse.cn/nq/listedcompany.html' },
    });
    const match = /^\s*(?:\w*\()?\s*(\[[\s\S]*\])\s*\)?;?\s*$/.exec(raw);
    valid(match, 'Invalid Beijing response');
    const [data] = JSON.parse(match[1]);
    valid(
      Array.isArray(data?.content) &&
        data.content.length &&
        Number.isSafeInteger(data.totalPages) &&
        data.totalPages > 0,
      'Invalid Beijing directory'
    );
    for (const r of data.content)
      entries.push(entry('BSE', 'listed', r.xxzqdm, r.xxzqjc, r.fxssrq));
    if (page + 1 === data.totalPages) {
      valid(
        data.totalElements == null || Number(data.totalElements) === entries.length,
        'Incomplete Beijing directory'
      );
      return entries;
    }
  }
  throw new UpstreamError('Beijing directory exceeded page limit');
}

// A single directory uses multiple official hosts. Unsupported status/venue pairs
// must not be answered with a different listing universe.
export function directoryAdapter(
  client: NodeHttpClient
): SourceAdapter<SecurityMasterOptions, SecurityMasterEntry[]> {
  return {
    id: 'exchanges:reference.securities',
    provider: 'exchanges',
    capability: 'reference.securities',
    priority: 10,
    providedFields: new Set(['symbol', 'exchange', 'listDate', 'delistDate', 'status']),
    supports: (q) =>
      !(q.exchange === 'BSE' && q.status && q.status !== 'listed') &&
      !(q.exchange === 'SSE' && q.status === 'suspended'),
    async fetch({ status, exchange, activeOn }) {
      const rows: SecurityMasterEntry[] = [];
      for (const state of status ? [status] : (['listed', 'delisted', 'suspended'] as const)) {
        if ((!exchange || exchange === 'SSE') && state !== 'suspended') {
          for (const board of ['1', '8']) rows.push(...(await shanghai(client, state, board)));
        }
        if (!exchange || exchange === 'SZSE') rows.push(...(await shenzhen(client, state)));
        if ((!exchange || exchange === 'BSE') && state === 'listed')
          rows.push(...(await beijing(client)));
      }
      const result = rows.filter(
        (r) => !activeOn || (r.listDate! <= activeOn && (!r.delistDate || r.delistDate > activeOn))
      );
      valid(
        new Set(result.map((r) => r.symbol)).size === result.length,
        'Duplicate exchange listing'
      );
      return result.sort((a, b) => a.symbol.localeCompare(b.symbol));
    },
  };
}
