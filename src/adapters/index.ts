import { companyAdapters } from './research';
import { eventAdapters, dividendEvents } from './researchEvents';
import { directory, tushareResearch, fmpResearch } from './researchMarkets';
import { newsAdapter } from './researchNews';
import { secHoldings } from './secHoldings';
import { fundHoldings } from './fundHoldings';
import { TushareClient } from './tushareClient';
import type { ActionInput } from './corporateActions';
import type { DividendAction } from '../dataTypes';
import { createStockResearchAdapters } from './stockResearch';
import type { ProviderId, SourceAdapter, SourceRouter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { createNodeQuoteAdapters } from './quotes';
import { createNodeKlineAdapters } from './kline';
import { createNodeBatchAndReferenceAdapters } from './batch';
import { createNodeNewsAdapters } from './news';
import { createNodeFinancialAdapters } from './financial';
import { createNodeCorporateAdapters } from './corporate';
import { createCalendarAdapters } from './calendar';
import { createSecFinancialAdapters } from './secFinancial';
import { createAdditionalActionAdapters } from './corporateActions';
import { createTushareAdapters } from './tushare';
import { createMacroAdapters } from './macro';
import { createAlpacaAdapters, type AlpacaOptions } from './alpaca';
import { createOverseasAdapters, OVERSEAS_PROVIDERS, type OverseasProviderId } from './overseas';

export { createNodeQuoteAdapters, type QuoteBatchInput } from './quotes';
export { createNodeKlineAdapters, type HKHistoryKlineInput, type USHistoryKlineInput } from './kline';
export { createNodeBatchAndReferenceAdapters, parseSinaDividendHtml } from './batch';
export { createNodeNewsAdapters } from './news';
export { createNodeFinancialAdapters, type SymbolFinancialInput } from './financial';
export { createNodeCorporateAdapters, type SymbolCorporateInput } from './corporate';
export { createOverseasAdapters, OVERSEAS_PROVIDERS, type OverseasProviderId };

/**
 * 向 `SourceRouter` 注册 `stock-node-sdk` 全部内置默认数据源适配器（含海外源适配器）。
 */
export function registerDefaultNodeAdapters(
  router: SourceRouter,
  client: NodeHttpClient,
  credentials: {
    tushareToken?: string;
    fmpApiKey?: string;
    fredApiKey?: string;
    alpaca?: AlpacaOptions;
  } = {},
  disabledProviders: readonly ProviderId[] = []
): SourceAdapter<unknown, unknown>[] {
  const all: SourceAdapter<unknown, unknown>[] = [
    ...createStockResearchAdapters(client, disabledProviders),
    ...createNodeQuoteAdapters(client),
    ...createNodeKlineAdapters(client),
    ...createNodeBatchAndReferenceAdapters(client),
    ...createNodeNewsAdapters(client),
    ...createNodeFinancialAdapters(client),
    ...createNodeCorporateAdapters(client),
    ...createCalendarAdapters(client),
    ...createSecFinancialAdapters(client),
    ...createAdditionalActionAdapters(client),
    ...(credentials.tushareToken ? createTushareAdapters(client, credentials.tushareToken) : []),
    ...createMacroAdapters(client, credentials.fredApiKey),
    ...(credentials.alpaca ? createAlpacaAdapters(client, credentials.alpaca) : []),
    ...createOverseasAdapters(client),
  ];
  const api = credentials.tushareToken ? new TushareClient(client, credentials.tushareToken) : undefined;
  const dividends = all.filter((a) => a.capability === 'corporate.actions.dividend') as SourceAdapter<
    ActionInput,
    DividendAction[]
  >[];
  all.push(
    ...companyAdapters(client),
    directory,
    ...eventAdapters(client, api),
    ...dividends.map(dividendEvents),
    newsAdapter(client),
    ...secHoldings(client),
    ...(api ? [...tushareResearch(api), ...fundHoldings(api)] : []),
    ...(credentials.fmpApiKey ? fmpResearch(client, credentials.fmpApiKey) : [])
  );
  for (const adapter of all) {
    router.register({
      ...adapter,
      fetch: (input, context) =>
        client.withRouteSignal(context.signal, () => adapter.fetch(input, context)),
    });
  }
  return all;
}
