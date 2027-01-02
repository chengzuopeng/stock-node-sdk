import { adapter } from './research';
import type { IndexEntry } from '../research/types';

const catalogue: IndexEntry[] = [
  {
    indexId: 'CN:CSI:000300',
    name: '沪深300',
    market: 'CN',
    administrator: '中证指数',
    currency: 'CNY',
    returnType: 'price',
    aliases: ['CSI 300', '000300.SH'],
  },
  {
    indexId: 'CN:CSI:000905',
    name: '中证500',
    market: 'CN',
    administrator: '中证指数',
    currency: 'CNY',
    returnType: 'price',
    aliases: ['CSI 500', '000905.SH'],
  },
  {
    indexId: 'CN:CSI:000510',
    name: '中证A500',
    market: 'CN',
    administrator: '中证指数',
    currency: 'CNY',
    returnType: 'price',
    aliases: ['CSI A500', '000510.SH', '中证 A500'],
  },
  {
    indexId: 'CN:CSI:000688',
    name: '科创50',
    market: 'CN',
    administrator: '上海证券交易所、中证指数',
    currency: 'CNY',
    returnType: 'price',
    aliases: ['SSE STAR 50', '000688.SH', '上证科创板50成份指数'],
  },
  {
    indexId: 'CN:CNI:399001',
    name: '深证成指',
    market: 'CN',
    administrator: '深圳证券信息有限公司',
    currency: 'CNY',
    returnType: 'price',
    aliases: ['SZSE Component', '399001.SZ'],
  },
  {
    indexId: 'HK:HSI:HSI',
    name: '恒生指数',
    market: 'HK',
    administrator: 'Hang Seng Indexes',
    currency: 'HKD',
    returnType: 'price',
    aliases: ['Hang Seng Index'],
  },
  {
    indexId: 'US:SPDJI:SPX',
    name: 'S&P 500',
    market: 'US',
    administrator: 'S&P Dow Jones Indices',
    currency: 'USD',
    returnType: 'price',
    aliases: ['^GSPC', '标普500'],
    availableFrom: '1996-01-02',
  },
];
export const directory = adapter(
  'builtin',
  'indices.list',
  ['indexId', 'market', 'aliases'],
  (q) => catalogue.some((s) => s.market === q.market),
  async (q) =>
    catalogue.filter((s) => s.market === q.market).map((s) => ({ ...s, nativeId: s.indexId })),
  100
);
