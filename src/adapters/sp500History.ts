import { csvCells } from './csv';
import { isoDate } from '../dateRange';
import { check, valid } from '../research/common';
import type { IndexSnapshot, ResearchInput } from '../research/types';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

export const sp500Start = '1996-01-02';
const url =
  'https://raw.githubusercontent.com/fja05680/sp500/master/S%26P%20500%20Ticker%20Intervals.csv';

type Change = { add: string[]; remove: string[] };

function parseIntervals(csv: string) {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  valid(
    header === 'ticker,company,start_date,end_date' && rows.length <= 20000,
    'Unexpected S&P 500 interval file'
  );
  const changes = new Map<string, Change>();
  function entry(day: string) {
    let event = changes.get(day);
    if (!event) {
      event = { add: [], remove: [] };
      changes.set(day, event);
    }
    return event;
  }
  for (const line of rows) {
    const cells = csvCells(line);
    const [ticker, company, start, end] = cells;
    valid(
      cells.length === 4 &&
        company &&
        /^[A-Z][A-Z0-9.-]*$/.test(ticker) &&
        isoDate(start) === start &&
        start >= sp500Start &&
        (!end || (isoDate(end) === end && end > start)),
      'Invalid S&P 500 interval'
    );
    entry(start).add.push(ticker);
    if (end) entry(end).remove.push(ticker);
  }
  const dates = [...changes.keys()].sort();
  valid(dates[0] === sp500Start && dates.length > 1, 'Missing initial S&P 500 membership');
  return { dates, changes };
}

// These are effective intervals, with no evidence of announcement time. Do not
// expose future exit dates or project the last open interval past the file.
export async function historicalSp500(client: NodeHttpClient, q: ResearchInput) {
  const { dates, changes } = parseIntervals(
    await client.get<string>(url, {
      provider: 'sp500',
      hostFallback: false,
    })
  );
  const last = dates.at(-1)!;
  const observed = q.mode === 'observed';
  const end = q.endDate! > last && q.match === 'previous' ? last : q.endDate!;
  const start = observed ? q.startDate! : end;
  check(
    start >= sp500Start && end <= last && end >= q.startDate!,
    'S&P 500 membership history covers ' + sp500Start + ' through ' + last,
    'unsupported'
  );
  const requested = new Set([start, end]);
  if (observed) for (const date of dates) if (date > start && date < end) requested.add(date);

  const active = new Map<string, string>();
  const snapshots: IndexSnapshot[] = [];
  for (const day of [...new Set([...dates, ...requested])].sort()) {
    const changesToday = changes.get(day);
    if (changesToday) {
      // End dates are exclusive. A symbol may be re-used by a later issuer.
      for (const code of changesToday.remove) valid(active.delete(code), 'Unmatched S&P 500 exit');
      for (const code of changesToday.add) {
        valid(!active.has(code), 'Overlapping S&P 500 intervals');
        active.set(code, day);
      }
      // Temporary vacancies and separate share classes make the count vary.
      valid(
        day === sp500Start ? active.size === 500 : active.size >= 498 && active.size <= 510,
        'Incomplete S&P 500 interval history'
      );
    }
    if (!requested.has(day)) continue;
    snapshots.push({
      indexId: q.indexId!,
      snapshotDate: day,
      nativeId: 'ticker-intervals:' + day,
      url,
      complete: true,
      members: [...active.keys()].sort().map((code) => ({
        security: { code, market: 'US', exchange: 'US', assetType: 'stock' as const },
        nativeSecurityId: code,
        includedOn: active.get(code) === sp500Start ? undefined : active.get(code),
        weightPct: null,
      })),
    });
  }
  return snapshots;
}
