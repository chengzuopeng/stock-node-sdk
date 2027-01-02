import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { raceWithAbort } from '../core/abort';
import { isoDate } from '../dateRange';
import type { CnHistoryOptions, CnDailySnapshot } from '../dataTypes';
import { valid } from '../research/common';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { isAShareCode } from '../symbols/infer';
import { mainland } from './exchangeFiles';

const archiveUrl = 'https://data.tdx.com.cn/vipdoc/hsjday.zip';
const maxBytes = 1024 * 1024 * 1024;
const filePattern = /(?:^|\/)(sh|sz|bj)(\d{6})\.day$/i;
const exchangeId = new Map([
  ['sh', 'SSE'],
  ['sz', 'SZSE'],
  ['bj', 'BSE'],
]);

async function download(client: NodeHttpClient, path: string) {
  await client.get<void>(archiveUrl, {
    provider: 'tdx',
    hostFallback: false,
    retry: { maxRetries: 0 },
    async consumeResponse(response, signal) {
      valid(response.body, 'Missing TDX archive');
      const reader = response.body.getReader();
      async function* chunks() {
        let bytes = 0;
        while (true) {
          const { done, value } = await raceWithAbort(signal, reader.read());
          if (done) break;
          bytes += value.byteLength;
          valid(bytes <= maxBytes, 'Oversized TDX download');
          yield value;
        }
      }
      try {
        valid(
          Number(response.headers.get('content-length')) <= maxBytes,
          'Invalid TDX download size'
        );
        await pipeline(chunks(), createWriteStream(path, { flags: 'wx', mode: 0o600 }), { signal });
      } catch (error) {
        // pipeline wraps aborts. Preserve the client's original timeout or cancellation reason.
        signal.throwIfAborted();
        throw error;
      } finally {
        void reader.cancel().catch(() => {});
      }
    },
  });
}

// TDX A-share .day records use little-endian integer fen, float32 CNY and integer shares.
function readDays(
  data: Buffer,
  ref: ReturnType<typeof mainland>,
  q: CnHistoryOptions,
  out: CnDailySnapshot[]
) {
  const first = Number(q.startDate.replaceAll('-', '')),
    last = Number(q.endDate.replaceAll('-', ''));
  let previous = 0;
  for (let off = 0; off < data.length; off += 32) {
    const key = data.readUInt32LE(off);
    valid(key > previous, 'Unordered TDX dates for ' + ref.symbol);
    previous = key;
    if (key < first || key > last) continue;
    const tradeDate = isoDate(String(key));
    const open = data.readUInt32LE(off + 4) / 100,
      high = data.readUInt32LE(off + 8) / 100,
      low = data.readUInt32LE(off + 12) / 100,
      close = data.readUInt32LE(off + 16) / 100,
      amount = data.readFloatLE(off + 20),
      volume = data.readUInt32LE(off + 24);
    valid(
      tradeDate &&
        low > 0 &&
        low <= Math.min(open, close) &&
        high >= Math.max(open, close) &&
        Number.isFinite(amount) &&
        amount >= 0,
      'Invalid TDX trading day for ' + ref.symbol + ' on ' + key
    );
    out.push({
      ...ref,
      tradeDate,
      open,
      high,
      low,
      close,
      amount,
      volume,
      currency: 'CNY',
      source: 'tdx',
      prevClose: null,
      turnoverRate: null,
      peTtm: null,
      pb: null,
      totalMarketCap: null,
      circulatingMarketCap: null,
    });
  }
}

async function parseArchive(path: string, q: CnHistoryOptions, signal?: AbortSignal) {
  const { openPromise } = await import('yauzl');
  const zip = await openPromise(path, { autoClose: false });
  const wanted = q.symbols ? new Set(q.symbols) : undefined;
  const seen = new Set<string>();
  const result: CnDailySnapshot[] = [];
  try {
    valid(zip.entryCount <= 50000, 'Too many TDX archive entries');
    let bytes = 0,
      stocks = 0;
    // Never extract filenames. Process one bounded .day entry at a time.
    for await (const entry of zip.eachEntry()) {
      signal?.throwIfAborted();
      const match = filePattern.exec(entry.fileName);
      if (!match || !isAShareCode(match[2], exchangeId.get(match[1].toLowerCase())!)) continue;
      stocks++;
      const ref = mainland(match[2]);
      if ((q.exchange && ref.exchange !== q.exchange) || (wanted && !wanted.has(ref.symbol)))
        continue;
      const size = entry.uncompressedSize;
      bytes += size;
      valid(
        !seen.has(ref.symbol) &&
          size % 32 === 0 &&
          size <= 2 * 1024 * 1024 &&
          bytes <= maxBytes * 2,
        'Malformed or duplicate TDX file'
      );
      seen.add(ref.symbol);
      const chunks: Buffer[] = [];
      const stream = await zip.openReadStreamPromise(entry);
      for await (const chunk of stream) {
        signal?.throwIfAborted();
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      valid(data.length === size, 'Truncated TDX file');
      readDays(data, ref, q, result);
    }
    valid(stocks > 0, 'No A-share files in TDX archive');
  } finally {
    zip.close();
  }
  return result.sort(
    (a, b) => a.tradeDate.localeCompare(b.tradeDate) || a.symbol.localeCompare(b.symbol)
  );
}

export function tdxHistory(
  client: NodeHttpClient,
  archive?: string
): SourceAdapter<CnHistoryOptions & { market?: string }, CnDailySnapshot[]> {
  return {
    id: 'tdx:batch.cnHistory',
    provider: 'tdx',
    capability: 'batch.cnHistory',
    priority: 10,
    providedFields: new Set([
      'code',
      'symbol',
      'exchange',
      'tradeDate',
      'open',
      'close',
      'high',
      'low',
      'amount',
      'volume',
      'currency',
      'source',
    ]),
    supports: (q) => !q.market || q.market === 'CN',
    async fetch(q, { signal }) {
      if (archive) return parseArchive(archive, q, signal);
      const dir = await mkdtemp(join(tmpdir(), 'stock-tdx-'));
      try {
        const path = join(dir, 'hsjday.zip');
        await download(client, path);
        return await parseArchive(path, q, signal);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
