import type { ResearchInput } from './research/types';
import { resolveDateRange } from './dateRange';
import type { MarketRegistry } from './markets';
import type { RouteOptions, SourceAdapter, SourceRouter } from './router';

export interface CapabilityOptions extends RouteOptions {
  market?: string;
  symbol?: string;
  period?: string;
  adjust?: '' | 'qfq' | 'hfq';
  startDate?: string;
  endDate?: string;
  extended?: boolean;
  indexId?: string;
  on?: string;
  weights?: ResearchInput['weights'];
  match?: ResearchInput['match'];
  mode?: string;
  section?: ResearchInput['section'];
  kind?: ResearchInput['kind'];
  fields?: string[];
  holderId?: string;
  filingId?: string;
  asOf?: string;
}

const researchAliases: Record<string, string> = {
  'financial.metrics': 'financial.facts',
  'valuation.percentiles': 'valuation.history',
  'holdings.bySecurity': 'holdings.filings',
};
export const researchNames = new Set([
  'board.byStock',
  'board.concept.byStock',
  'reference.shareCapital',
  'reference.listingDates',
  'sentiment.popularity',
  'sentiment.hotStocks',
  'sentiment.hotBoards',
  'company.profile',
  'financial.facts',
  'valuation.history',
  'valuation.shares',
  'calendar.events',
  'indices.list',
  'indices.constituents',
  'indices.changes',
  'holdings.filings',
  'holdings.positions',
  'news.stock',
]);
const optional = [
  {
    provider: 'fmp',
    env: ['FMP_API_KEY'],
    market: undefined,
    ids: [
      'company.profile',
      'indices.constituents',
      'indices.changes',
      'news.stock',
      'valuation.history',
    ],
  },
  {
    provider: 'tushare',
    env: ['TUSHARE_TOKEN'],
    market: 'CN',
    ids: [
      'company.profile',
      'calendar.events',
      'indices.list',
      'indices.constituents',
      'valuation.history',
      'holdings.filings',
      'holdings.positions',
    ],
  },
  {
    provider: 'tushare',
    env: ['TUSHARE_TOKEN'],
    market: 'CN',
    ids: [
      'batch.cnDaily',
      'reference.securities',
      'reference.indexWeights',
      'corporate.adjustmentFactors',
      'corporate.actions.dividend',
    ],
  },
  { provider: 'fred', env: ['FRED_API_KEY'], market: undefined, ids: ['macro.series'] },
  {
    provider: 'alpaca',
    env: ['APCA_API_KEY_ID', 'APCA_API_SECRET_KEY'],
    market: 'US',
    ids: ['kline.usBars', 'corporate.actions.split'],
  },
];
const samples: Record<string, string> = { CN: '600519', HK: '00700', US: 'AAPL' };

export function missingCredentials(id: string, providers: readonly SourceAdapter[], market?: string) {
  return optional.filter(
    (o) =>
      o.ids.includes(id) &&
      !providers.some((a) => a.provider === o.provider) &&
      (!market ||
        ((!o.market || o.market === market) &&
          (o.provider !== 'fmp' ||
            market === 'US' ||
            (market === 'HK' && ['news.stock', 'company.profile'].includes(id)))))
  );
}

/** Offline introspection. Availability means eligible locally, not a guarantee of upstream access. */
export class CapabilityService {
  constructor(
    private router: SourceRouter,
    private markets: MarketRegistry,
    private klineFallback = true
  ) {}
  private scope(id: string, opts: CapabilityOptions = {}) {
    if (!this.klineFallback && !opts.source && /^kline\.(cn|hk|us)\.(history|minute)$/.test(id))
      return { ...opts, source: 'eastmoney' };
    return opts;
  }
  list() {
    const ids = new Set([
      ...this.router.getCapabilityIds(),
      ...Object.keys(researchAliases),
      ...optional.flatMap((o) => o.ids),
    ]);
    return [...ids].sort().map((id) => {
      const target = Object.hasOwn(researchAliases, id) ? researchAliases[id] : id;
      const adapters = this.router.getAdapters(target);
      const enabled = adapters.filter((a) => !this.router.skipReason(a, this.scope(id)));
      return {
        id,
        providers: enabled.map((a) => a.provider),
        available: enabled.length > 0,
        missingCredentials: missingCredentials(target, adapters).map((o) => o.provider),
      };
    });
  }
  describe(name: string, options: CapabilityOptions = {}) {
    const { startDate, endDate } = resolveDateRange(options);
    const inferred = /^(?:quotes|batch|kline)\.([a-z0-9_]+)(?:\.(?:history|minute))?$/.exec(name)?.[1];
    const alias = [
      'quotes.get',
      'kline.history',
      'kline.batch',
      'kline.minute',
      'kline.intraday',
      'market.snapshot',
    ].includes(name);
    const implicit =
      !alias && inferred && this.markets.list().find((m) => m.id.toLowerCase() === inferred);
    const researchId =
      name === 'indices.changes' && options.mode === 'observed'
        ? 'indices.constituents'
        : Object.hasOwn(researchAliases, name)
          ? researchAliases[name]
          : name;
    const research = researchNames.has(researchId);
    const hint = options.indexId ?? options.holderId ?? options.filingId ?? options.symbol;
    const market = this.markets.get(
      options.market ??
        (research && hint?.includes(':') ? hint.split(':')[0] : undefined) ??
        (implicit ? implicit.id : optional.find((o) => o.ids.includes(name))?.market) ??
        'CN'
    );
    const tag = market.id.toLowerCase();
    const id =
      name === 'quotes.get'
        ? 'quotes.' + tag
        : name === 'market.snapshot'
          ? 'batch.' + tag
          : name === 'kline.history' || name === 'kline.batch'
            ? 'kline.' + tag + '.history'
            : name === 'kline.minute' || name === 'kline.intraday'
              ? 'kline.' + tag + '.minute'
              : researchId;
    const isHistory = !research && id.endsWith('.history'),
      minute = id.endsWith('.minute');
    const period =
      name === 'kline.intraday'
        ? '1'
        : (options.period ?? (isHistory ? 'daily' : minute ? '1' : undefined));
    const adjust = options.adjust ?? (minute ? '' : isHistory ? 'qfq' : undefined);
    const periods = isHistory
      ? ['daily', 'weekly', 'monthly']
      : minute
        ? ['1', '5', '15', '30', '60']
        : [];
    const adapters = this.router.getAdapters(id);
    const stats = this.router.getHealthStats(id);
    const belongs =
      (!implicit || implicit.id === market.id) &&
      (!alias ||
        market.capabilities.includes(
          name === 'quotes.get' || name === 'market.snapshot' ? 'quotes' : minute ? 'minute' : 'history'
        ));
    const providers = adapters.map((adapter) => {
      const { provider } = adapter;
      const auth = optional.find((o) => o.provider === provider && o.ids.includes(id));
      const symbol = options.symbol ?? (provider === 'tushare' ? '600519.SH' : samples[market.id]);
      const input = (p = period, a = adjust, start = startDate) => ({
        symbol,
        codes: [symbol],
        market: market.id === 'CN' ? 'A' : market.id,
        options: { period: p, adjust: a, startDate: start, endDate, extended: options.extended },
      });
      const permits = (p = period, a = adjust, start = startDate) => {
        if (
          !belongs ||
          (options.extended && (!minute || market.id !== 'US' || a !== '')) ||
          (auth?.market && auth.market !== market.id) ||
          (periods.length &&
            (!p ||
              !periods.includes(p) ||
              !['', 'qfq', 'hfq'].includes(a ?? '') ||
              (minute && p === '1' && a !== '')))
        )
          return false;
        if (research) {
          const indexId =
            options.indexId ??
            ({ CN: 'CN:CSI:000300', HK: 'HK:HSI:HSI', US: 'US:SPDJI:SPX' } as Record<string, string>)[
              market.id
            ];
          const holderId =
            options.holderId ?? (market.id === 'US' ? 'US:CIK:0001067983' : 'CN:FUND:000001');
          const filingId =
            options.filingId ??
            (market.id === 'US'
              ? 'US:SEC:0001067983:0000000000-24-000001:primary_doc.xml'
              : 'CN:TS:000001:20240331:20240430');
          try {
            const security =
              options.symbol || samples[market.id]
                ? this.markets.resolve({ market: market.id, code: options.symbol ?? samples[market.id] })
                : undefined;
            const q = {
              ...options,
              indexId,
              holderId,
              filingId,
              market: market.id,
              security,
              fields: options.fields ?? ['peTTM', 'pb'],
            };
            if (id === 'calendar.events' && !q.kind)
              return ['earnings', 'dividend', 'unlock', 'suspension', 'resumption'].some((kind) =>
                adapter.supports({ ...q, kind })
              );
            return adapter.supports(q);
          } catch {
            return false;
          }
        }
        if (
          !symbol ||
          (!periods.length && !id.startsWith('quotes.') && !options.market && !options.symbol)
        )
          return true;
        try {
          return adapter.supports(input(p, a, start));
        } catch {
          return false;
        }
      };
      const reason =
        this.router.skipReason(adapter, this.scope(id, options)) ??
        (permits() ? undefined : 'unsupported_input');
      const health = stats.find((s) => s.provider === provider);
      const count = health ? health.successCount + health.failureCount : 0;
      const probeDate = startDate ?? endDate ?? new Date().toISOString().slice(0, 10);
      const combinations = periods.flatMap((p) =>
        (['', 'qfq', 'hfq'] as const)
          .filter((a) => permits(p, a, probeDate))
          .map((a) => ({ period: p, adjust: a, requiresStart: !permits(p, a, '') }))
      );
      const fields = new Set(adapter.providedFields);
      if (name === 'quotes.get') {
        if (fields.delete('totalMarketCap')) fields.add('marketCap');
        if (provider === 'eastmoney' || (provider === 'tencent' && market.id === 'CN'))
          fields.add('peTTM');
        if (provider === 'eastmoney') {
          for (const field of [
            'pe',
            'pb',
            'volumeRatio',
            'turnoverRate',
            'totalShares',
            'circulatingShares',
          ])
            fields.add(field);
        }
        if (provider === 'tencent' && market.id === 'CN') {
          for (const field of [
            'limitUp',
            'limitDown',
            'high52w',
            'low52w',
            'volumeRatio',
            'totalShares',
            'circulatingShares',
          ])
            fields.add(field);
        }
      }
      return {
        provider,
        available: !reason,
        reason,
        fields: [...fields].sort(),
        combinations,
        credentials: auth ? { configured: true, env: [...auth.env] } : undefined,
        health: health ? { ...health, successRate: count ? health.successCount / count : null } : null,
      };
    });
    const missing = missingCredentials(id, adapters, research ? market.id : undefined).map((o) => ({
      provider: o.provider,
      configured: false,
      env: [...o.env],
    }));
    return {
      id,
      name,
      market: research || alias || implicit || options.market ? market.id : undefined,
      available: providers.some((p) => p.available),
      providers,
      missingCredentials: missing,
      range: { startDate, endDate, coverage: 'unverified' as const },
    };
  }
  check(name: string, options: CapabilityOptions = {}) {
    const detail = this.describe(name, options);
    const available = detail.providers.filter((p) => p.available).map((p) => p.provider);
    return {
      id: detail.id,
      available: detail.available,
      providers: available,
      reason: detail.available
        ? null
        : detail.providers.length
          ? 'no_eligible_provider'
          : detail.missingCredentials.length
            ? 'missing_credentials'
            : 'unsupported',
      missingCredentials: detail.missingCredentials,
    };
  }
}
