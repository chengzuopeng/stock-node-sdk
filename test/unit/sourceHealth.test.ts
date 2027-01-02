import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { SdkError } from '../../src/core/errors';
import { checkMarket } from '../../scripts/health-probes';
import { summarize, writeReport, type Report } from '../../scripts/health-report';

const key = 'US.quotes.nasdaq';
function sample(status: string, name = key): Report {
  return { at: '2027-01-01T03:00:00.000Z', checks: [{ key: name, status, durationMs: 4 }] };
}

describe('Health policy and history', () => {
  it.each(['network', 'rate_limited', 'stale', 'empty', 'unverified', 'access_denied', 'server_error'])(
    'warns on a transient %s failure, escalates the third and resets on recovery',
    status => {
      const first = summarize(sample(status), []);
      expect(first.latest).toMatchObject({ failed: false, summary: [{ level: 'warning', consecutiveFailures: 1 }] });
      const second = summarize(sample('network'), first.history);
      expect(second.latest.failed).toBe(false);
      const third = summarize(sample(status), second.history);
      expect(third.latest).toMatchObject({ failed: true, summary: [{ level: 'error', consecutiveFailures: 3 }] });
      const recovered = summarize(sample('ok'), third.history);
      expect(recovered.latest.summary[0]).toMatchObject({ consecutiveFailures: 0, availabilityPct: 25, successes: 1, samples: 4 });
      expect(summarize(sample(status), recovered.history).latest.failed).toBe(false);
    }
  );

  it('separates sources, bounds history and counts a rerun once', () => {
    const old = Array.from({ length: 35 }, () => sample('ok'));
    const run = { ...sample('network'), runId: '123' };
    const { history, latest } = summarize(run, [...old, sample('empty', 'US.quotes.sina'), run]);
    expect(history).toHaveLength(30);
    expect(latest.summary[0]).toMatchObject({ samples: 29, successes: 28, consecutiveFailures: 1, availabilityPct: 96.6 });
  });

  it.each([
    ['US.market.auto', 'empty'], ['US.market.auto', 'network'], ['US.market.auto', 'stale'],
    ['CN.calendar.2027', 'expired'], [key, 'schema'], [key, 'unknown'], ['US.financial.sec', 'network'],
  ])('immediately fails %s when status is %s', (name, status) => {
    expect(summarize(sample(status, name), []).latest.failed).toBe(true);
  });

  it('keeps date-only closures and next-year reminders non-blocking across runs', () => {
    for (const report of [sample('date_only'), sample('renew', 'CN.calendar.2028')]) {
      const { latest } = summarize(report, [report, report, report]);
      expect(latest.failed).toBe(false);
      expect(latest.summary[0]).toMatchObject({ consecutiveFailures: 0, successes: 0 });
    }
  });

  it('recovers from invalid cached JSON and appends to an existing summary', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'health-cache-'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const output = join(dir, 'summary.md');
      await writeFile(output, 'First step\n');
      await writeFile(join(dir, 'history.json'), '{');
      const latest = await writeReport(sample('network'), dir, output);
      expect(latest.summary[0]).toMatchObject({ level: 'warning', samples: 1 });
      expect(warn).toHaveBeenCalledOnce();
      expect(await readFile(output, 'utf8')).toMatch(/^First step\n## Market data checks/);
    } finally {
      warn.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes a job summary and both JSON reports, even on failure, using legacy history', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'source-health-'));
    try {
      const summary = join(dir, 'step.md');
      const history = join(dir, 'history.json');
      await writeFile(history, JSON.stringify([sample('network'), sample('rate_limited')]));
      const latest = await writeReport(sample('empty'), dir, summary);
      expect(latest.failed).toBe(true);
      expect(JSON.parse(await readFile(join(dir, 'latest.json'), 'utf8'))).toEqual(latest);
      expect(JSON.parse(await readFile(history, 'utf8'))).toHaveLength(3);
      const markdown = await readFile(summary, 'utf8');
      expect(markdown).toContain(key);
      expect(markdown).toContain('0/3');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('Live check paths using offline adapters', () => {
  const instances: StockNodeSDK[] = [];
  afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(instances.splice(0).map(sdk => sdk.close()));
  });

  const close = Date.parse('2026-12-31T21:00:00Z');
  const fault = (code: 'TIMEOUT' | 'HTTP_ERROR' | 'PARSE_ERROR', status?: number) =>
    new SdkError({ code, status, message: 'sensitive upstream error' });

  function fixture(overrides: Record<string, object | Error | null>, now = '2027-01-01T03:03:38Z') {
    vi.useFakeTimers({ now: Date.parse(now), toFake: ['Date'] });
    const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });
    instances.push(sdk);
    for (const adapter of sdk.router.getAdapters('quotes.us')) {
      const source = adapter.provider;
      sdk.router.register({
        ...adapter,
        fetch: async () => {
          const result = overrides[source];
          if (result instanceof Error) throw result;
          if (result === null) return [];
          return [{ market: 'US', code: 'AAPL', price: 100, name: 'Apple', timestamp: close, source, ...result }];
        },
      });
    }
    return checkMarket(sdk, 'US', 'AAPL');
  }

  it('uses the real automatic route, reports failover and sanitizes upstream errors', async () => {
    const checks = await fixture({ tencent: fault('TIMEOUT'), nasdaq: fault('HTTP_ERROR', 429) });
    const { latest } = summarize({ at: new Date().toISOString(), checks }, []);
    expect(latest.failed).toBe(false);
    expect(latest.summary).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'US.market.auto', status: 'ok', source: 'sina', attempted: ['tencent', 'sina'] }),
      expect.objectContaining({ key: 'US.quotes.tencent', status: 'network', level: 'warning' }),
      expect.objectContaining({ key, status: 'rate_limited', httpStatus: 429 }),
    ]));
    expect(JSON.stringify(latest)).not.toContain('sensitive');
  });

  it('skips a stale primary on the automatic route and measures its pinned result separately', async () => {
    const checks = await fixture({ tencent: { timestamp: close - 21 * 60000 } });
    expect(checks.find(c => c.key === 'US.market.auto')).toMatchObject({
      status: 'ok', source: 'sina', attempted: ['tencent', 'sina'],
    });
    expect(checks.find(c => c.key === 'US.quotes.tencent')?.status).toBe('stale');
  });

  it('bases calendar checks on the local exchange year and distinguishes renewal from expiry', async () => {
    const boundary = await fixture({});
    expect(boundary.slice(0, 2).map(c => c.key)).toEqual(['US.calendar.2026', 'US.calendar.2027']);
    const last = await fixture({}, '2028-04-03T15:00:00Z');
    expect(last.slice(0, 2).map(c => c.status)).toEqual(['ok', 'renew']);
    const expired = await fixture({}, '2029-04-03T15:00:00Z');
    expect(expired[0].status).toBe('expired');
  });

  it('fails immediately when the market has no verified result after failover', async () => {
    const checks = await fixture({ tencent: null, sina: fault('TIMEOUT'), cnbc: null, cboe: null,
      eastmoney: { timestamp: close - 3600000 }, nasdaq: { timestamp: null, time: 'Dec 31, 2026' } });
    const { latest } = summarize({ at: new Date().toISOString(), checks }, []);
    expect(latest.summary.find(c => c.key === 'US.market.auto')?.level).toBe('error');
    expect(latest.failed).toBe(true);
  });

  it.each([{ code: 'MSFT' }, { market: 'HK' }, { price: 0 }, { price: NaN }, { name: '  ' }, fault('PARSE_ERROR')])(
    'detects invalid fields before the SDK drops a mismatched row (%j)', async invalid => {
      const checks = await fixture({ nasdaq: invalid });
      expect(checks.find(c => c.key === key)?.status).toBe('schema');
    }
  );

  it.each([
    ['Dec 31, 2026', '2027-01-01T03:03:38Z', 'date_only'],
    ['2026-12-31', '2027-01-01T15:00:00Z', 'date_only'],
    ['20261231', '2027-01-04T12:00:00Z', 'date_only'],
    ['Nov 27, 2026', '2026-11-27T18:01:00Z', 'date_only'],
    ['Dec 30, 2026', '2027-01-01T03:03:38Z', 'unverified'],
    ['Dec 31, 2026', '2026-12-31T17:00:00Z', 'unverified'],
    ['bad time', '2027-01-01T03:03:38Z', 'unverified'],
    ['', '2027-01-01T03:03:38Z', 'unverified'],
  ])('classifies %s at %s without manufacturing a timestamp', async (time, now, status) => {
    const checks = await fixture({ nasdaq: { timestamp: null, time } }, now);
    const check = checks.find(c => c.key === key);
    expect(check?.status).toBe(status);
    const expectedDate = time === 'Nov 27, 2026' ? '2026-11-27' : '2026-12-31';
    expect(check?.date).toBe(status === 'date_only' ? expectedDate : undefined);
  });
});
