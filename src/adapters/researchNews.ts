import { parseMarketTime } from '../core/time';
import { getClientScopedCache } from '../core';
import { adapter, day, str, type Raw } from './research';
import { valid } from '../research/common';
import type { NewsRecord } from '../research/types';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
/** Only an explicit symbol tag or market-qualified code in the article is a match. */
export function newsAdapter(client: NodeHttpClient) {
  const cache = getClientScopedCache<NewsRecord[]>(client, 'research:articles', {
    defaultTTL: 60000,
    maxSize: 64,
  });
  return adapter<NewsRecord>(
    'eastmoney',
    'news.stock',
    ['title', 'url'],
    (q) => q.market === 'CN' && (!q.language || q.language === 'zh'),
    async (q) => {
      const security = q.security!,
        code = security.code;
      return cache.getOrFetch(code + ':' + q.startDate + ':' + q.endDate, async () => {
        const payload = {
          uid: '',
          keyword: code,
          type: ['cmsArticleWebOld'],
          client: 'web',
          clientType: 'web',
          clientVersion: 'curr',
          param: {
            cmsArticleWebOld: {
              searchScope: 'default',
              sort: 'default',
              pageIndex: 1,
              pageSize: 100,
              preTag: '',
              postTag: '',
            },
          },
        };
        const url =
          'https://search-api-web.eastmoney.com/search/jsonp?' +
          new URLSearchParams({ cb: 'stockNews', param: JSON.stringify(payload) });
        const raw = await client.get<string>(url, {
          responseType: 'text',
          provider: 'eastmoney',
          hostFallback: false,
        });
        const match = /^\s*stockNews\(([\s\S]+)\);?\s*$/.exec(raw);
        valid(match, 'Malformed news callback');
        let rows: Raw[];
        let total: number;
        try {
          const body = JSON.parse(match[1]);
          rows = body.result.cmsArticleWebOld;
          total = Number(body.hitsTotal);
        } catch {
          rows = [];
          valid(false, 'Invalid article index');
        }
        valid(Array.isArray(rows), 'Invalid news index');
        const articles = rows.flatMap((r): NewsRecord[] => {
          const title = str(r.title)?.replace(/<[^>]+>/g, ''),
            publishedDate = day(r.date);
          if (!title || !publishedDate) return [];
          const mentions = String(r.content ?? '').replace(/<[^>]+>/g, '');
          const qualified = new RegExp('(?:^|[^0-9])' + code + '(?:\\.(?:SH|SZ|BJ)\\b|[）)])', 'i');
          if (r.stockCode !== code && !qualified.test(title + ' ' + mentions)) return [];
          const time = parseMarketTime(String(r.date), 'Asia/Shanghai');
          return [
            {
              title,
              language: 'zh',
              publisher: str(r.mediaName) ?? 'unknown',
              publishedAt:
                String(r.date).length > 10 && Number.isFinite(time)
                  ? new Date(time).toISOString()
                  : null,
              publishedDate,
              sourceTimezone: 'Asia/Shanghai',
              nativeId: str(r.code),
              url: str(r.url),
              relatedSecurities: [security],
            },
          ];
        });
        // hitsTotal describes the search, before symbol/date filtering. A short
        // filtered page does not prove the complete time range was scanned.
        return Object.assign(articles, {
          sourceTruncated:
            Number.isSafeInteger(total) && total >= rows.length
              ? total > rows.length
              : rows.length >= payload.param.cmsArticleWebOld.pageSize,
        });
      });
    }
  );
}
