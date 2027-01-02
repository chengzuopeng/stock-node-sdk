import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../mocks/server';
import { StockNodeSDK } from '../../src/sdk';

const createSdk = () => new StockNodeSDK({ retry: { maxRetries: 0 } });

describe('Corporate actions', () => {
  it('parses the Sina rights table and converts quantities from per ten shares', async () => {
    server.use(http.get('https://vip.stock.finance.sina.com.cn/corp/go.php/vISSUE_ShareBonus/stockid/000001.phtml', () => HttpResponse.html(`
      <title>Ping An Bank(000001)</title><table id="sharebonus_2"><tbody><tr>
      <td>2000-10-23</td><td>3</td><td>8</td><td>1551850000</td><td>2000-11-06</td><td>2000-11-03</td>
      <td>2000-11-07 00:00:00</td><td>2000-11-20</td><td>2000-12-08</td><td></td><td><a>details</a></td>
      </tr></tbody></table>`)));
    const sdk = createSdk();
    await expect(sdk.corporate.actions('000001', { type: 'rights', startDate: '2000-11-06' })).resolves.toMatchObject([{
      type: 'rights', symbol: '000001.SZ', announcementDate: '2000-10-23', effectiveDate: '2000-11-06', sharesPerShare: 0.3,
      subscriptionPrice: 8, subscriptionStartDate: '2000-11-07', source: 'sina',
    }]);
    await expect(sdk.corporate.actions('000001', { type: 'rights', endDate: '2000-10-30' })).resolves.toEqual([]);
  });

  it('separates proposed buyback limits from executed quantities and keeps previous share capital', async () => {
    server.use(
      http.get('https://datacenter-web.eastmoney.com/api/data/v1/get', () => HttpResponse.json({ result: { pages: 1, data: [
        { DIM_SCODE: '603392', REPURPROGRESS: '001', UPDATEDATE: '2025-01-10', REPURAMOUNT: 30_000_000, REPURNUM: 10_000_000 },
        { DIM_SCODE: '603392', REPURPROGRESS: '006', UPDATEDATE: '2025-02-15', REPURAMOUNT: 5_000_000, REPURNUM: 500_000 },
      ] } })),
      http.get('https://datacenter.eastmoney.com/securities/api/data/v1/get', () => HttpResponse.json({ result: { pages: 1, data: [
        { SECUCODE: '603392.SH', END_DATE: '2025-03-25', TOTAL_SHARES: 200_000_000, CHANGE_REASON: '增发' },
        { SECUCODE: '603392.SH', END_DATE: '2024-12-31', TOTAL_SHARES: 190_000_000 },
      ] } })),
    );
    const sdk = createSdk();
    expect(await sdk.corporate.actions('603392', { type: 'repurchase' })).toMatchObject([
      { announcementDate: '2025-02-15', status: '完成实施', shares: 500_000, amount: 5_000_000 },
      { announcementDate: '2025-01-10', status: '董事会预案', shares: null, amount: null },
    ]);
    await expect(sdk.corporate.actions('603392.SH', { type: 'shareChange', startDate: '2025-01-01' }))
      .resolves.toMatchObject([{ effectiveDate: '2025-03-25', previousShares: 190_000_000, totalShares: 200_000_000 }]);
  });
});
