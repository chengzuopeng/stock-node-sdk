import { randomUUID } from 'node:crypto';
import { InvalidArgumentError } from '../core';
import { quoteClock, type UnifiedQuote } from '../markets';
import { numericFields, projectFields } from '../markets/fields';
import type { StockNodeSDK } from '../sdk';
import { CN_EXCHANGES } from './nodeQuoteService';

export interface SnapshotOptions {
  market?: 'CN' | 'A' | 'HK' | 'US';
  /** Retention in milliseconds. Default 60 seconds, maximum 5 minutes. */
  ttlMs?: number;
}
export interface SnapshotInfo {
  id: string;
  market: string;
  createdAt: string;
  expiresAt: string;
  asOf: { earliest: string; latest: string } | null;
  sources: readonly string[];
  observed: number;
  skipped: number;
  scope: 'observed';
}
interface Snapshot {
  info: SnapshotInfo;
  rows: readonly UnifiedQuote[];
}

/** One immutable universe per query, scoped to the owning SDK, including MCP stdio sessions. */
export class SnapshotService {
  private entries = new Map<string, Snapshot>();
  constructor(private sdk: StockNodeSDK) {}
  clear() {
    this.entries.clear();
  }
  private evict(now: number) {
    for (const [id, entry] of this.entries)
      if (Date.parse(entry.info.expiresAt) <= now) this.entries.delete(id);
  }
  async snapshot(options: SnapshotOptions = {}): Promise<SnapshotInfo> {
    return (await this.create(options)).info;
  }
  async resolve(options: SnapshotOptions & { snapshotId?: string }) {
    if (options.snapshotId === undefined) return { ...(await this.create(options)), cacheHit: false };
    this.evict(Date.now());
    const snapshot = this.entries.get(options.snapshotId);
    if (!snapshot)
      throw new InvalidArgumentError(
        'Unknown or expired snapshotId. Start a new snapshot and restart pagination.'
      );
    if (options.market && this.sdk.markets.get(options.market).id !== snapshot.info.market)
      throw new InvalidArgumentError('snapshotId belongs to another market');
    return { ...snapshot, cacheHit: true };
  }
  private async create({ market: id = 'CN', ttlMs = 60_000 }: SnapshotOptions): Promise<Snapshot> {
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > 300_000)
      throw new InvalidArgumentError('ttlMs must be 1–300000');
    const market = this.sdk.markets.get(id);
    const input =
      market.id === 'CN'
        ? await this.sdk.batch.cn()
        : market.id === 'HK'
          ? await this.sdk.batch.hk()
          : market.id === 'US'
            ? await this.sdk.batch.us()
            : undefined;
    if (!input) throw new InvalidArgumentError('Unsupported snapshot market');
    const created = Date.now();
    const timing = quoteClock(market, 60_000, created);
    const unique = new Map<string, UnifiedQuote>();
    const sources = new Set<string>();
    let min = Infinity,
      max = -Infinity;
    const fields = [...numericFields, 'tradingStatus'] as const;
    for (const row of input) {
      if (
        row.market !== market.id ||
        row.assetType === 'index' ||
        !Number.isFinite(row.price) ||
        row.price <= 0
      )
        continue;
      const symbol = market.normalizeSymbol(row.code, {
        market: market.id,
        exchange: market.id === 'CN' ? CN_EXCHANGES[row.marketId] : undefined,
      });
      if (!symbol) continue;
      const key = symbol.exchange + ':' + symbol.code;
      if (unique.has(key)) continue;
      const timestamp = row.timestamp;
      if (timestamp != null && Number.isFinite(new Date(timestamp).getTime())) {
        min = Math.min(timestamp, min);
        max = Math.max(timestamp, max);
      }
      sources.add(row.source);
      unique.set(
        key,
        Object.freeze({
          ...symbol,
          market: market.id,
          name: row.name,
          price: row.price,
          source: row.source,
          currency: ('currency' in row && row.currency) || market.defaultCurrency,
          changePercent: Number.isFinite(row.changePercent) ? row.changePercent : null,
          timezone: market.timezone,
          timestamp,
          ...timing(row),
          ...projectFields(row, fields),
        })
      );
    }
    const info: SnapshotInfo = Object.freeze({
      id: randomUUID(),
      market: market.id,
      scope: 'observed',
      observed: unique.size,
      skipped: input.length - unique.size,
      asOf: Number.isFinite(min)
        ? Object.freeze({ earliest: new Date(min).toISOString(), latest: new Date(max).toISOString() })
        : null,
      sources: Object.freeze([...sources]),
      createdAt: new Date(created).toISOString(),
      expiresAt: new Date(created + ttlMs).toISOString(),
    });
    const snapshot = { info, rows: Object.freeze([...unique.values()]) };
    this.evict(created);
    while (this.entries.size >= 8) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(info.id, snapshot);
    return snapshot;
  }
}
