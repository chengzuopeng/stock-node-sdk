import { getSdkErrorCode, InvalidArgumentError } from '../core';
import { isFallbackableError } from '../router';
import type { StockNodeSDK } from '../sdk';
import { issue } from '../integrity';
import type { MarketBar, UnifiedQuote } from '../markets';

export interface PageOptions {
  page?: number;
  limit?: number;
}
export interface CompareOptions extends PageOptions {
  fields?: string;
  sortBy?: 'price' | 'changePercent';
  order?: 'asc' | 'desc';
}
export interface ScreenOptions extends CompareOptions {
  market?: 'A' | 'CN' | 'HK' | 'US';
  minPrice?: number;
  maxPrice?: number;
  minChange?: number;
  maxChange?: number;
}

function pagination(options: PageOptions) {
  const { page = 1, limit = 10 } = options;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw new InvalidArgumentError('page must be 1–10000 and limit must be 1–50');
  }
  return { page, limit };
}

function pageOf<T>(rows: T[], options: PageOptions, observed = rows.length) {
  const { page, limit } = pagination(options);
  const start = (page - 1) * limit;
  const items = rows.slice(start, start + limit);
  return {
    items,
    coverage: {
      scope: 'observed' as const,
      observed,
      matched: rows.length,
      page,
      limit,
      returned: items.length,
      truncated: items.length < rows.length,
      hasNext: start + limit < rows.length,
    },
  };
}

const selectable = [
  'name',
  'price',
  'changePercent',
  'currency',
  'source',
  'timestamp',
  'timezone',
  'assetType',
  'exchange',
] as const;
function select(options: CompareOptions) {
  const fields = options.fields?.split(',').map((field) => field.trim()) ?? [...selectable];
  if (fields.some((field) => !selectable.some((value) => value === field))) {
    throw new InvalidArgumentError('Unknown field. Available: ' + selectable.join(', '));
  }
  if (options.sortBy && !['price', 'changePercent'].includes(options.sortBy))
    throw new InvalidArgumentError('Invalid sortBy');
  if (options.order && !['asc', 'desc'].includes(options.order))
    throw new InvalidArgumentError('Invalid order');
  pagination(options);
  return (row: UnifiedQuote) => {
    const result: Partial<UnifiedQuote> = { market: row.market, code: row.code };
    for (const key of selectable) {
      if (fields.includes(key) || (key === 'currency' && fields.includes('price'))) {
        Object.assign(result, { [key]: row[key] });
      }
    }
    return result;
  };
}

function rank<T extends { changePercent: number | null }>(
  rows: T[],
  order: 'asc' | 'desc',
  value: (row: T) => number | null
) {
  return rows.sort((a, b) => {
    const x = value(a),
      y = value(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return order === 'asc' ? x - y : y - x;
  });
}

/** Rank only observed data. Never substitute a known universe size for the response count. */
export class AgentService {
  constructor(private sdk: StockNodeSDK) {}

  async compareStocks(codes: string[], options: CompareOptions = {}) {
    const project = select(options);
    if (!Array.isArray(codes) || codes.length < 2 || codes.length > 50) {
      throw new InvalidArgumentError('compareStocks requires 2–50 symbols');
    }
    const { quotes, missing } = await this.sdk.quotes.get(codes);
    const sort = options.sortBy;
    if (sort === 'price' && new Set(quotes.map((q) => q.currency)).size > 1) {
      throw new InvalidArgumentError('Cannot rank prices in different currencies');
    }
    if (sort) rank(quotes, options.order ?? 'desc', (q) => q[sort]);
    const page = pageOf(quotes.map(project), options);
    return {
      ...page,
      missing,
      coverage: { ...page.coverage, requested: codes.length, partial: !!missing.length },
    };
  }

  async stockOverview(symbol: string) {
    const security = this.sdk.markets.resolve(symbol);
    const { quotes, missing } = await this.sdk.quotes.get([security]);
    let bars: MarketBar[] = [];
    let historyError: string | undefined;
    try {
      bars = await this.sdk.kline.history({
        ...security,
        symbol: security.code,
        period: 'daily',
        adjust: 'qfq',
      });
    } catch (error) {
      if (!isFallbackableError(error)) throw error;
      historyError = getSdkErrorCode(error);
    }
    const recent = bars.slice(-20);
    const closes = recent.flatMap((bar) => (bar.close == null || !Number.isFinite(bar.close) ? [] : [bar.close]));
    return {
      quote: quotes[0] ?? null,
      missing,
      history: {
        adjust: 'qfq',
        start: recent[0]?.date,
        end: recent.at(-1)?.date,
        count: recent.length,
        meanClose20: closes.length === 20 ? closes.reduce((a, b) => a + b, 0) / 20 : null,
        error: historyError,
      },
      coverage: { partial: !!missing.length || closes.length < 20, returned: quotes.length,
        issues: historyError ? [issue('upstream_error',1,[historyError])] :
          closes.length < 20 ? [issue('insufficient_history',20-closes.length)] : [] },
    };
  }

  private async snapshot(options: ScreenOptions) {
    const market = this.sdk.markets.get(options.market ?? 'CN');
    const rows =
      market.id === 'CN'
        ? await this.sdk.batch.cn()
        : market.id === 'HK'
          ? await this.sdk.batch.hk()
          : market.id === 'US'
            ? await this.sdk.batch.us()
            : undefined;
    if (!rows) throw new InvalidArgumentError('Unsupported snapshot market');
    const unique = new Map<string, UnifiedQuote>();
    for (const row of rows) {
      if (
        row.market !== market.id ||
        row.assetType === 'index' ||
        !Number.isFinite(row.price) ||
        row.price <= 0
      )
        continue;
      const symbol = market.normalizeSymbol(row.code, { market: market.id });
      if (!symbol) continue;
      const key = symbol.exchange + ':' + symbol.code;
      if (!unique.has(key))
        unique.set(key, {
          ...symbol,
          market: market.id,
          name: row.name,
          price: row.price,
          source: row.source,
          currency: ('currency' in row && row.currency) || market.defaultCurrency,
          changePercent: Number.isFinite(row.changePercent) ? row.changePercent : null,
          timezone: market.timezone,
          timestamp: row.timestamp,
        });
    }
    return { rows: [...unique.values()], skipped: rows.length - unique.size, market: market.id };
  }

  async screenStocks(options: ScreenOptions = {}) {
    const project = select(options);
    const {
      minPrice,
      maxPrice,
      minChange,
      maxChange,
      sortBy = 'changePercent',
      order = 'desc',
    } = options;
    if (
      [minPrice, maxPrice, minChange, maxChange].some((n) => n !== undefined && !Number.isFinite(n)) ||
      (minPrice != null && maxPrice != null && minPrice > maxPrice) ||
      (minChange != null && maxChange != null && minChange > maxChange)
    ) {
      throw new InvalidArgumentError('Invalid screening bounds');
    }
    const { rows, skipped, market } = await this.snapshot(options);
    const filtered = rows.filter(
      (q) =>
        (minPrice == null || q.price >= minPrice) &&
        (maxPrice == null || q.price <= maxPrice) &&
        (minChange == null || (q.changePercent != null && q.changePercent >= minChange)) &&
        (maxChange == null || (q.changePercent != null && q.changePercent <= maxChange)) &&
        q[sortBy] != null
    );
    if (sortBy === 'price' && new Set(filtered.map((q) => q.currency)).size > 1) {
      throw new InvalidArgumentError('Cannot rank prices in different currencies');
    }
    rank(filtered, order, (q) => q[sortBy]);
    const page = pageOf(filtered, options, rows.length);
    return {
      market,
      ...page,
      items: page.items.map(project),
      skipped,
      note: '仅在已获取的有效报价范围内筛选和排序',
    };
  }

  async marketOverview(options: Pick<ScreenOptions, 'market' | 'limit'> = {}) {
    const { limit } = pagination(options);
    const { rows, skipped, market } = await this.snapshot(options);
    const valid = rows.filter((q) => q.changePercent != null);
    rank(valid, 'desc', (q) => q.changePercent);
    const up = valid.filter((q) => q.changePercent! > 0);
    const down = valid.filter((q) => q.changePercent! < 0);
    const gainers = up.slice(0, limit),
      losers = down.reverse().slice(0, limit);
    return {
      market,
      advancing: up.length,
      declining: down.length,
      flat: valid.length - up.length - down.length,
      unknown: rows.length - valid.length,
      skipped,
      gainers,
      losers,
      coverage: {
        scope: 'observed',
        observed: rows.length,
        returned: gainers.length + losers.length,
        truncated: up.length > limit || down.length > limit,
      },
      note: '仅统计已获取的有效报价，涨跌家数和排名均以此为限',
    };
  }

  async financialSummary(symbol: string, options: PageOptions = {}) {
    const { page, limit } = pagination(options);
    const rows = await this.sdk.financial.indicators(symbol, { page, pageSize: limit });
    const items = rows.slice(0, limit).map((r) => ({
      code: r.code,
      name: r.name,
      reportDate: r.reportDate,
      noticeDate: r.noticeDate,
      reportingCurrency: r.reportingCurrency ?? r.currency ?? null,
      tradingCurrency: r.tradingCurrency ?? null,
      revenue: r.totalRevenue,
      revenueYoy: r.revenueYoy,
      netProfit: r.netProfit,
      netProfitYoy: r.netProfitYoy,
      eps: r.eps,
      roe: r.roe,
      source: r.source,
    }));
    return {
      items,
      coverage: { scope: 'page', page, limit, returned: items.length, truncated: rows.length > limit },
    };
  }

  async recentAnnouncements(symbol: string, options: PageOptions = {}) {
    const { page, limit } = pagination(options);
    const rows = await this.sdk.news.announcements({ symbol, page, pageSize: limit });
    const unique = [...new Map(rows.map((r) => [r.id || r.publishedAt + r.title, r])).values()];
    const items = unique
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, limit)
      .map(({ code, title, publishedAt, url, category, source }) => ({
        code,
        title,
        publishedAt,
        url,
        category,
        source,
      }));
    return {
      items,
      coverage: { scope: 'page', page, limit, returned: items.length, truncated: unique.length > limit },
    };
  }

  async sectorPerformance(
    options: PageOptions & { kind?: 'industry' | 'concept'; order?: 'asc' | 'desc' } = {}
  ) {
    pagination(options);
    const { kind = 'industry', order = 'desc' } = options;
    if (!['industry', 'concept'].includes(kind) || !['asc', 'desc'].includes(order)) {
      throw new InvalidArgumentError('Invalid sector type or sorting order');
    }
    const rows = await this.sdk.board[kind].list();
    const valid = rows.filter((r) => r.changePercent != null);
    const items = rank(valid, order, (r) => r.changePercent).map(
      ({ code, name, changePercent, riseCount, fallCount, leadingStock }) => ({
        code,
        name,
        changePercent,
        riseCount,
        fallCount,
        leadingStock,
      })
    );
    return { market: 'CN', kind, source: 'eastmoney', ...pageOf(items, options, rows.length) };
  }
}
