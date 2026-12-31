import { describe, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src';
import { hasPublishedSchedule } from '../../src/adapters/exchangeSchedules';

describe('2027 official A-share trading calendar', () => {
  // SSE notice 2026-12-23 (上证函〔2026〕4229号); SZSE published the same dates.
  const weekdayHolidays = [
    '2027-01-01',
    '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12',
    '2027-04-05',
    '2027-05-03', '2027-05-04', '2027-05-05',
    '2027-06-09',
    '2027-09-15',
    '2027-10-01', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
  ];

  it('reports closed on all official weekday holidays at 10:00 Shanghai time', async () => {
    const sdk = new StockNodeSDK();
    try {
      const actual = weekdayHolidays.map(date => sdk.calendar.marketStatus('A', new Date(date + 'T02:00:00Z')));
      expect(actual).toEqual(weekdayHolidays.map(() => 'closed'));
    } finally {
      await sdk.close();
    }
  });

  it('returns official sessions across the year boundary without historical fallback', async () => {
    const sdk = new StockNodeSDK();
    try {
      const sessions = await sdk.calendar.sessions({ startDate: '2026-12-31', endDate: '2027-01-04' }, { source: 'sse' });
      expect(sessions.map(({ date, kind, source }) => [date, kind, source])).toEqual([
        ['2026-12-31', 'regular', 'sse'],
        ['2027-01-01', 'closed', 'sse'],
        ['2027-01-02', 'closed', 'sse'],
        ['2027-01-03', 'closed', 'sse'],
        ['2027-01-04', 'regular', 'sse'],
      ]);
      expect(sessions[4].periods.map(({ open, close }) => [open, close])).toEqual([['09:30', '11:30'], ['13:00', '15:00']]);
    } finally {
      await sdk.close();
    }
  });

  it('matches all 365 sessions and 243 regular trading dates', async () => {
    const sdk = new StockNodeSDK();
    try {
      const sessions = await sdk.calendar.sessions({ market: 'A', startDate: '2027-01-01', endDate: '2027-12-31' }, { source: 'sse' });
      expect(sessions).toHaveLength(365);
      expect(sessions.every(row => row.source === 'sse')).toBe(true);
      const weekends = sessions.filter(row => [0, 6].includes(new Date(row.date).getUTCDay()));
      expect(weekends).toHaveLength(104);
      expect(weekends.every(row => row.kind === 'closed' && row.periods.length === 0)).toBe(true);
      const closedWeekdays = sessions.filter(row => row.kind === 'closed' && ![0, 6].includes(new Date(row.date).getUTCDay()));
      expect(closedWeekdays.map(row => row.date)).toEqual(weekdayHolidays);
      expect(sessions.filter(row => row.kind === 'regular')).toHaveLength(243);
      expect(sessions.filter(row => row.kind === 'half_day')).toHaveLength(0);
    } finally {
      await sdk.close();
    }
  });

  it('reopens after each holiday and keeps compensated work weekends closed', async () => {
    const sdk = new StockNodeSDK();
    try {
      for (const date of ['2027-01-04', '2027-02-15', '2027-04-06', '2027-05-06', '2027-06-10', '2027-09-16', '2027-10-08']) {
        expect(sdk.calendar.marketStatus('A', new Date(date + 'T02:00:00Z'))).toBe('open');
      }
      for (const date of ['2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09']) {
        expect(sdk.calendar.marketStatus('A', new Date(date + 'T02:00:00Z'))).toBe('closed');
      }
    } finally {
      await sdk.close();
    }
  });

  it('exposes year coverage to health checks and preserves other markets and unknown years', async () => {
    const sdk = new StockNodeSDK();
    try {
      expect(hasPublishedSchedule('A', '2027')).toBe(true);
      expect(hasPublishedSchedule('A', '2028')).toBe(false);
      expect(sdk.markets.get('CN').calendar('2027-02-05')?.kind).toBe('closed');
      expect(sdk.markets.get('HK').calendar('2027-02-05')?.kind).toBe('half_day');
      expect(sdk.markets.get('US').calendar('2027-02-15')?.kind).toBe('closed');
      expect(hasPublishedSchedule('HK', '2027')).toBe(true);
      expect(hasPublishedSchedule('US', '2027')).toBe(true);
    } finally {
      await sdk.close();
    }
  });
});
