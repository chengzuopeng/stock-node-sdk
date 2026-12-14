import { describe, it, expect } from 'vitest';
import StockNodeSDK from '../../../src/index';

describe('StockNodeSDK - Validation and Error Handling', () => {
  describe('SDK 配置', () => {
    it('should use custom baseUrl', () => {
      const customSdk = new StockNodeSDK({ baseUrl: 'https://custom.url' });
      expect(customSdk).toBeInstanceOf(StockNodeSDK);
    });

    it('should use custom timeout', () => {
      const customSdk = new StockNodeSDK({ timeout: 5000 });
      expect(customSdk).toBeInstanceOf(StockNodeSDK);
    });
  });
});
