import { Parser } from 'htmlparser2';
import type { CcassOptions, CcassPosition } from '../dataTypes';
import { valid } from '../research/common';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const url = 'https://www3.hkexnews.hk/sdw/search/searchsdw.aspx';
type Query = CcassOptions & { symbol: string; market?: string };
type Holding = Pick<CcassPosition, 'participantId' | 'participantName' | 'shares' | 'percent'>;
const columns = [
  'col-participant-id',
  'col-participant-name',
  'col-shareholding',
  'col-shareholding-percent',
];

function parsePage(html: string) {
  valid(typeof html === 'string' && html.length < 12_000_000, 'Invalid CCASS page');
  const inputs = new Map<string, string>();
  const rows: Holding[] = [];
  const seen = new Set<string>();
  let cells: string[] = [],
    column = -1,
    body = false;
  // Only read the four data cells. Ignore mobile labels and participant addresses.
  new Parser({
    onopentag(tag, a) {
      if (tag === 'input' && a.name) inputs.set(a.name, a.value ?? '');
      if (tag === 'tr') cells = [];
      const classes = (a.class ?? '').split(/\s+/);
      if (tag === 'td') column = columns.findIndex((c) => classes.includes(c));
      if (tag === 'div' && column >= 0 && classes.includes('mobile-list-body')) {
        body = true;
        cells[column] = '';
      }
    },
    ontext(s) {
      if (body && column >= 0) cells[column] += s;
    },
    onclosetag(tag) {
      if (tag === 'div') body = false;
      if (tag === 'td') {
        column = -1;
        body = false;
      }
      if (tag !== 'tr' || !cells.length) return;
      const [id, name, raw, pct] = cells.map((cell) => cell.replace(/\s+/g, ' ').trim());
      valid(
        id !== undefined &&
          name &&
          raw &&
          pct !== undefined &&
          /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw),
        'Invalid CCASS participant'
      );
      const shares = Number(raw.replaceAll(',', ''));
      const percent = /^\d+(?:\.\d+)?%$/.test(pct) ? Number(pct.slice(0, -1)) : null;
      valid(
        Number.isSafeInteger(shares) && (percent ?? 0) <= 100 && (!id || !seen.has(id)),
        'Inconsistent CCASS holding'
      );
      if (id) seen.add(id);
      rows.push({ participantId: id || null, participantName: name, shares, percent });
      cells = [];
    },
  }).end(html);
  return { inputs, rows };
}

async function snapshot(client: NodeHttpClient, code: string, date: string) {
  const options = {
    provider: 'hkexnews' as const,
    hostFallback: false,
    responseType: 'text' as const,
  };
  const { inputs } = parsePage(await client.get<string>(url, options));
  const day = date.replaceAll('-', '/');
  const form = new URLSearchParams({
    __EVENTTARGET: 'btnSearch',
    __EVENTARGUMENT: '',
    sortBy: 'shareholding',
    sortDirection: 'desc',
    txtStockCode: code,
    txtShareholdingDate: day,
    txtParticipantID: '',
    txtParticipantName: '',
    txtStockName: '',
    txtSelPartID: '',
  });
  valid(inputs.get('__VIEWSTATE'), 'Missing HKEX search form');
  for (const k of [
    '__VIEWSTATE',
    '__VIEWSTATEGENERATOR',
    '__EVENTVALIDATION',
    'today',
    'originalShareholdingDate',
  ]) {
    if (inputs.has(k)) form.set(k, inputs.get(k)!);
  }
  const result = parsePage(
    await client.post<string>(url, form, { ...options, headers: { Referer: url } })
  );
  valid(
    result.inputs.get('txtStockCode') === code && result.inputs.get('txtShareholdingDate') === day,
    'HKEX returned a different stock or holding date'
  );
  valid(result.rows.length, 'No CCASS participant table for requested date');
  return result.rows;
}

export function ccass(client: NodeHttpClient): SourceAdapter<Query, CcassPosition[]> {
  return {
    id: 'hkexnews:holdings.ccass',
    provider: 'hkexnews',
    capability: 'holdings.ccass',
    priority: 10,
    providedFields: new Set([
      'code',
      'date',
      'participantId',
      'participantName',
      'shares',
      'percent',
      'compareDate',
      'previousShares',
      'changeShares',
      'source',
    ]),
    supports: (q) => (!q.market || q.market === 'HK') && /^\d{5}$/.test(q.symbol),
    async fetch({ symbol: code, date, compareDate, participantId }) {
      const current = await snapshot(client, code, date);
      const previous = compareDate ? await snapshot(client, code, compareDate) : [];
      const prior = new Map(
        previous.filter((r) => r.participantId).map((r) => [r.participantId, r])
      );
      const rows: CcassPosition[] = [];
      function add(row: Holding, previousShares: number | null) {
        if (participantId && participantId !== row.participantId) return;
        rows.push({
          ...row,
          code,
          date,
          compareDate: compareDate ?? null,
          previousShares,
          changeShares:
            row.shares !== null && previousShares !== null ? row.shares - previousShares : null,
          source: 'hkexnews',
        });
      }
      for (const row of current) {
        add(row, prior.get(row.participantId)?.shares ?? null);
        prior.delete(row.participantId);
      }
      for (const row of prior.values()) add({ ...row, shares: null, percent: null }, row.shares);
      return rows;
    },
  };
}
