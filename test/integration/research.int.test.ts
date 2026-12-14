import { afterAll, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src';
const sdk = new StockNodeSDK({ useEnvProxy: true, timeout: 8000, retry: { maxRetries: 0 } });
afterAll(() => sdk.close());
it('SEC reported revenue and accession for Apple FY2024', async () => {
  const result = await sdk.financial.metrics(
    'US:AAPL',
    { period: 'annual', fields: ['revenue'], asOf: '2024-11-01', limit: 1 },
    { source: 'sec' }
  );
  expect(result.items[0]).toMatchObject({ revenue: 391035000000, periodEnd: '2024-09-28' });
  expect(result.evidence.some((e) => e.nativeId === '0000320193-24-000123')).toBe(true);
});
it('HK issuer identity via Eastmoney', async () => {
  const result = await sdk.company.profile(
    'HK:00700',
    { sections: ['identity'] },
    { source: 'eastmoney' }
  );
  expect(result.item?.legalName).toBeTruthy();
});
it('SEC manager 13F information table', async () => {
  const filings = await sdk.holdings.filings('US:CIK:0001067983', {
    startDate: '2025-02-01',
    endDate: '2025-02-28',
  });
  const result = await sdk.holdings.positions(filings.items[0].filingId);
  expect(result.items[0].quantity).toBeGreaterThan(0);
});
it.skipIf(!process.env.TUSHARE_TOKEN)('Tushare single instrument history', async () => {
  const result = await sdk.valuation.history(
    'CN:600519',
    { startDate: '2025-01-13', endDate: '2025-01-17' },
    { source: 'tushare' }
  );
  expect(result.items).toHaveLength(5);
});
it.skipIf(!process.env.FMP_API_KEY)('Authorized FMP issuer profile', async () => {
  const result = await sdk.company.profile('US:AAPL', { sections: ['identity'] }, { source: 'fmp' });
  expect(result.item?.legalName).toMatch(/Apple/);
});
