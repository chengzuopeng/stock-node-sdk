import type { ResearchInput } from './research/types';
import { resolveDateRange } from './dateRange';
import { isAShareCode } from './symbols/infer';
import type { MarketRegistry, MarketSymbol } from './markets';
import { isDisclosureEquity, wireCode } from './markets/identity';
import type { RouteOptions, SourceRouter } from './router';

export interface CapabilityOptions extends RouteOptions {
  market?: string;
  symbol?: string;
  series?: string;
  indicator?: string;
  exchange?: 'SSE' | 'SZSE' | 'BSE';
  status?: 'listed' | 'delisted' | 'suspended';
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
const samples: Record<string, string> = { CN: '600519', HK: '00700', US: 'AAPL' };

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
    const ids = new Set([...this.router.getCapabilityIds(), ...Object.keys(researchAliases)]);
    return [...ids].sort().map((id) => {
      const target = Object.hasOwn(researchAliases, id) ? researchAliases[id] : id;
      const adapters = this.router.getAdapters(target);
      const enabled = adapters.filter((a) => !this.router.skipReason(a, this.scope(id)));
      return {
        id,
        providers: enabled.map((a) => a.provider),
        available: enabled.length > 0,
      };
    });
  }
  describe(name: string, options: CapabilityOptions = {}) {
    const { startDate, endDate } = resolveDateRange(options);
    const inferred = /^(?:quotes|batch|kline)\.([a-z0-9_]+)(?:\.(?:history|minute))?$/.exec(
      name
    )?.[1];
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
    const publicQuery = [
      'company.disclosures',
      'holdings.ccass',
      'options.usChain',
      'batch.cnHistory',
    ].includes(name);
    const bySymbol = publicQuery || alias || (implicit && name.startsWith('kline.'));
    let security: MarketSymbol | undefined;
    if (bySymbol && options.symbol !== undefined) {
      try {
        security = this.markets.resolve({
          market: options.market ?? (implicit ? implicit.id : undefined),
          code: options.symbol,
        });
      } catch {
        // Invalid symbols and conflicting prefixes cannot qualify any adapter.
      }
    }
    const hint = options.indexId ?? options.holderId ?? options.filingId ?? options.symbol;
    const market = this.markets.get(
      options.market ??
        security?.market ??
        (research && hint?.includes(':') ? hint.split(':')[0] : undefined) ??
        (implicit
          ? implicit.id
          : name === 'holdings.ccass'
            ? 'HK'
            : name === 'options.usChain' ||
                name === 'corporate.actions.split' ||
                name === 'macro.series'
              ? 'US'
              : undefined) ??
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
          name === 'quotes.get' || name === 'market.snapshot'
            ? 'quotes'
            : minute
              ? 'minute'
              : 'history'
        ));
    const providers = adapters.map((adapter) => {
      const { provider } = adapter;
      const symbol = security ? wireCode(security) : (options.symbol ?? samples[market.id]);
      const input = (p = period, a = adjust, start = startDate) => ({
        symbol,
        security,
        codes: [symbol],
        market: market.id === 'CN' ? 'A' : market.id,
        options: { period: p, adjust: a, startDate: start, endDate, extended: options.extended },
      });
      const permits = (p = period, a = adjust, start = startDate) => {
        if (
          !belongs ||
          (bySymbol && options.symbol !== undefined && !security) ||
          (options.extended && (!minute || market.id !== 'US' || a !== '')) ||
          (periods.length &&
            (!p ||
              !periods.includes(p) ||
              !['', 'qfq', 'hfq'].includes(a ?? '') ||
              (minute && p === '1' && a !== '')))
        )
          return false;
        if (publicQuery) {
          try {
            const ref = security ?? this.markets.resolve({ market: market.id, code: symbol });
            if (id === 'company.disclosures' && !isDisclosureEquity(ref)) return false;
            if (
              id === 'batch.cnHistory' &&
              (!isAShareCode(ref.code, ref.exchange) ||
                (security && options.exchange && options.exchange !== ref.exchange) ||
                (options.adjust !== undefined && options.adjust !== '') ||
                (options.period !== undefined && options.period !== 'daily'))
            )
              return false;
            return (
              ref.assetType === 'stock' && adapter.supports({ market: market.id, symbol: ref.code })
            );
          } catch {
            return false;
          }
        }
        if (id === 'fund.navHistory')
          return market.id === 'CN' && adapter.supports({ code: options.symbol ?? '110022' });
        if (id === 'macro.indicators')
          return !options.asOf && adapter.supports({ indicator: options.indicator ?? 'SP.POP.TOTL' });
        if (id === 'macro.series')
          return (
            market.id === 'US' &&
            (options.series
              ? adapter.supports({ series: options.series.toUpperCase(), options })
              : !options.asOf)
          );
        if (id === 'corporate.actions.split')
          return market.id === 'US' && adapter.supports({ symbol, options });
        if (
          [
            'reference.securities',
            'reference.indexWeights',
            'batch.cnDaily',
            'corporate.adjustmentFactors',
          ].includes(id)
        ) {
          if (market.id !== 'CN') return false;
          if (id === 'reference.securities') return adapter.supports(options);
          if (id === 'reference.indexWeights') {
            const index = options.indexId
              ?.toUpperCase()
              .replace(/^CN:CSI:/, '')
              .replace(/^CN:CNI:/, '');
            if (!index) return true;
            const normalized = index.includes('.')
              ? index
              : index + (index.startsWith('399') ? '.SZ' : '.SH');
            return adapter.supports({ index: normalized, options });
          }
          return true;
        }
        if (research) {
          const indexId =
            options.indexId ??
            (
              { CN: 'CN:CSI:000300', HK: 'HK:HSI:HSI', US: 'US:SPDJI:SPX' } as Record<
                string,
                string
              >
            )[market.id];
          const holderId =
            options.holderId ?? (market.id === 'US' ? 'US:CIK:0001067983' : 'CN:FUND:000001');
          const filingId =
            options.filingId ??
            (market.id === 'US'
              ? 'US:SEC:0001067983:0000000000-24-000001:primary_doc.xml'
              : 'CN:EM:000001:20240331:AN202404300001');
          try {
            const security =
              options.symbol || samples[market.id]
                ? this.markets.resolve({
                    market: market.id,
                    code: options.symbol ?? samples[market.id],
                  })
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
        health: health
          ? { ...health, successRate: count ? health.successCount / count : null }
          : null,
      };
    });
    return {
      id,
      name,
      market:
        research || publicQuery || alias || implicit || options.market ? market.id : undefined,
      available: providers.some((p) => p.available),
      providers,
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
          : 'unsupported',
    };
  }
}
