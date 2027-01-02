import { afterAll, describe, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';

const sdk = new StockNodeSDK({ useEnvProxy: true, timeout: 12_000, retry: { maxRetries: 0 } });
afterAll(() => sdk.close());
const range = { startDate: '2024-11-25', endDate: '2024-11-29' };

describe('Node historical data real upstream', () => {
  it('reconstructs Apple FY2024 from specified SEC filings', async () => {
    const [income] = await sdk.financial.income('AAPL', { asOf: '2024-11-01', period: 'annual', pageSize: 1 });
    expect(income).toMatchObject({ reportDate: '2024-09-28', totalRevenue: 391_035_000_000, netProfit: 93_736_000_000,
      source: 'sec', filing: { accessionNumber: '0000320193-24-000123', filedAt: '2024-11-01', unit: 'USD' } });
    const [balance] = await sdk.financial.balance('AAPL', { asOf: '2024-11-01', pageSize: 1 });
    expect(balance).toMatchObject({ reportDate: '2024-09-28', totalAssets: 364_980_000_000 });
  });

  it('reads HK currency metadata and Eastmoney corporate actions', async () => {
    const indicators = await sdk.financial.indicators('00700', { pageSize: 5 }, { source: 'eastmoney' });
    expect(indicators.some((row) => row.reportingCurrency === 'CNY' && row.tradingCurrency === 'HKD')).toBe(true);
    const changes = await sdk.corporate.actions('603392', { type: 'shareChange' });
    expect(changes[0]?.totalShares).toBeGreaterThan(0);
    const buybacks = await sdk.corporate.actions('000858', { type: 'repurchase' });
    expect(buybacks[0]).toMatchObject({ source: 'eastmoney', symbol: '000858.SZ' });
  });

  it('reads the Sina company rights offerings table', async () => {
    const data = await sdk.corporate.actions('000001', { type: 'rights', startDate: '2000-11-06', endDate: '2000-11-06' });
    expect(data).toMatchObject([{ effectiveDate: '2000-11-06', sharesPerShare: 0.3, subscriptionPrice: 8 }]);
  });

  it('reads ECB EXR observations', async () => {
    const entries = await sdk.macro.fx({ ...range, base: 'USD', quote: 'CNY' });
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((row) => row.rate > 5 && row.rate < 10 && row.source === 'ecb')).toBe(true);
  });

  it('matches Shanghai listing dates and daily factors on real trading days', async () => {
    const securities=await sdk.reference.securities({ activeOn:'2024-11-29',exchange:'SSE',status:'listed' });
    expect(securities.find(r=>r.symbol==='600519.SH')?.listDate).toBe('2001-08-27');
    const factors=await sdk.corporate.adjustmentFactors('600519.SH',range);
    expect(factors).toHaveLength(5);
    expect(factors.every(r=>r.factor>0)).toBe(true);
  },30000);
  it('checks public overnight rates and their New York dates', async () => {
    for(const series of ['EFFR','SOFR']){
      const data=await sdk.macro.series(series,{startDate:'2025-01-13',endDate:'2025-01-17'});
      expect(data.map(r=>r.date)).toEqual([13,14,15,16,17].map(d=>'2025-01-'+d));
      expect(data.every(r=>r.value!==null&&r.value>4&&r.value<5)).toBe(true);
    }
  });
  it('reads the Apple split on the first adjusted trading day',async()=>{
    const splits = await sdk.corporate.actions('AAPL', { type: 'split', startDate: '2020-08-31', endDate: '2020-08-31' });
    expect(splits.some((row) => row.type === 'split' && row.ratio === 4)).toBe(true);
  });
});
