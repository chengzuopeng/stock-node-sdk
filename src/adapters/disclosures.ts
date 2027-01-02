import type { CompanyDisclosure, DisclosureOptions } from '../dataTypes';
import { isoDate } from '../dateRange';
import { valid } from '../research/common';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { fetchCninfoAnnouncements, fetchHkexAnnouncements } from './news';
import { fetchSecAnnouncements } from './overseas';

type Query = DisclosureOptions & { symbol: string; market: CompanyDisclosure['market'] };
const issuers = [
  ['CN', 'cninfo', fetchCninfoAnnouncements],
  ['HK', 'hkexnews', fetchHkexAnnouncements],
  ['US', 'sec', fetchSecAnnouncements],
] as const;

export function disclosures(client: NodeHttpClient): SourceAdapter<Query, CompanyDisclosure[]>[] {
  return issuers.map(([market, provider, request]) => ({
    id: provider + ':company.disclosures',
    provider,
    capability: 'company.disclosures',
    priority: 10,
    providedFields: new Set([
      'id',
      'market',
      'code',
      'name',
      'title',
      ...(market === 'CN' ? [] : ['category']),
      'publishedAt',
      'publishedDate',
      'timePrecision',
      ...(market === 'HK' ? ['timestamp'] : []),
      'url',
      'fileType',
      'source',
    ]),
    supports: (q) => q.market === market,
    async fetch(q, { signal }) {
      const rows = await request(client, q, signal);
      const result: CompanyDisclosure[] = [];
      for (const row of rows) {
        const publishedDate = isoDate(row.publishedAt.slice(0, 10));
        valid(
          row.code === q.symbol && row.title && row.id && publishedDate,
          'Invalid filing identity or publication date'
        );
        if (publishedDate < q.startDate || publishedDate > q.endDate) continue;
        const timed = market === 'HK' && row.publishedAt.length > 10;
        valid(!timed || Number.isFinite(row.timestamp), 'Invalid filing publication time');
        if (row.url) {
          const link = new URL(row.url);
          const host = { CN: 'static.cninfo.com.cn', HK: 'www1.hkexnews.hk', US: 'www.sec.gov' }[
            market
          ];
          valid(link.protocol === 'https:' && link.hostname === host, 'Invalid filing URL');
        }
        result.push({
          ...row,
          market,
          publishedDate,
          timePrecision: timed ? 'minute' : 'date',
          timestamp: timed ? row.timestamp : null,
        });
      }
      return result.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    },
  }));
}
