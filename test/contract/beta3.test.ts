import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { NODE_MCP_TOOLS } from '../../src/mcp';
import { NODE_METHOD_SPECS, ALL_NODE_METHOD_SPECS } from '../../src/spec/nodeMethods';
import baseline from './beta3.json';

// Captured from the public stock-node-sdk@0.1.0-beta.3 tarball. Descriptive
// text may evolve, with one explicit retirement of the venue-specific daily feed.
it('preserves all retained Beta 3 MCP tool, tier and parameter contract', () => {
  const byName = new Map(NODE_MCP_TOOLS.map(tool => [tool.name, tool]));
  expect(byName.size).toBe(NODE_MCP_TOOLS.length);
  for (const [name, tier, hash] of baseline.tools) {
    const tool = byName.get(name);
    if (name === 'get_us_feed_daily_bars') {
      expect(tool).toBeUndefined();
      continue;
    }
    expect(tool?.tier, name).toBe(tier);
    const schema = JSON.stringify(tool!.inputSchema, (key, value) =>
      key === 'description' ? undefined : value);
    expect(createHash('sha256').update(schema).digest('hex'), name).toBe(hash);
  }
});

it('keeps DOM transports out of the Node runtime', () => {
  const root = join(__dirname, '../../src');
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts')) continue;
    expect(readFileSync(join(root, file), 'utf8'), file)
      .not.toMatch(/\b(?:window|document|navigator)\s*\.|typeof\s+(?:document|window)\b|scriptMutex|isBrowser/);
  }
});

it('preserves SDK paths, CLI flags, defaults and argument mappings from 20970b5', () => {
  const names = new Map(ALL_NODE_METHOD_SPECS.map(s => [s.path.join('.'), s]));
  expect(names.size).toBe(ALL_NODE_METHOD_SPECS.length);
  for (const [name, digest] of Object.entries(baseline.methods)) {
    const spec = names.get(name);
    if (name === 'kline.usBars') {
      expect(spec).toBeUndefined();
      continue;
    }
    expect(spec, name).toBeDefined();
    const declaration = JSON.stringify(spec, (key, value) =>
      ['desc', 'mcpDesc', 'summary'].includes(key) ? undefined : value);
    expect(createHash('sha256').update(declaration).digest('hex'), name).toBe(digest);
  }
});

// The original Node extensions are covered by the hashes above. Their ownership
// remains local even when stock-sdk no longer carries any Node manifest.
it('keeps the nineteen retained Node extensions in the Node registry', () => {
  const extensions = NODE_METHOD_SPECS.map((spec) => spec.path.join('.'))
    .filter((name) => Object.hasOwn(baseline.methods, name));
  expect(extensions.sort()).toEqual([
    'batch.cnDaily',
    'bond.convertibleList',
    'calendar.sessions',
    'corporate.actions',
    'corporate.adjustmentFactors',
    'corporate.holderCount',
    'corporate.topHolders',
    'financial.balance',
    'financial.cashflow',
    'financial.express',
    'financial.forecast',
    'financial.income',
    'financial.indicators',
    'macro.fx',
    'macro.series',
    'news.announcements',
    'news.flash',
    'reference.indexWeights',
    'reference.securities',
  ]);
});
