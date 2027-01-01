import { toNumberSafe, UpstreamError } from '../core';
import type { SourceAdapter } from '../router';
import type { FxRate, FxRatesOptions } from '../dataTypes';
import { isoDate } from '../dateRange';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const ECB_BASE = 'https://data-api.ecb.europa.eu/service/data/EXR';

function csvCells(line: string): string[] {
  return Array.from(`,${line}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g), ([, quoted, plain]) =>
    quoted === undefined ? plain : quoted.replace(/""/g, '"'));
}

async function fetchEcbCurrency(client: NodeHttpClient, code: string, options: FxRatesOptions): Promise<Map<string, number>> {
  const params = new URLSearchParams({ startPeriod: options.startDate, endPeriod: options.endDate, format: 'csvdata', detail: 'dataonly' });
  const url = `${ECB_BASE}/D.${code}.EUR.SP00.A?${params}`;
  const csv = await client.get<string>(url, { provider: 'ecb', hostFallback: false });
  const rates = new Map<string, number>();
  if (!csv.trim()) return rates;
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const columns = csvCells(header.replace(/^\uFEFF/, ''));
  const time = columns.indexOf('TIME_PERIOD');
  const value = columns.indexOf('OBS_VALUE');
  if (time === -1 || value === -1) throw new UpstreamError('Invalid ECB EXR CSV schema', 'ecb', url);
  for (const row of rows) {
    const cells = csvCells(row);
    const date = isoDate(cells[time]);
    const rate = toNumberSafe(cells[value]);
    if (date && date >= options.startDate && date <= options.endDate && rate !== null && rate > 0) rates.set(date, rate);
  }
  return rates;
}

async function fetchFx(client: NodeHttpClient, options: FxRatesOptions): Promise<FxRate[]> {
  const { base, quote } = options;
  const [baseRates, quoteRates] = await Promise.all([
    base === 'EUR' ? undefined : fetchEcbCurrency(client, base, options),
    quote === 'EUR' ? undefined : fetchEcbCurrency(client, quote, options),
  ]);
  const dates = [...(baseRates ?? quoteRates ?? new Map<string, number>()).keys()].sort();
  return dates.flatMap((date) => {
    const denominator = baseRates ? baseRates.get(date) : 1;
    const numerator = quoteRates ? quoteRates.get(date) : 1;
    return denominator === undefined || numerator === undefined ? [] : [{ date, base, quote, rate: numerator / denominator, source: 'ecb' }];
  });
}

export function createMacroAdapters(client: NodeHttpClient): SourceAdapter<unknown, unknown>[] {
  const fx: SourceAdapter<FxRatesOptions, FxRate[]> = {
    id: 'ecb:macro.fx', capability: 'macro.fx', provider: 'ecb', priority: 10,
    providedFields: new Set(['date', 'rate', 'base', 'quote']), supports: () => true,
    fetch: (options) => fetchFx(client, options),
  };
  return [fx];
}
