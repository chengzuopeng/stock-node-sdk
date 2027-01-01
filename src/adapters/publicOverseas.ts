import { SaxesParser } from 'saxes';
import { addDays, MARKET_TZ, parseMarketTime, todayInTz, toNumberSafe } from '../core';
import type { SplitAction } from '../dataTypes';
import type { NewsRecord, ValuationRow } from '../research/types';
import type { SourceAdapter } from '../router';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { localDate, valid } from '../research/common';
import { normalizeSymbol } from '../symbols';
import type { ActionInput } from './corporateActions';
import { adapter, day, str, type ProfileData, type Raw } from './research';
import { yahooTicker } from './yahooMinute';

type Split = { date: number; numerator: number; denominator: number };
type Chart = {
  chart: {
    error: unknown;
    result: {
      meta: { symbol: string; exchangeTimezoneName: string };
      events?: { splits?: Record<string, Split> };
    }[];
  };
};
function splits(client: NodeHttpClient): SourceAdapter<ActionInput, SplitAction[]> {
  return {
    id: 'yahoo:corporate.actions.split',
    capability: 'corporate.actions.split',
    provider: 'yahoo',
    priority: 10,
    providedFields: new Set(['effectiveDate', 'ratio']),
    supports({ symbol }) {
      try {
        return normalizeSymbol(symbol).market === 'US' && !!yahooTicker('US', symbol);
      } catch {
        return false;
      }
    },
    async fetch({ symbol, options }) {
      const { code, key } = yahooTicker('US', symbol)!;
      const first = options.startDate ?? '1970-01-01',
        last = options.endDate ?? todayInTz(MARKET_TZ.US);
      const epoch = (d: string) => String(parseMarketTime(d + ' 00:00', MARKET_TZ.US) / 1000);
      const params = new URLSearchParams({
        period1: epoch(first),
        period2: epoch(addDays(last, 1)),
        interval: '1d',
        events: 'splits',
      });
      const url =
        'https://query1.finance.yahoo.com/v8/finance/chart/' +
        encodeURIComponent(key) +
        '?' +
        params;
      const { chart } = await client.get<Chart>(url, {
        provider: 'yahoo',
        responseType: 'json',
        hostFallback: false,
      });
      const data = chart?.result?.[0];
      valid(
        !chart?.error &&
          data?.meta?.symbol === key &&
          data.meta.exchangeTimezoneName === MARKET_TZ.US,
        'Unexpected split history'
      );
      const seen = new Map<string, number>();
      for (const item of Object.values(data.events?.splits ?? {})) {
        const { numerator, denominator, date } = item;
        valid(
          Number.isSafeInteger(date) &&
            Number.isFinite(numerator) &&
            Number.isFinite(denominator) &&
            numerator > 0 &&
            denominator > 0,
          'Invalid split ratio'
        );
        const tradingDay = localDate(MARKET_TZ.US, date * 1000);
        const ratio = numerator / denominator;
        valid(
          Number.isFinite(ratio) &&
            ratio > 0 &&
            (!seen.has(tradingDay) || seen.get(tradingDay) === ratio),
          'Conflicting stock split'
        );
        seen.set(tradingDay, ratio);
      }
      return [...seen].map(([effectiveDate, ratio]) => ({
        type: 'split',
        code,
        symbol,
        name: code,
        source: 'yahoo',
        announcementDate: null,
        effectiveDate,
        ratio,
      }));
    },
  };
}

// Only consume the provider's symbol-specific feed. RSS is a recent window,
// so an absent article is not proof of no news over a requested interval.
function news(client: NodeHttpClient) {
  return adapter<NewsRecord>(
    'yahoo',
    'news.stock',
    ['title', 'url', 'publisher'],
    (q) => ['HK', 'US'].includes(q.market) && (!q.language || q.language === 'en'),
    async (q) => {
      const security = q.security!;
      const ticker = yahooTicker(security.market === 'HK' ? 'HK' : 'US', security.code);
      valid(ticker, 'Invalid feed symbol');
      const params = new URLSearchParams({ s: ticker.key, region: 'US', lang: 'en-US' });
      const xml = await client.get<string>(
        'https://feeds.finance.yahoo.com/rss/2.0/headline?' + params,
        { provider: 'yahoo', hostFallback: false }
      );
      const parser = new SaxesParser();
      const items: NewsRecord[] = [];
      let rss = false,
        fields: Record<string, string> | undefined,
        buffer = '';
      parser.on('doctype', () => valid(false, 'Unexpected RSS document type'));
      parser.on('opentag', (tag) => {
        if (tag.name === 'rss') rss = true;
        if (tag.name === 'item') fields = {};
        buffer = '';
      });
      parser.on('text', (s) => {
        buffer += s;
      });
      parser.on('cdata', (s) => {
        buffer += s;
      });
      parser.on('closetag', (tag) => {
        if (!fields) return;
        if (tag.name !== 'item') {
          if (['title', 'link', 'pubDate', 'guid', 'source'].includes(tag.name))
            fields[tag.name] = buffer.trim();
          return;
        }
        const { title, link, pubDate, guid, source } = fields;
        const stamp = Date.parse(pubDate);
        fields = undefined;
        valid(title && /^https?:\/\//.test(link) && Number.isFinite(stamp), 'Incomplete RSS item');
        items.push({
          title,
          url: link,
          language: 'en',
          publisher: source || 'Yahoo Finance',
          publishedAt: new Date(stamp).toISOString(),
          nativeId: guid || link,
          relatedSecurities: [security],
        });
      });
      parser.write(xml).close();
      valid(rss, 'Expected public RSS feed');
      return Object.assign(items, { sourceTruncated: true });
    }
  );
}

function marketCap(client: NodeHttpClient) {
  return adapter<ValuationRow>(
    'baidu',
    'valuation.history',
    ['marketCap'],
    (q) => q.market === 'US' && !q.asOf && (!q.fields?.length || q.fields.includes('marketCap')),
    async (q) => {
      const code = q.security!.code;
      const params = new URLSearchParams({
        openapi: '1',
        dspName: 'iphone',
        tn: 'tangram',
        client: 'app',
        query: '总市值',
        code,
        word: '',
        resource_id: '51171',
        market: 'us',
        tag: '总市值',
        chart_select: '全部',
        industry_select: '',
        skip_industry: '1',
        finClientType: 'pc',
      });
      type ChartData = { body: unknown[][]; unit?: string; currency?: string };
      type Reply = {
        Result: {
          DisplayData: {
            resultData: {
              tplData: { result: { chartInfo: ChartData[]; currency?: string; code?: string } };
            };
          };
        }[];
      };
      const body = await client.get<Reply>('https://finance.baidu.com/opendata?' + params, {
        provider: 'baidu',
        responseType: 'json',
        hostFallback: false,
      });
      const data = body.Result?.[0]?.DisplayData?.resultData?.tplData?.result;
      const chart = data?.chartInfo?.[0];
      valid(
        Array.isArray(chart?.body) && (!data.code || data.code === code),
        'Unexpected valuation chart'
      );
      const unit = chart.unit || chart.currency || data.currency;
      valid(unit === 'USD' || unit === '美元' || unit === '亿美元', 'Unverified market cap unit');
      return chart.body.flatMap(([date, raw]) => {
        const tradeDate = day(date),
          value = toNumberSafe(raw);
        valid(tradeDate && value !== null && value > 0, 'Invalid market cap point');
        return tradeDate < q.startDate! || tradeDate > q.endDate!
          ? []
          : [
              {
                tradeDate,
                marketCap: value * (unit === '亿美元' ? 1e8 : 1),
                currency: 'USD',
                nativeId: code + ':' + tradeDate,
              },
            ];
      });
    }
  );
}

function profile(client: NodeHttpClient) {
  return adapter<ProfileData>(
    'nasdaq',
    'company.profile',
    ['identity', 'industry', 'business', 'management'],
    (q) => q.market === 'US',
    async (q) => {
      const code = q.security!.code;
      const url =
        'https://api.nasdaq.com/api/company/' + encodeURIComponent(code) + '/company-profile';
      const body = await client.get<{ data: Record<string, Raw> }>(url, {
        provider: 'nasdaq',
        responseType: 'json',
        hostFallback: false,
      });
      const get = (field: string) => str(body.data?.[field]?.value);
      const industry = get('Industry');
      valid(!get('Symbol') || get('Symbol') === code, 'Wrong Nasdaq issuer');
      const people = body.data?.KeyExecutives?.value;
      const management = Array.isArray(people)
        ? people.flatMap((person) => {
            const name = str(person.name),
              role = str(person.title);
            return name && role ? [{ name, role }] : [];
          })
        : undefined;
      valid(
        get('CompanyName') || get('CompanyDescription') || management?.length,
        'Missing Nasdaq profile'
      );
      return [
        {
          nativeId: code,
          url,
          legalName: get('CompanyName'),
          description: get('CompanyDescription'),
          website: get('CompanyUrl'),
          management: management?.length ? management : undefined,
          industry: industry ? [{ scheme: 'Nasdaq', name: industry }] : undefined,
          actualLanguage: 'en',
        },
      ];
    },
    20
  );
}

export function publicOverseas(client: NodeHttpClient) {
  return [splits(client), news(client), marketCap(client), profile(client)];
}
