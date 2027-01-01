import { StockNodeSDK } from '../src/sdk';
import { getSdkErrorCode, isSdkError } from '../src/core/errors';
import { checkMarket } from './health-probes';
import { writeReport, type Report } from './health-report';

const sdk = new StockNodeSDK({ timeout: 6000 });
const report: Report = { at: new Date().toISOString(), runId: process.env.GITHUB_RUN_ID, checks: [] };
const { checks } = report;
try {
  for (const [market, symbol] of [['CN', '600519'], ['HK', '00700'], ['US', 'AAPL']] as const) {
    checks.push(...await checkMarket(sdk, market, symbol));
  }
  if (process.env.STOCK_SDK_CHECK_RESEARCH === '1') {
    const from = '2025-01-13',
      to = '2025-01-17';
    const probes: [string, () => Promise<string | null>][] = [
      [
        'US.financial.sec',
        async () => {
          const r = await sdk.financial.metrics(
            'US:AAPL',
            { period: 'annual', fields: ['revenue'], asOf: '2024-11-01', limit: 1 },
            { source: 'sec' }
          );
          return r.items[0]?.revenue === 391035000000 ? r.items[0].periodEnd : null;
        },
      ],
      [
        'CN.valuation.eastmoney',
        async () => {
          const r = await sdk.valuation.history(
            'CN:600519',
            { startDate: from, endDate: to, basis: 'provider', fields: ['peTTM'] },
            { source: 'eastmoney' }
          );
          return r.items.length === 5 && r.items.every((v) => v.peTTM != null)
            ? r.items[4].tradeDate
            : null;
        },
      ],
    ];
    if (process.env.FMP_API_KEY)
      probes.push([
        'US.company.fmp',
        async () => {
          const r = await sdk.company.profile('US:AAPL', { sections: ['identity'] }, { source: 'fmp' });
          return r.item?.legalName ? r.evidence[0].fetchedAt : null;
        },
      ]);
    for (const [key, load] of probes) {
      const start = Date.now();
      try {
        const date = await load();
        checks.push({
          key,
          status: date ? 'ok' : 'schema',
          date: date ?? undefined,
          durationMs: Date.now() - start,
        });
      } catch (error) {
        checks.push({
          key,
          status: getSdkErrorCode(error) ?? 'unknown',
          httpStatus: isSdkError(error) ? error.status : undefined,
          durationMs: Date.now() - start,
        });
      }
    }
  }
} finally {
  await sdk.close();
}

const latest = await writeReport(report, '.health', process.env.GITHUB_STEP_SUMMARY);
console.table(latest.summary);
for (const check of latest.summary) {
  if (check.level === 'ok') continue;
  const streak = check.consecutiveFailures ? ' (streak ' + check.consecutiveFailures + ')' : '';
  console.log('::' + check.level + '::' + check.key + ' ' + check.status + streak);
}
if (latest.failed) process.exitCode = 1;
