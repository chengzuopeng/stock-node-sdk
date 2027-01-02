import { ccass } from './ccass';
import { disclosures } from './disclosures';
import { nasdaqOptions } from './nasdaqOptions';
import { tdxHistory } from './tdx';
import { directory } from './researchMarkets';
import { directoryAdapter } from './exchangeFiles';
import { publicIndices } from './publicIndices';
import { closeAdapter, factorAdapter } from './publicPrices';
import { publicMacro } from './publicMacro';
import { publicOverseas } from './publicOverseas';
import { companyAdapters } from './research';
import { eventAdapters, dividendEvents } from './researchEvents';
import { newsAdapter } from './researchNews';
import { secHoldings } from './secHoldings';
import { fundHoldings } from './fundHoldings';
import { fundNav } from './fundNav';
import { worldBank } from './worldBank';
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
import { createMacroAdapters } from './macro';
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
  disabledProviders: readonly ProviderId[] = [],
  tdxArchivePath?: string
): SourceAdapter<unknown, unknown>[] {
  const all: SourceAdapter<unknown, unknown>[] = [
    ...createStockResearchAdapters(client, disabledProviders),
    ...createNodeQuoteAdapters(client),
    ...createNodeKlineAdapters(client),
    tdxHistory(client, tdxArchivePath),
    ...createNodeBatchAndReferenceAdapters(client),
    ...createNodeNewsAdapters(client),
    ...createNodeFinancialAdapters(client),
    ...createNodeCorporateAdapters(client),
    ...createCalendarAdapters(client),
    ...createSecFinancialAdapters(client),
    ...createAdditionalActionAdapters(client),
    ...createMacroAdapters(client),
    ...publicMacro(client),
    worldBank(client),
    ...fundNav(client),
    ...publicOverseas(client),
    ...publicIndices(client),
    directoryAdapter(client),
    closeAdapter(client),
    factorAdapter(client, router),
    ...fundHoldings(client),
    ...createOverseasAdapters(client),
    nasdaqOptions(client),
    ccass(client),
    ...disclosures(client),
  ];
  const dividends = all.filter((a) => a.capability === 'corporate.actions.dividend') as SourceAdapter<
    ActionInput,
    DividendAction[]
  >[];
  all.push(
    ...companyAdapters(client),
    directory,
    ...eventAdapters(client),
    ...dividends.map(dividendEvents),
    newsAdapter(client),
    ...secHoldings(client)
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
