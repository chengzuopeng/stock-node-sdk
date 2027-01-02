import { HttpError, toFiniteNumberOrNull } from '../core';
import { isoDate } from '../dateRange';
import type { IndexWeight, IndexWeightsOptions } from '../dataTypes';
import { localDate, valid, check } from '../research/common';
import type { IndexChange, IndexSnapshot } from '../research/types';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { exchangeDate, mainland, sheet } from './exchangeFiles';
import { adapter } from './research';
import { publicTables } from './publicTables';
import { csvCells } from './csv';
import { historicalSp500, sp500Start } from './sp500History';

const sizes = new Map([
  ['000300', 300],
  ['000510', 500],
  ['000688', 50],
  ['000905', 500],
]);
const sp = 'US:SPDJI:SPX';
const csv =
  'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv';
const history = 'https://en.wikipedia.org/wiki/List_of_S%26P_500_companies';

async function csi(
  client: NodeHttpClient,
  code: string,
  weighted: boolean
): Promise<IndexSnapshot> {
  const indexId = 'CN:CSI:' + code;
  const suffix = weighted ? 'closeweight' : 'cons';
  const url =
    'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/' +
    suffix +
    '/' +
    code +
    suffix +
    '.xls';
  const [header, ...data] = await sheet(client, url, 'csindex');
  const expectedCount = sizes.get(code);
  valid(
    data.length === expectedCount && header.length >= (weighted ? 10 : 9),
    'Incomplete CSI snapshot'
  );
  const snapshotDate = exchangeDate(data[0][0]);
  valid(snapshotDate && snapshotDate <= localDate('Asia/Shanghai'), 'Invalid CSI file date');
  const members = data.map((r) => {
    valid(
      exchangeDate(r[0]) === snapshotDate && r[1].padStart(6, '0') === code,
      'Mixed CSI snapshot'
    );
    const stock = mainland(r[4]);
    const weight = weighted ? toFiniteNumberOrNull(r[9]?.trim().replace(/%$/, '')) : null;
    valid(!weighted || (weight !== null && weight >= 0), 'Invalid CSI weight');
    return {
      security: {
        market: 'CN',
        assetType: 'stock' as const,
        exchange: stock.exchange,
        code: stock.code,
      },
      nativeSecurityId: stock.symbol,
      weightPct: weight,
      weightDate: weighted ? snapshotDate : null,
    };
  });
  valid(
    new Set(members.map((m) => m.nativeSecurityId)).size === expectedCount,
    'Duplicate CSI member'
  );
  if (weighted)
    valid(
      Math.abs(members.reduce((n, m) => n + m.weightPct!, 0) - 100) <= 0.5,
      'Invalid CSI weight total'
    );
  return {
    indexId,
    snapshotDate,
    expectedCount,
    complete: true,
    members,
    url,
    nativeId: code + ':' + snapshotDate,
    totalWeightPct: weighted ? 100 : undefined,
  };
}

// SZSE component history is distributed as one dated workbook, not a sequence
// of daily files. Keep real file dates and validate each returned group.
const cniId = 'CN:CNI:399001';
async function shenzhenIndex(client: NodeHttpClient, startDate: string, endDate: string) {
  const url = 'https://www.cnindex.com.cn/sample-detail/download-history?indexcode=399001';
  const [header, ...data] = await sheet(client, url, 'cnindex');
  const d = header?.indexOf('日期'),
    c = header?.indexOf('样本代码'),
    w = header?.findIndex((s) => /^权重[（(]%[）)]$/.test(s.trim()));
  valid(d >= 0 && c >= 0 && w >= 0 && data.length, 'Missing SZSE component history');
  const groups = new Map<string, IndexSnapshot>();
  for (const r of data) {
    const date = exchangeDate(r[d]);
    valid(date, 'Invalid SZSE snapshot date');
    if (date < startDate || date > endDate) continue;
    const stock = mainland(r[c]);
    const weight = toFiniteNumberOrNull(r[w]?.trim().replace(/%$/, ''));
    valid(stock.exchange === 'SZSE' && weight !== null && weight >= 0, 'Invalid SZSE component');
    const snapshot: IndexSnapshot = groups.get(date) ?? {
      indexId: cniId,
      snapshotDate: date,
      nativeId: cniId + ':' + date,
      expectedCount: date < '2015-05-20' ? 40 : 500,
      totalWeightPct: 100,
      members: [],
      complete: false,
      url,
    };
    snapshot.members.push({
      nativeSecurityId: stock.symbol,
      security: { market: 'CN', exchange: 'SZSE', code: stock.code, assetType: 'stock' },
      weightDate: date,
      weightPct: weight,
    });
    groups.set(date, snapshot);
  }
  for (const s of groups.values()) {
    valid(
      s.members.length === s.expectedCount &&
        new Set(s.members.map((m) => m.nativeSecurityId)).size === s.expectedCount,
      'Incomplete SZSE component history'
    );
    valid(
      Math.abs(s.members.reduce((n, m) => n + m.weightPct!, 0) - 100) <= 0.5,
      'Invalid SZSE weight total'
    );
    s.complete = true;
  }
  check(groups.size, 'No published SZSE weight file in the requested interval', 'unsupported');
  return [...groups.values()].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
}

async function membersUS(client: NodeHttpClient): Promise<IndexSnapshot> {
  const raw = await client.get<string>(csv, { provider: 'sp500', hostFallback: false });
  const [first, ...lines] = raw.trim().split(/\r?\n/);
  const header = csvCells(first),
    ticker = header.indexOf('Symbol'),
    cik = header.indexOf('CIK'),
    added = header.indexOf('Date added');
  valid(ticker >= 0 && cik >= 0 && added >= 0, 'Unexpected S&P 500 columns');
  const issuers = new Set<string>();
  const members = lines.map((line) => {
    const cells = csvCells(line),
      code = cells[ticker];
    valid(
      cells.length === header.length && /^[A-Z][A-Z0-9.-]*$/.test(code) && /^\d+$/.test(cells[cik]),
      'Invalid S&P member'
    );
    issuers.add(cells[cik]);
    return {
      security: { code, exchange: 'US', market: 'US', assetType: 'stock' as const },
      nativeSecurityId: code,
      weightPct: null,
      includedOn: isoDate(cells[added]) ?? undefined,
    };
  });
  valid(
    issuers.size === 500 && new Set(members.map((m) => m.nativeSecurityId)).size === members.length,
    'Incomplete S&P 500 membership'
  );
  return {
    indexId: sp,
    nativeId: 'constituents.csv',
    url: csv,
    snapshotDate: localDate('America/New_York'),
    members,
    complete: true,
  };
}

// The public change table contains *selected* effective changes. Publication
// times are unavailable, so it cannot answer as-of requests.
async function changesUS(client: NodeHttpClient) {
  const raw = await client.get<string>(history, { provider: 'wikipedia', hostFallback: false });
  const table = publicTables(raw).find((t) => t.id === 'changes');
  valid(
    table && table.rows.length > 2 && table.rows[0].join(' ').includes('Added'),
    'Missing S&P change history'
  );
  const rows: IndexChange[] = [];
  for (const [when, add, , remove, , reason] of table.rows.slice(2)) {
    const stamp = Date.parse(when + ' UTC');
    const added = /^[A-Z][A-Z0-9.-]*$/.test(add) ? [add] : [];
    const removed = /^[A-Z][A-Z0-9.-]*$/.test(remove) ? [remove] : [];
    if (!Number.isFinite(stamp) || !(added.length || removed.length)) continue;
    const effectiveDate = new Date(stamp).toISOString().slice(0, 10);
    rows.push({
      indexId: sp,
      added,
      removed,
      effectiveDate,
      reason,
      url: history + '#changes',
      nativeId: [effectiveDate, add, remove].join(':'),
    });
  }
  valid(rows.length, 'Unrecognized S&P change history');
  return Object.assign(rows, { sourceTruncated: true });
}

export function publicIndices(client: NodeHttpClient) {
  const weights: SourceAdapter<{ index: string; options: IndexWeightsOptions }, IndexWeight[]> = {
    id: 'csindex:reference.indexWeights',
    capability: 'reference.indexWeights',
    provider: 'csindex',
    priority: 10,
    providedFields: new Set(['symbol', 'tradeDate', 'weight']),
    supports: ({ index }) => sizes.has(index.slice(0, 6)) && /^\d{6}\.(SH|CSI)$/.test(index),
    async fetch({ index, options }) {
      const snap = await csi(client, index.slice(0, 6), true);
      check(
        snap.snapshotDate >= options.startDate && snap.snapshotDate <= options.endDate,
        'Only the published CSI snapshot for ' + snap.snapshotDate + ' is available',
        'unsupported'
      );
      return snap.members.map((m) => ({
        index,
        symbol: m.nativeSecurityId,
        tradeDate: snap.snapshotDate,
        weight: m.weightPct!,
        source: 'csindex',
      }));
    },
  };
  const szWeights: typeof weights = {
    ...weights,
    id: 'cnindex:reference.indexWeights',
    provider: 'cnindex',
    supports: ({ index }) => index === '399001.SZ',
    async fetch({ index, options }) {
      const snapshots = await shenzhenIndex(client, options.startDate, options.endDate);
      return snapshots.flatMap((s) =>
        s.members.map((m) => ({
          index,
          symbol: m.nativeSecurityId,
          tradeDate: s.snapshotDate,
          weight: m.weightPct!,
          source: 'cnindex',
        }))
      );
    },
  };
  return [
    weights,
    szWeights,
    adapter<IndexSnapshot>(
      'cnindex',
      'indices.constituents',
      ['security', 'weightPct'],
      (q) => q.market === 'CN' && q.indexId === cniId && !q.asOf,
      (q) => shenzhenIndex(client, q.startDate!, q.endDate!)
    ),
    adapter<IndexSnapshot>(
      'csindex',
      'indices.constituents',
      ['security', 'weightPct'],
      (q) =>
        q.market === 'CN' &&
        q.indexId?.startsWith('CN:CSI:') === true &&
        sizes.has(q.indexId.slice(7)) &&
        !q.asOf &&
        q.mode !== 'observed',
      async (q) => {
        const code = q.indexId!.split(':')[2];
        if (q.weights === 'omit') return [await csi(client, code, false)];
        try {
          const snapshot = await csi(client, code, true);
          if (
            q.weights === 'required' ||
            (snapshot.snapshotDate >= q.startDate! && snapshot.snapshotDate <= q.endDate!)
          )
            return [snapshot];
        } catch (error) {
          // A missing publication can be covered by the membership list.
          // Never hide a corrupt workbook, cancellation or a required weight.
          if (q.weights !== 'optional' || !(error instanceof HttpError && error.status === 404))
            throw error;
        }
        return [await csi(client, code, false)];
      }
    ),
    adapter<IndexSnapshot>(
      'sp500',
      'indices.constituents',
      ['security'],
      (q) =>
        q.market === 'US' &&
        q.indexId === sp &&
        (!q.on || q.on >= sp500Start) &&
        (q.mode !== 'observed' || !q.startDate || q.startDate >= sp500Start) &&
        !q.asOf &&
        q.weights !== 'required',
      async (q) =>
        q.on || q.mode === 'observed' ? historicalSp500(client, q) : [await membersUS(client)]
    ),
    adapter<IndexChange>(
      'wikipedia',
      'indices.changes',
      ['added', 'removed', 'effectiveDate'],
      (q) => q.market === 'US' && q.indexId === sp && !q.asOf && q.mode !== 'observed',
      () => changesUS(client)
    ),
  ];
}
