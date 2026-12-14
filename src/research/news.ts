import { addDays } from '../core';
import { parseMarketTime, type MarketTz } from '../core/time';
import type { MarketInput } from '../markets';
import type { StockAnnouncement } from '../types';
import type { RouteOptions } from '../router';
import {
  check,
  choice,
  count,
  hash,
  link,
  list,
  localDate,
  published,
  range,
  Report,
  ResearchContext,
  requireRows,
  stop,
  symbolKey,
  unique,
  valid,
} from './common';
import {
  newsKinds,
  type NewsRecord,
  type StockNewsItem,
  type StockNewsKind,
  type StockNewsOptions,
} from './types';

const categories: [RegExp, StockNewsKind][] = [
  [/回购|buyback|repurchase/i, 'repurchase'],
  [/分红|派息|dividend/i, 'dividend'],
  [/并购|收购|merger|acquisition/i, 'merger'],
  [/监管|处罚|regulatory|probe\b/i, 'regulatory'],
  [/复牌|resumption/i, 'resumption'],
  [/停牌|suspension/i, 'suspension'],
  [/业绩|财报|季报|年报|earnings|quarterly results/i, 'earnings'],
];
export class StockNewsService {
  constructor(private ctx: ResearchContext) {}
  async stock(symbol: MarketInput, q: StockNewsOptions = {}, route?: RouteOptions) {
    const security = this.ctx.stock(symbol),
      tz = this.ctx.zone(security);
    check((q.startDate === undefined) === (q.endDate === undefined), 'Specify both news dates');
    const endDate = q.endDate ?? localDate(tz),
      startDate = q.startDate ?? addDays(endDate, -6);
    range({ startDate, endDate }, 31);
    const mode = choice(q.mode, ['merge', 'fallback'] as const, 'fallback'),
      kinds = list(q.kinds, newsKinds);
    const limit = count(q.limit, 20, 100);
    return this.ctx.page(
      'news.stock',
      { symbol, ...q },
      { pageToken: q.pageToken, pageSize: limit },
      route,
      async () => {
        const report = new Report('security', { startDate, endDate }),
          items: StockNewsItem[] = [];
        const ids = new Map<string, StockNewsItem>();
        const input = {
          market: security.market,
          security,
          startDate,
          endDate,
          language: q.language,
          limit,
        };
        function add(row: NewsRecord, provider: string) {
          if (!row.relatedSecurities.some((s) => symbolKey(s) === symbolKey(security))) return;
          const ts = published(row, tz);
          if (!Number.isFinite(ts)) {
            report.warn('unknown_time', provider);
            return;
          }
          if (ts > Date.now()) return;
          const d = localDate(tz, ts);
          if (d < startDate || d > endDate || (q.language && q.language !== row.language)) return;
          const title = row.title.trim(),
            url = link(row.url),
            kind = row.kind ?? categories.find(([rx]) => rx.test(title))?.[1] ?? 'other';
          if (!title || !kinds.includes(kind)) return;
          const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
          const revision = [row.contentType ?? 'article', row.supersedes ?? ''],
            native = row.nativeId && hash([provider, row.nativeId, revision]),
            original = url && hash([url, revision]);
          const prior =
            (native && ids.get(native)) ||
            (original && ids.get(original)) ||
            (!url &&
              row.publisher !== 'unknown' &&
              items.find(
                (i) =>
                  !i.url &&
                  i.supersedes === row.supersedes &&
                  norm(i.title) === norm(title) &&
                  norm(i.publisher) === norm(row.publisher) &&
                  Math.abs(published(i, tz) - ts) <= 1800000
              ));
          const ref = report.cite(provider, row, tz);
          const item: StockNewsItem = prior || {
            ...row,
            title,
            url,
            id: original || native || hash([title, ts, row.publisher, revision]),
            kind,
            contentType: row.contentType ?? 'article',
            clusterId: row.eventKey ? hash([symbolKey(security), row.eventKey]) : null,
            evidenceIds: [],
          };
          item.evidenceIds = unique([...item.evidenceIds, ref]);
          if (native) ids.set(native, item);
          if (original) ids.set(original, item);
          if (!prior) items.push(item);
        }
        const allowed = unique(
          this.ctx.router
            .getAdapters('news.stock')
            .filter((a) => !this.ctx.router.skipReason(a, route ?? {}, { input }))
            .sort((a, b) => a.priority - b.priority)
            .map((a) => a.provider)
        ).slice(0, 3);
        let success = 0,
          error: unknown;
        const sources = mode === 'merge' && allowed.length ? allowed : [route?.source];
        // Merge in routing order even when a lower-priority source finishes first.
        const responses = await Promise.allSettled(
          sources.map((source) =>
            this.ctx.read<NewsRecord>('news.stock', input, { ...route, source }, (rows) =>
              valid(
                rows.every((r) => r.title && Array.isArray(r.relatedSecurities)),
                'Invalid news records'
              )
            )
          )
        );
        for (const [index, response] of responses.entries()) {
          const source = sources[index];
          try {
            if (response.status === 'rejected') throw response.reason;
            const { provider, rows } = response.value;
            for (const r of rows) add(r, provider);
            report.partition(provider, rows.length ? 'ok' : 'empty');
            const truncated = 'sourceTruncated' in rows ? rows.sourceTruncated : rows.length >= 250;
            if (truncated) {
              report.warn('page_gap', provider);
              report.coverage.truncated = true;
              report.coverage.hasNext = null;
            }
            success++;
          } catch (e) {
            stop(e, route);
            error ??= e;
            report.partition(String(source ?? 'articles'), 'failed');
          }
        }
        if (q.includeAnnouncements) {
          try {
            const rows = await this.ctx.router.execute<unknown, StockAnnouncement[]>(
              'news.announcements',
              { symbol: security.code, page: 1, pageSize: 100 },
              { source: route?.source, signal: route?.signal }
            );
            for (const r of rows) {
              const stamp = r.timestamp ?? parseMarketTime(r.publishedAt, tz as MarketTz);
              add(
                {
                  nativeId: r.id,
                  title: r.title,
                  url: r.url,
                  publisher: r.source,
                  relatedSecurities: [security],
                  language: security.market === 'US' ? 'en' : 'zh',
                  contentType: 'announcement',
                  publishedAt:
                    r.publishedAt.length > 10 && Number.isFinite(stamp)
                      ? new Date(stamp).toISOString()
                      : null,
                  publishedDate: r.publishedAt.slice(0, 10),
                },
                r.source
              );
            }
            if (rows.length === 100) report.warn('page_gap', 'announcements');
            success++;
          } catch (e) {
            stop(e, route);
            error ??= e;
            report.partition('announcements', 'failed');
          }
        }
        if (!success) throw error;
        requireRows(items, route);
        return report.finish(
          items.sort((a, b) => published(b, tz) - published(a, tz) || a.id.localeCompare(b.id))
        );
      }
    );
  }
}
