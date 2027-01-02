import type { AnnualIndicator, AnnualIndicatorsOptions, AnnualObservation } from '../dataTypes';
import { isoDate } from '../dateRange';
import { valid } from '../research/common';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const units: Record<AnnualIndicator, AnnualObservation['unit']> = {
  'NY.GDP.MKTP.CD': 'current USD',
  'NY.GDP.MKTP.KD.ZG': 'percent',
  'FP.CPI.TOTL.ZG': 'percent',
  'SP.POP.TOTL': 'persons',
};
type Metadata = {
  sourceid: string;
  page: number;
  pages: number;
  total: number;
  lastupdated?: string;
};
type Point = {
  countryiso3code: string;
  indicator: { id: string };
  date: string;
  value: number | null;
};

export function worldBank(
  client: NodeHttpClient
): SourceAdapter<AnnualIndicatorsOptions, AnnualObservation[]> {
  return {
    id: 'worldbank:macro.indicators',
    capability: 'macro.indicators',
    provider: 'worldbank',
    priority: 10,
    providedFields: new Set([
      'indicator',
      'economy',
      'year',
      'value',
      'unit',
      'updatedOn',
      'source',
    ]),
    supports: ({ indicator }) => typeof indicator === 'string' && Object.hasOwn(units, indicator),
    async fetch({ economies, indicator, startYear, endYear }) {
      const params = new URLSearchParams({
        source: '2',
        date: startYear + ':' + endYear,
        format: 'json',
        per_page: '500',
      });
      const url =
        'https://api.worldbank.org/v2/country/' +
        economies.join(';') +
        '/indicator/' +
        indicator +
        '?' +
        params;
      const body = await client.get<[Metadata, Point[]]>(url, {
        provider: 'worldbank',
        responseType: 'json',
        hostFallback: false,
      });
      valid(Array.isArray(body) && body.length === 2, 'Invalid World Bank response');
      const [meta, rows] = body;
      // The API returns an explicit null for a missing observation. A missing
      // row can instead indicate a partial page or an unrecognized economy.
      valid(
        String(meta?.sourceid) === '2' &&
          meta.page === 1 &&
          meta.pages === 1 &&
          Array.isArray(rows) &&
          rows.length === meta.total &&
          rows.length === economies.length * (endYear - startYear + 1),
        'Incomplete World Development Indicators response'
      );
      const updatedOn = isoDate(meta.lastupdated);
      valid(!meta.lastupdated || updatedOn, 'Invalid World Bank update date');
      const seen = new Set<string>();
      return rows
        .map((row): AnnualObservation => {
          valid(
            row && typeof row === 'object' && typeof row.date === 'string',
            'Invalid World Bank row'
          );
          const { countryiso3code: economy, value } = row;
          const year = Number(row.date);
          const key = economy + ':' + year;
          valid(
            row.indicator?.id === indicator &&
              economies.includes(economy) &&
              /^\d{4}$/.test(row.date) &&
              year >= startYear &&
              year <= endYear &&
              (value === null || Number.isFinite(value)) &&
              !seen.has(key),
            'Invalid or duplicate World Bank observation'
          );
          seen.add(key);
          return {
            economy,
            indicator,
            year,
            value,
            unit: units[indicator],
            updatedOn,
            source: 'worldbank',
          };
        })
        .sort((a, b) => a.economy.localeCompare(b.economy) || a.year - b.year);
    },
  };
}
