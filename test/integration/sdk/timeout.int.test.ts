import { describe, it, expect } from 'vitest';
import StockNodeSDK from '../../../src/index';

describe('StockNodeSDK - Timeout (integration)', () => {
  it('should throw error when request times out', async () => {
    const slowSdk = new StockNodeSDK({ timeout: 1 });
    await expect(slowSdk.quotes.cn(['sz000858'])).rejects.toThrow();
  });
});
