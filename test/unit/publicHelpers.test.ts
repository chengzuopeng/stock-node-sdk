import { describe, expect, it } from 'vitest';
import { extractJsonFromJsonp, FundService, parseJsVars, StockNodeSDK, TradingCalendarService } from '../../src';

describe('Standalone services and text parsers', () => {
  it('uses the client and router of the owning SDK', async () => {
    const sdk = new StockNodeSDK();
    try {
      const calendar = new TradingCalendarService(sdk.router);
      const funds = new FundService(sdk.client);
      expect(await calendar.nextTradingDay('2026-12-31')).toBe(await sdk.calendar.nextTradingDay('2026-12-31'));
      expect(funds.getFundProfile).toBeTypeOf('function');
    } finally {
      await sdk.close();
    }
  });

  it('extracts only requested literals and parses a JSONP payload without evaluating code', () => {
    const values = parseJsVars<{ prices: number[]; code: string }>(
      'var prices=[1,2]; var other=42; var code=String(42);', ['prices', 'code']
    );
    expect(values).toEqual({ prices: [1, 2] });
    expect(extractJsonFromJsonp('cb({"ok":true});')).toEqual({ ok: true });
    expect(() => extractJsonFromJsonp('cb(String(42))')).toThrow();
  });
});
