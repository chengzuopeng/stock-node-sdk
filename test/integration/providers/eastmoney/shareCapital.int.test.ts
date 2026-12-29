import { describe, expect, it } from 'vitest';
import { StockNodeSDK } from '../../../../src';

describe('东财股本历史实测', () => {
  it('跨页获取美的集团完整历史并校验区间筛选', async ({ onTestFinished }) => {
    const sdk = new StockNodeSDK();
    onTestFinished(() => sdk.close());
    const history = await sdk.reference.shareCapital('000333');
    expect(history.length).toBeGreaterThan(200);
    expect(history.every((item, i) =>
      item.code === '000333' && item.source === 'eastmoney' &&
      (i === 0 || history[i - 1].date > item.date)
    )).toBe(true);
    expect(history[0].totalShares).toBeGreaterThan(0);
    const [older] = await sdk.reference.shareCapital('000333.SZ', {
      endDate: history[200].date, pageSize: 1,
    });
    expect(older).toEqual(history[200]);
  }, 45_000);
});
