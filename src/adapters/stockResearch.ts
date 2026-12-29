import type { ProviderId, SourceAdapter } from '../router';
import { BoardService } from '../sdk/boardService';
import { ReferenceService } from '../sdk/referenceService';
import { SentimentService } from '../sdk/sentimentService';
import { normalizeResearchStock } from '../sdk/researchUtils';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type {
  HotBoardOptions,
  HotStockOptions,
  ListingDatesOptions,
  PopularityOptions,
  ShareCapitalOptions,
  StockBoardOptions,
  StockConceptOptions,
} from '../types';

type StockQuery = { market?: string; symbol?: string; codes?: string[] };

// Capability discovery passes a market hint and a sample symbol. Actual queries
// validate every input in the service before making any requests.
function supportsStock({ market, symbol }: StockQuery): boolean {
  if (market && market !== 'A' && market !== 'CN') return false;
  if (!symbol) return true;
  try {
    normalizeResearchStock(symbol);
    return true;
  } catch {
    return false;
  }
}

function adapter<Input extends StockQuery>(
  capability: string,
  provider: 'eastmoney' | 'ths',
  fields: string[],
  fetch: (query: Input) => Promise<unknown[]>,
  supports: (query: Input) => boolean = supportsStock
): SourceAdapter<Input, unknown[]> {
  return {
    id: provider + ':' + capability,
    capability,
    provider,
    priority: 10,
    providedFields: new Set(fields),
    supports,
    fetch,
  };
}

export function createStockResearchAdapters(
  client: NodeHttpClient,
  disabled: readonly ProviderId[]
): SourceAdapter[] {
  const board = new BoardService(client);
  const reference = new ReferenceService(client, !disabled.includes('linkdiary'));
  const sentiment = new SentimentService(client, !disabled.includes('tencent'));

  // These are different classifications. Only the requested one is eligible,
  // even when another provider is preferred or the chosen source fails.
  const concepts = (provider: 'eastmoney' | 'ths') =>
    adapter<{ codes: string[]; options: StockConceptOptions }>(
      'board.concept.byStock',
      provider,
      ['code', 'conceptCode', 'name', 'reason', 'rank', 'isPrecise', 'source'],
      ({ codes, options }) =>
        board.getStockConcepts(codes, { ...options, conceptSource: provider }),
      (query) =>
        supportsStock(query) &&
        (query.options?.conceptSource === undefined || query.options.conceptSource === provider)
    );
  return [
    adapter<{ codes: string[]; options: StockBoardOptions }>(
      'board.byStock',
      'eastmoney',
      ['code', 'name', 'boardCode', 'boardName', 'type', 'rawType', 'rank', 'isPrecise', 'source'],
      ({ codes, options }) => board.getStockBoards(codes, options)
    ),
    concepts('eastmoney'),
    concepts('ths'),
    adapter<{ symbol: string; options: ShareCapitalOptions }>(
      'reference.shareCapital',
      'eastmoney',
      [
        'code',
        'date',
        'totalShares',
        'limitedShares',
        'unlimitedShares',
        'listedAShares',
        'freeShares',
        'changeReason',
        'timestamp',
        'tz',
        'source',
      ],
      ({ symbol, options }) => reference.getShareCapital(symbol, options)
    ),
    adapter<StockQuery & { options: ListingDatesOptions }>(
      'reference.listingDates',
      'eastmoney',
      ['code', 'name', 'exchange', 'listDate', 'timestamp', 'tz', 'source'],
      ({ options }) => reference.getListingDates(options)
    ),
    adapter<StockQuery & { options: PopularityOptions }>(
      'sentiment.popularity',
      'eastmoney',
      [
        'code',
        'name',
        'rank',
        'rankChange',
        'price',
        'change',
        'changePercent',
        'source',
        'quoteSource',
      ],
      ({ options }) => sentiment.getPopularity(options)
    ),
    adapter<StockQuery & { options: HotStockOptions }>(
      'sentiment.hotStocks',
      'ths',
      [
        'code',
        'name',
        'rank',
        'changePercent',
        'hotValue',
        'popularityTag',
        'conceptTags',
        'analysis',
        'source',
      ],
      ({ options }) => sentiment.getHotStocks(options)
    ),
    adapter<StockQuery & { options: HotBoardOptions }>(
      'sentiment.hotBoards',
      'ths',
      [
        'rank',
        'boardCode',
        'boardName',
        'type',
        'changePercent',
        'hotValue',
        'hotTag',
        'relatedEtfCode',
        'relatedEtfName',
        'relatedEtfChangePercent',
        'source',
      ],
      ({ options }) => sentiment.getHotBoards(options)
    ),
  ];
}
