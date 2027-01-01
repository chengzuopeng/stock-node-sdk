import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const WINDOW = 30;
const THRESHOLD = 3;
const transient = new Set([
  'network', 'rate_limited', 'server_error', 'access_denied', 'stale', 'unverified', 'empty',
]);

export interface Check {
  key: string;
  status: string;
  durationMs: number;
  date?: string;
  httpStatus?: number;
  source?: string;
  attempted?: string[];
}

export interface Report {
  at: string;
  runId?: string;
  checks: Check[];
}

function countsAsFailure(check: Check) {
  return !['ok', 'renew', 'date_only'].includes(check.status);
}

function severity(check: Check, consecutiveFailures: number) {
  if (check.status === 'ok') return 'ok';
  if (check.status === 'renew') return 'notice';
  if (check.status === 'date_only') return 'warning';
  // Only individual quote providers get a grace period. Market routes,
  // schema checks, current calendars and optional research checks fail fast.
  if (check.key.includes('.quotes.') && transient.has(check.status) && consecutiveFailures < THRESHOLD) {
    return 'warning';
  }
  return 'error';
}

export function summarize(report: Report, previous: Report[]) {
  // GitHub reruns share a run ID. Old history entries without one remain valid.
  const prior = report.runId ? previous.filter(r => r.runId !== report.runId) : previous;
  const history = [...prior.slice(1 - WINDOW), report];
  const summary = report.checks.map(check => {
    const samples = history.flatMap(r => r.checks.filter(c => c.key === check.key));
    const successes = samples.filter(c => c.status === 'ok').length;
    let consecutiveFailures = 0;
    for (let i = samples.length - 1; i >= 0 && countsAsFailure(samples[i]); i--) {
      consecutiveFailures++;
    }
    return {
      ...check,
      level: severity(check, consecutiveFailures),
      consecutiveFailures,
      successes,
      samples: samples.length,
      availabilityPct: Math.round(1000 * successes / samples.length) / 10,
    };
  });
  const failed = summary.some(c => c.level === 'error');
  return { history, latest: { at: report.at, failed, threshold: THRESHOLD, summary } };
}

type Latest = ReturnType<typeof summarize>['latest'];

function markdown({ at, failed, summary }: Latest) {
  return [
    '## Market data checks · ' + (failed ? 'failed' : 'passed') + ' · ' + at,
    '',
    'Availability counts verified results in the last ' + WINDOW + ' runs. ' +
      'Transient provider failures escalate after ' + THRESHOLD + ' consecutive checks.',
    '',
    '| Check | Level | Result | Failure streak | Availability | ms | Data time / date | Route |',
    '| --- | --- | --- | ---: | ---: | ---: | --- | --- |',
    ...summary.map(c => '| ' + [
      c.key, c.level, c.status + (c.httpStatus ? ' HTTP ' + c.httpStatus : ''),
      c.consecutiveFailures, c.availabilityPct + '% (' + c.successes + '/' + c.samples + ')',
      c.durationMs, c.date ?? '—', c.attempted?.join(' → ') || '—',
    ].join(' | ') + ' |'),
    '',
  ].join('\n');
}

async function readHistory(path: string): Promise<Report[]> {
  try {
    const reports: Report[] = JSON.parse(await readFile(path, 'utf8'));
    if (Array.isArray(reports) && reports.every(r =>
      typeof r?.at === 'string' && Array.isArray(r.checks) &&
      r.checks.every(c => typeof c?.key === 'string' && typeof c.status === 'string')
    )) return reports;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    if (!(error instanceof SyntaxError)) throw error;
  }
  console.warn('::warning::Invalid health history. Starting a new window.');
  return [];
}

export async function writeReport(report: Report, directory: string, stepSummary?: string) {
  await mkdir(directory, { recursive: true });
  const path = join(directory, 'history.json');
  const { history, latest } = summarize(report, await readHistory(path));
  await writeFile(path, JSON.stringify(history));
  await writeFile(join(directory, 'latest.json'), JSON.stringify(latest, null, 2));
  if (stepSummary) await appendFile(stepSummary, markdown(latest));
  return latest;
}
