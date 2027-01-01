import { expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';
import { observeMarkets } from './sharedMarketCases';

it('checks shared market fixtures locally without a sibling checkout', async () => {
  expect(await observeMarkets(StockNodeSDK)).toEqual({
    usTickers: ['AAPL', 'BABA', 'BRK.B'],
    cnHoliday: ['closed', 'open', 'closed'],
    hkHalfDay: ['open', 'after_hours'],
    usHalfDay: ['open', 'after_hours', 'closed'],
    adjusted: 'HTTP_ERROR',
    backward: 'HTTP_ERROR',
    raw: [11],
    adjustedMinute: 'HTTP_ERROR',
  });
});
