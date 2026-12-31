import { isoDate } from '../dateRange';

export interface SseYear {
  notice: string;
  closed: readonly string[];
}

/** Add the full year after verifying the exchange notice, never extrapolate festivals. */
const notices: Record<string, SseYear> = {
  '2024': {
    notice: 'https://www.sse.com.cn/disclosure/announcement/general/c/c_20231226_5733939.shtml',
    closed: ['01-01', '02-09/02-17', '04-04/04-06', '05-01/05-05', '06-10', '09-15/09-17', '10-01/10-07'],
  },
  '2025': {
    notice: 'https://www.sse.com.cn/disclosure/announcement/general/c/c_20241223_10767108.shtml',
    closed: ['01-01', '01-28/02-04', '04-04/04-06', '05-01/05-05', '05-31/06-02', '10-01/10-08'],
  },
  '2026': {
    notice: 'https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20251222_10802510.shtml',
    closed: ['01-01/01-03', '02-15/02-23', '04-04/04-06', '05-01/05-05', '06-19', '09-25', '10-01/10-07'],
  },
  '2027': {
    notice: 'https://www.sse.com.cn/disclosure/announcement/general/c/c_20261223_10841920.shtml',
    closed: ['01-01/01-03', '02-05/02-13', '04-03/04-05', '05-01/05-05', '06-09', '09-15', '10-01/10-07'],
  },
};
export function validateSseYear(year: string, data: SseYear) {
  if (
    !/^\d{4}$/.test(year) ||
    !/^https:\/\/www\.sse\.com\.cn\/disclosure\/[\w/]+\.shtml$/.test(data.notice) ||
    !data.closed.length
  )
    throw Error('Missing SSE notice or closures for ' + year);
  let last = '';
  for (const span of data.closed) {
    const [start, end = start, ...extra] = span.split('/');
    if (
      extra.length ||
      !isoDate(year + '-' + start) ||
      !isoDate(year + '-' + end) ||
      end < start ||
      last >= start
    )
      throw Error('Invalid or overlapping SSE closure ' + year + ' ' + span);
    last = end;
  }
  return data;
}
export const SSE = Object.fromEntries(
  Object.entries(notices).map(([year, data]) => [year, validateSseYear(year, data)])
);
