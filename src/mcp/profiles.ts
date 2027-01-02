import type { MethodSpec } from '../spec/methods';
import { ALL_NODE_METHOD_SPECS } from '../spec/nodeMethods';
import { resolveTierFilter, type ToolTier } from './types';

const groups = {
  market: [
    'options.usChain',
    'indices',
    'quotes',
    'market',
    'kline',
    'calendar',
    'fundFlow',
    'sentiment',
    'search',
    'agent.marketOverview',
    'agent.stockOverview',
    'agent.compareStocks',
  ],
  research: [
    'company',
    'board.byStock',
    'board.concept.byStock',
    'valuation',
    'indices',
    'holdings',
    'calendar.events',
    'financial',
    'news',
    'corporate',
    'reference',
    'search',
    'quotes.get',
    'agent.stockOverview',
    'agent.financialSummary',
    'agent.recentAnnouncements',
    'agent.compareStocks',
  ],
  technical: ['kline', 'chips', 'search', 'quotes.get', 'agent.stockOverview'],
  screening: [
    'batch',
    'market',
    'screener',
    'board',
    'sentiment',
    'search',
    'quotes.get',
    'fundFlow.rank',
    'quotes.cn',
    'kline.signals',
    'kline.withIndicators',
    'agent.compareStocks',
    'agent.screenStocks',
    'agent.marketOverview',
    'agent.sectorPerformance',
  ],
  macro: ['macro', 'calendar.sessions', 'calendar.marketStatus'],
} as const;

export type ToolProfile = keyof typeof groups;
export const TOOL_PROFILES = Object.keys(groups) as ToolProfile[];
export function profileTools(
  profile: ToolProfile,
  specs: MethodSpec[] = ALL_NODE_METHOD_SPECS
): string[] {
  const paths = new Set<string>([...groups[profile], 'capabilities']);
  return specs.flatMap((s) =>
    s.toolName && s.mcp !== false && (paths.has(s.path[0]) || paths.has(s.path.join('.')))
      ? [s.toolName]
      : []
  );
}

export function resolveToolFilter(explicit?: ToolProfile | ToolTier | string[]): ToolTier | string[] {
  if (Array.isArray(explicit)) return resolveTierFilter(explicit, 'STOCK_SDK_MCP_TOOLS');
  const name = (explicit ?? process.env.STOCK_SDK_MCP_TOOLS)?.trim().toLowerCase();
  const profile = TOOL_PROFILES.find((p) => p === name);
  if (profile) return profileTools(profile);
  return resolveTierFilter(explicit as ToolTier | undefined, 'STOCK_SDK_MCP_TOOLS');
}
