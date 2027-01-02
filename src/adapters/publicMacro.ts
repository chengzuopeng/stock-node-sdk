import { SaxesParser } from 'saxes';
import { addDays, todayInTz, MARKET_TZ, toFiniteNumberOrNull } from '../core';
import type { MacroObservation, MacroSeriesOptions } from '../dataTypes';
import { isoDate } from '../dateRange';
import { check, valid } from '../research/common';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const rates = { SOFR: 'secured/sofr', EFFR: 'unsecured/effr' } as const;
const labor = { UNRATE: 'LNS14000000', CPIAUCSL: 'CUSR0000SA0', PAYEMS: 'CES0000000001' } as const;
const yields = {
  DGS1MO: 'BC_1MONTH',
  DGS2MO: 'BC_2MONTH',
  DGS3MO: 'BC_3MONTH',
  DGS4MO: 'BC_4MONTH',
  DGS6MO: 'BC_6MONTH',
  DGS1: 'BC_1YEAR',
  DGS2: 'BC_2YEAR',
  DGS3: 'BC_3YEAR',
  DGS5: 'BC_5YEAR',
  DGS7: 'BC_7YEAR',
  DGS10: 'BC_10YEAR',
  DGS20: 'BC_20YEAR',
  DGS30: 'BC_30YEAR',
} as const;
type Query = { series: string; options: MacroSeriesOptions };
type Point = { date: string; value: number | null };
type Window = { startDate: string; endDate: string };

function point(date: unknown, value: unknown): Point {
  const d = isoDate(date);
  const n =
    typeof value === 'number' || typeof value === 'string' ? toFiniteNumberOrNull(value) : null;
  valid(
    d && (n !== null || value === null || value === '-' || value === '.'),
    'Invalid macro observation'
  );
  return { date: d, value: n };
}

async function overnight(client: NodeHttpClient, series: keyof typeof rates, dates: Window) {
  const url =
    'https://markets.newyorkfed.org/api/rates/' +
    rates[series] +
    '/search.json?' +
    new URLSearchParams(dates);
  const body = await client.get<{
    refRates: { type: string; effectiveDate: string; percentRate: number }[];
  }>(url, { provider: 'nyfed', responseType: 'json', hostFallback: false });
  valid(Array.isArray(body?.refRates), 'Missing Federal Reserve Bank of New York rates');
  return body.refRates.map((r) => {
    valid(r.type === series, 'Unexpected overnight rate');
    return point(r.effectiveDate, r.percentRate);
  });
}

async function employment(client: NodeHttpClient, series: keyof typeof labor, dates: Window) {
  const id = labor[series];
  type Data = {
    status: string;
    Results: {
      series: { seriesID: string; data: { year: string; period: string; value: string }[] }[];
    };
  };
  const body = await client.post<Data>(
    'https://api.bls.gov/publicAPI/v1/timeseries/data/',
    {
      seriesid: [id],
      startyear: dates.startDate.slice(0, 4),
      endyear: dates.endDate.slice(0, 4),
    },
    { provider: 'bls', responseType: 'json', hostFallback: false }
  );
  const row = body?.Results?.series?.[0];
  valid(
    body?.status === 'REQUEST_SUCCEEDED' && row?.seriesID === id && Array.isArray(row.data),
    'Invalid BLS series'
  );
  return row.data
    .filter((r) => r.period !== 'M13')
    .map((r) => {
      valid(/^M(0[1-9]|1[02])$/.test(r.period), 'Unexpected BLS period');
      return point(r.year + '-' + r.period.slice(1) + '-01', r.value);
    });
}

// Fiscal Service publishes one Atom feed per calendar year. Do not resolve DTDs.
async function treasury(client: NodeHttpClient, series: keyof typeof yields, dates: Window) {
  const result: Point[] = [];
  for (
    let year = Number(dates.startDate.slice(0, 4));
    year <= Number(dates.endDate.slice(0, 4));
    year++
  ) {
    const url =
      'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=' +
      year;
    const xml = await client.get<string>(url, { provider: 'treasury', hostFallback: false });
    const parser = new SaxesParser({ xmlns: true });
    let feed = false,
      row: Record<string, string> | undefined,
      value = '';
    parser.on('doctype', () => valid(false, 'Unexpected DTD'));
    parser.on('opentag', (tag) => {
      if (tag.local === 'feed') feed = true;
      if (tag.local === 'properties') row = {};
      value = '';
    });
    parser.on('text', (text) => {
      value += text;
    });
    parser.on('closetag', (tag) => {
      if (!row) return;
      if (tag.local === 'properties') {
        valid(
          row.NEW_DATE?.startsWith(year + '-') && Object.hasOwn(row, yields[series]),
          'Invalid Treasury entry'
        );
        result.push(point(row.NEW_DATE.slice(0, 10), row[yields[series]] || null));
        row = undefined;
      } else if (tag.local === 'NEW_DATE' || tag.local === yields[series])
        row[tag.local] = value.trim();
    });
    parser.write(xml).close();
    valid(feed, 'Expected Treasury Atom feed');
  }
  return result;
}

export function publicMacro(client: NodeHttpClient) {
  function source<T extends string>(
    provider: string,
    keys: Record<T, string>,
    read: (client: NodeHttpClient, key: T, dates: Window) => Promise<Point[]>
  ): SourceAdapter<Query, MacroObservation[]> {
    return {
      id: provider + ':macro.series',
      capability: 'macro.series',
      provider,
      priority: 10,
      providedFields: new Set(['date', 'value']),
      supports: ({ series, options }) => !options.asOf && Object.hasOwn(keys, series),
      async fetch({ series, options }) {
        const endDate = options.endDate ?? todayInTz(MARKET_TZ.US);
        const startDate = options.startDate ?? addDays(endDate, -365);
        check(
          startDate <= endDate && Number(endDate.slice(0, 4)) - Number(startDate.slice(0, 4)) < 10,
          'Request up to ten calendar years per macro query'
        );
        const rows = await read(client, series as T, { startDate, endDate });
        const seen = new Set<string>();
        return rows
          .filter((r) => r.date >= startDate && r.date <= endDate)
          .map((r) => {
            valid(!seen.has(r.date), 'Duplicate macro observation');
            seen.add(r.date);
            return { ...r, source: provider, series, vintageStart: null, vintageEnd: null };
          })
          .sort((a, b) => a.date.localeCompare(b.date));
      },
    };
  }
  return [
    source('nyfed', rates, overnight),
    source('bls', labor, employment),
    source('treasury', yields, treasury),
  ];
}
