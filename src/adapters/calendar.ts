import { addDays, UpstreamError } from '../core';
import { tencent } from '../providers';
import type { SourceAdapter } from '../router';
import type { TradingSession } from '../dataTypes';
import { isoDate } from '../dateRange';
import type { CalendarInput } from '../sdk/tradingCalendarService';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { buildTradingSession, getPublishedSession, hasPublishedSchedule } from './exchangeSchedules';

/** Exchange-published schedules and the LinkDiary A-share historical calendar. */
export function createCalendarAdapters(client: NodeHttpClient): SourceAdapter<unknown, unknown>[] {
  const fields = new Set(['market', 'date', 'tz', 'kind', 'periods']);
  const official: SourceAdapter<CalendarInput, TradingSession[]>[] = [
    { market: 'A', provider: 'sse' },
    { market: 'HK', provider: 'hkex' },
    { market: 'US', provider: 'nyse' },
  ].map(({ market, provider }) => ({
    id: `${provider}:calendar.sessions`, capability: 'calendar.sessions', provider, priority: 10,
    providedFields: fields,
    supports: (input) => market === input.market && input.dates.every((date) => hasPublishedSchedule(input.market, date)),
    fetch: async (input) => input.dates.map((date) => {
      const session = market === input.market && getPublishedSession(input.market, date);
      if (!session) throw new UpstreamError(`Exchange schedule unavailable for ${input.market} ${date}`);
      return session;
    }),
  }));
  const historical: SourceAdapter<CalendarInput, TradingSession[]> = {
    id: 'linkdiary:calendar.sessions', capability: 'calendar.sessions', provider: 'linkdiary', priority: 20,
    providedFields: fields,
    supports: ({ market }) => market === 'A',
    fetch: async ({ market, dates }) => {
      if (market !== 'A') throw new UpstreamError(`Historical A-share calendar unavailable for ${market}`);
      const calendar = (await tencent.getTradingCalendar(client)).map(isoDate).filter((date) => date !== null).sort();
      if (calendar.length === 0) throw new UpstreamError('Empty historical A-share calendar', 'linkdiary');
      // The historical feed lists open dates only. The weekend next to its
      // first Monday / last Friday is known, even at a calendar-year boundary.
      const first = calendar[0];
      const last = calendar[calendar.length - 1];
      const from = new Date(first).getUTCDay() === 1 ? addDays(first, -2) : first;
      const to = new Date(last).getUTCDay() === 5 ? addDays(last, 2) : last;
      if (dates[0] < from || dates[dates.length - 1] > to) {
        throw new UpstreamError('Requested dates are outside the historical A-share calendar', 'linkdiary');
      }
      const openDates = new Set(calendar);
      return dates.map((date) => buildTradingSession(market, date, openDates.has(date) ? 'regular' : 'closed', 'linkdiary'));
    },
  };
  return [...official, historical] as SourceAdapter<unknown, unknown>[];
}
