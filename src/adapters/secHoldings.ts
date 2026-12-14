import { SaxesParser } from 'saxes';
import { UpstreamError } from '../core';
import { isoDate } from '../dateRange';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { valid } from '../research/common';
import type { HoldingFiling, HoldingPosition, ResearchInput } from '../research/types';
import { adapter, secGet } from './research';

type Columns = Record<string, string[]>;
const accession = /^\d{10}-\d{2}-\d{6}$/;
const filename = /^[a-zA-Z0-9_-]+\.xml$/i;
const secFile = /^US:SEC:(\d{10}):(\d{10}-\d{2}-\d{6}):([\w-]+\.xml)$/i;
type Fields = Record<string, string>;
/** EDGAR XML contains only text fields. No markup evaluation or external DTDs. */
function xml(text: string, table: boolean) {
  valid(
    typeof text === 'string' && text.length <= 32 * 1024 * 1024,
    'Invalid or excessive SEC document'
  );
  const rows: Fields[] = [],
    root: Fields = Object.create(null);
  let row: Fields | undefined,
    depth = 0,
    buffer = '';
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => {
    throw new UpstreamError('DOCTYPE is not allowed');
  });
  parser.on('opentag', (tag) => {
    const key = tag.local.toLowerCase();
    valid(++depth <= 40, 'SEC XML depth exceeded');
    if (depth === 1) {
      valid(key === (table ? 'informationtable' : 'edgarsubmission'), 'Unexpected SEC XML root');
      valid(
        !tag.uri ||
          (table
            ? /^https?:\/\/www\.sec\.gov\/edgar\/document\/thirteenf(?:iler)?\/informationtable$/i
            : /^https?:\/\/www\.sec\.gov\/edgar\/(?:thirteenffiler|document\/thirteenfiler)$/i
          ).test(tag.uri),
        'Unexpected SEC XML namespace'
      );
    }
    if (key === 'infotable') row = Object.create(null);
    buffer = '';
  });
  parser.on('text', (v) => {
    buffer += v;
  });
  parser.on('closetag', (tag) => {
    const k = tag.local.toLowerCase(),
      s = buffer.trim();
    if (s) (row ?? root)[k] ??= s;
    if (k === 'infotable' && row) {
      rows.push(row);
      row = undefined;
    }
    buffer = '';
    depth--;
  });
  try {
    parser.write(text).close();
  } catch {
    throw new UpstreamError('Malformed SEC 13F XML');
  }
  return { root, rows };
}
function docDate(s: string) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  return m ? isoDate(m[3] + '-' + m[1] + '-' + m[2]) : isoDate(s);
}
function location(id: string) {
  const parts = secFile.exec(id);
  valid(parts && filename.test(parts[3]), 'Invalid SEC filing ID');
  const [, cik, acc, primary] = parts;
  return {
    cik,
    acc,
    primary,
    base: 'https://www.sec.gov/Archives/edgar/data/' + Number(cik) + '/' + acc.replaceAll('-', '') + '/',
  };
}
const options = { provider: 'sec', hostFallback: false } as const;
async function cover(client: NodeHttpClient, id: string) {
  const { base, primary, cik } = location(id);
  const { root } = xml(
    await client.get<string>(base + primary, { ...options, responseType: 'text' }),
    false
  );
  valid(
    /^13F-HR(\/A)?$/.test(root.submissiontype) && root.cik?.padStart(10, '0') === cik,
    'SEC filing identity mismatch'
  );
  return root;
}
async function filings(client: NodeHttpClient, q: ResearchInput) {
  const cik = q.holderId!.split(':')[2];
  const data = await secGet<{
    cik: string;
    filings: { recent: Columns; files?: { name: string; filingFrom: string; filingTo: string }[] };
  }>(client, 'submissions/CIK' + cik + '.json');
  valid(
    data && String(data.cik).padStart(10, '0') === cik && Array.isArray(data.filings?.recent?.form),
    'Invalid manager submissions'
  );
  const pages = [data.filings.recent],
    result = new Map<string, HoldingFiling>();
  for (const f of data.filings.files ?? []) {
    if (f.filingFrom > q.endDate! || f.filingTo < q.startDate!) continue;
    valid(/^CIK\d{10}-submissions-\d+\.json$/.test(f.name), 'Invalid SEC submissions page');
    pages.push(await secGet(client, 'submissions/' + f.name));
  }
  for (const page of pages)
    for (const [i, form] of page.form.entries()) {
      const periodEnd = isoDate(page.reportDate[i]),
        d = isoDate(page.filingDate[i]),
        acc = page.accessionNumber[i],
        // Submissions can point at an EDGAR XSL rendering. Parse the original
        // XML from the accession directory, never an arbitrary nested path.
        primary = page.primaryDocument[i]?.replace(/^xslForm13F_X\d{2}\//i, '');
      if (
        !/^13F-(HR|NT)(\/A)?$/.test(form) ||
        !d ||
        d < q.startDate! ||
        d > q.endDate! ||
        !periodEnd ||
        (q.periodEnd && periodEnd !== q.periodEnd)
      )
        continue;
      valid(accession.test(acc) && primary && filename.test(primary), 'Invalid SEC accession');
      const filingId = ['US', 'SEC', cik, acc, primary].join(':'),
        { base } = location(filingId);
      const r: HoldingFiling = {
        holderId: q.holderId!,
        holderType: 'manager',
        form,
        periodEnd,
        filingId,
        nativeId: acc,
        publishedDate: d,
        sourceTimezone: 'America/New_York',
        scope: form.startsWith('13F-NT') ? 'notice' : '13F',
        url: base + primary,
        version: 0,
      };
      if (form === '13F-HR/A') {
        const h = await cover(client, filingId);
        valid(
          docDate(h.reportcalendarorquarter ?? h.periodofreport) === periodEnd,
          'Amendment period mismatch'
        );
        r.version = Number(h.amendmentno) || undefined;
        r.amendment =
          h.amendmenttype === 'RESTATEMENT'
            ? 'restatement'
            : h.amendmenttype === 'NEW HOLDINGS'
              ? 'additional'
              : 'unknown';
      }
      result.set(acc, r);
    }
  return [...result.values()];
}
function exact(raw: string, multiplier = 1n) {
  valid(/^\d+$/.test(raw) && raw.length < 30, 'Invalid 13F quantity or value');
  const value = BigInt(raw) * multiplier;
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
}
async function positions(client: NodeHttpClient, id: string) {
  const { base, primary, acc } = location(id);
  const header = await cover(client, id);
  const directory = await client.get<{ directory: { item: Array<{ name: string }> } }>(
    base + 'index.json',
    { ...options, responseType: 'json' }
  );
  const files = directory?.directory?.item?.filter((f) => filename.test(f.name) && f.name !== primary);
  valid(files?.length === 1, 'Information table unavailable or ambiguous');
  const url = base + files[0].name;
  const { rows } = xml(await client.get<string>(url, { ...options, responseType: 'text' }), true);
  valid(rows.length === Number(header.tableentrytotal), 'Incomplete 13F table');
  // Legacy 01 and modern 02 schemas differ in the units of the value column.
  const unit = /^X02\d\d$/.test(header.schemaversion)
    ? 'USD'
    : /^X01\d\d$/.test(header.schemaversion)
      ? 'USD_thousands'
      : 'unknown';
  let sum = 0n;
  const records = rows.map((r, i): HoldingPosition => {
    valid(
      r.cusip && r.titleofclass && ['SH', 'PRN'].includes(r.sshprnamttype),
      'Missing 13F security or quantity unit'
    );
    const amount = exact(r.value, unit === 'USD_thousands' ? 1000n : 1n);
    sum += BigInt(r.value);
    return {
      filingId: id,
      security: null,
      nativeSecurityId: r.cusip,
      name: r.nameofissuer,
      securityClass: r.titleofclass,
      quantity: exact(r.sshprnamt),
      quantityUnit: r.sshprnamttype,
      rawValue: r.value,
      valueUnit: unit,
      marketValue: unit === 'unknown' ? null : amount,
      currency: 'USD',
      direction: r.putcall,
      discretion: r.investmentdiscretion,
      otherManager: r.othermanager,
      weightPct: null,
      weightBasis: null,
      mappingStatus: 'unmapped',
      line: i + 1,
      nativeId: acc,
      url,
      periodEnd: docDate(header.reportcalendarorquarter ?? header.periodofreport) ?? undefined,
      confidential: header.isconfidentialomitted === 'true',
    };
  });
  if (header.tablevaluetotal)
    valid(
      /^\d+$/.test(header.tablevaluetotal) && BigInt(header.tablevaluetotal) === sum,
      '13F value total mismatch'
    );
  return records;
}
export const secHoldings = (client: NodeHttpClient) => [
  adapter(
    'sec',
    'holdings.filings',
    ['filingId', 'periodEnd', 'form'],
    (q) => q.market === 'US' && /^US:CIK:\d{10}$/.test(q.holderId ?? ''),
    (q) => filings(client, q)
  ),
  adapter(
    'sec',
    'holdings.positions',
    ['quantity', 'marketValue', 'securityClass'],
    (q) => q.market === 'US' && secFile.test(q.filingId ?? ''),
    (q) => positions(client, q.filingId!)
  ),
];
