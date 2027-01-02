import { csvCells } from './csv';
import { toFiniteNumberOrNull, UpstreamError } from '../core';
import type { SourceAdapter } from '../router';
import type { FxRate, FxRatesOptions } from '../dataTypes';
import { isoDate } from '../dateRange';
import { valid } from '../research/common';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const ECB_BASE = 'https://data-api.ecb.europa.eu/service/data/EXR';

async function fetchEcbCurrency(
  client: NodeHttpClient,
  code: string,
  options: FxRatesOptions
): Promise<Map<string, number>> {
  const params = new URLSearchParams({
    startPeriod: options.startDate,
    endPeriod: options.endDate,
    format: 'csvdata',
    detail: 'dataonly',
  });
  const url = `${ECB_BASE}/D.${code}.EUR.SP00.A?${params}`;
  const csv = await client.get<string>(url, { provider: 'ecb', hostFallback: false });
  const rates = new Map<string, number>();
  if (!csv.trim()) return rates;
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const columns = csvCells(header.replace(/^\uFEFF/, ''));
  const time = columns.indexOf('TIME_PERIOD');
  const value = columns.indexOf('OBS_VALUE');
  if (time === -1 || value === -1)
    throw new UpstreamError('Invalid ECB EXR CSV schema', 'ecb', url);
  // ECB's compact exports can omit dimensions. When present, they must
  // identify this exact daily series, including the direction of the quote.
  const dimensions = Object.entries({
    FREQ: 'D',
    CURRENCY: code,
    CURRENCY_DENOM: 'EUR',
    EXR_TYPE: 'SP00',
    EXR_SUFFIX: 'A',
  })
    .map(([key, expected]) => ({ index: columns.indexOf(key), expected }))
    .filter((d) => d.index >= 0);
  for (const row of rows) {
    const cells = csvCells(row);
    valid(
      cells.length === columns.length &&
        dimensions.every(({ index, expected }) => cells[index] === expected),
      'Unexpected ECB reference series'
    );
    const date = isoDate(cells[time]);
    const rate = toFiniteNumberOrNull(cells[value]);
    valid(date && !rates.has(date) && rate !== null && rate > 0, 'Invalid or duplicate ECB rate');
    if (date >= options.startDate && date <= options.endDate) rates.set(date, rate);
  }
  return rates;
}

async function fetchFx(client: NodeHttpClient, options: FxRatesOptions): Promise<FxRate[]> {
  const { base, quote } = options;
  const [baseRates, quoteRates] = await Promise.all([
    base === 'EUR' ? undefined : fetchEcbCurrency(client, base, options),
    quote === 'EUR' ? undefined : fetchEcbCurrency(client, quote, options),
  ]);
  return crossRates(options, baseRates, quoteRates, 'ecb');
}

async function frankfurter(client: NodeHttpClient, options: FxRatesOptions): Promise<FxRate[]> {
  const { base, quote, startDate, endDate } = options;
  const legs = new Map(
    [base, quote]
      .filter((code) => code !== 'EUR')
      .map((code) => [code, new Map<string, number>()] as const)
  );
  // Always pin the ECB series. The default endpoint blends central banks.
  const params = new URLSearchParams({
    from: startDate,
    to: endDate,
    base: 'EUR',
    quotes: [...legs.keys()].join(','),
    providers: 'ecb',
  });
  const rows = await client.get<Array<{ date: string; base: string; quote: string; rate: number }>>(
    'https://api.frankfurter.dev/v2/rates?' + params,
    { provider: 'frankfurter', responseType: 'json', hostFallback: false }
  );
  valid(Array.isArray(rows), 'Invalid Frankfurter rates');
  for (const row of rows) {
    const rates = legs.get(row?.quote);
    const date = isoDate(row?.date);
    valid(
      date &&
        rates &&
        !rates.has(date) &&
        row.base === 'EUR' &&
        Number.isFinite(row.rate) &&
        row.rate > 0,
      'Unexpected or duplicate Frankfurter rate'
    );
    if (date >= startDate && date <= endDate) rates.set(date, row.rate);
  }
  return crossRates(options, legs.get(base), legs.get(quote), 'frankfurter');
}

function crossRates(
  { base, quote }: FxRatesOptions,
  baseRates: Map<string, number> | undefined,
  quoteRates: Map<string, number> | undefined,
  source: FxRate['source']
): FxRate[] {
  const dates = [...(baseRates ?? quoteRates ?? new Map<string, number>()).keys()].sort();
  return dates.flatMap((date) => {
    const denominator = baseRates ? baseRates.get(date) : 1;
    const numerator = quoteRates ? quoteRates.get(date) : 1;
    if (denominator === undefined || numerator === undefined) return [];
    const rate = numerator / denominator;
    valid(Number.isFinite(rate) && rate > 0, 'Invalid cross rate');
    return [{ date, base, quote, rate, source }];
  });
}

export function createMacroAdapters(client: NodeHttpClient): SourceAdapter<unknown, unknown>[] {
  const fx: SourceAdapter<FxRatesOptions, FxRate[]> = {
    id: 'ecb:macro.fx',
    capability: 'macro.fx',
    provider: 'ecb',
    priority: 10,
    providedFields: new Set(['date', 'rate', 'base', 'quote', 'source']),
    supports: () => true,
    probeFallbackOnEmpty: true,
    fetch: (options) => fetchFx(client, options),
  };
  const backup: typeof fx = {
    ...fx,
    id: 'frankfurter:macro.fx',
    provider: 'frankfurter',
    priority: 20,
    fetch: (options) => frankfurter(client, options),
  };
  return [fx, backup];
}
