# API 索引

154 个 SDK 方法与 CLI 命令 · 153 个 MCP 工具 · 默认启用 37 个

将命令接在 `stock-node-sdk` 后面。星号表示必填选项，用 `--help` 查看取值。

[行情与 K 线](/api/quotes-kline) · [指标、选股与回测](/api/analysis) · [请求治理](/guide/requests)

SDK | 功能 | CLI | MCP
--- | --- | --- | ---
`sdk.quotes.cn` | A股全量行情(含五档) | `quotes cn <codes...>` | `get_a_share_quotes`
`sdk.quotes.cnSimple` | A股简要行情 | `quotes cnSimple <codes...>` | `get_a_share_simple_quotes`
`sdk.quotes.hk` | 港股行情 | `quotes hk <codes...>` | `get_hk_quotes`
`sdk.quotes.us` | 美股行情 | `quotes us <codes...>` | `get_us_quotes`
`sdk.quotes.fund` | 基金行情 | `quotes fund <codes...>` | `get_fund_quotes`
`sdk.quotes.fundFlow` | 资金流向(简版) | `quotes fundFlow <codes...>` | `get_fund_flow`
`sdk.quotes.largeOrder` | 盘口大单占比 | `quotes largeOrder <codes...>` | `get_panel_large_order`
`sdk.quotes.timeline` | 当日分时 | `quotes timeline <code>` | `get_today_timeline`
`sdk.codes.cn` | A股代码列表 | `codes cn --simple --market` | `get_a_share_code_list`
`sdk.codes.us` | 美股代码列表 | `codes us --simple --market` | `get_us_code_list`
`sdk.codes.hk` | 港股代码列表 | `codes hk` | `get_hk_code_list`
`sdk.codes.fund` | 基金代码列表 | `codes fund` | `get_fund_code_list`
`sdk.batch.cn` | 全市场A股行情 | `batch cn --batchSize --concurrency --market` | `get_all_a_share_quotes`
`sdk.batch.hk` | 全市场港股行情 | `batch hk --batchSize --concurrency` | `get_all_hk_quotes`
`sdk.batch.us` | 全市场美股行情 | `batch us --batchSize --concurrency --market` | `get_all_us_quotes`
`sdk.batch.byCodes` | 按代码批量行情 | `batch byCodes <codes...> --batchSize --concurrency` | `get_quotes_by_codes`
`sdk.batch.raw` | 腾讯原始批量 | `batch raw <params>` | —
`sdk.kline.cn` | A股历史K线 | `kline cn <symbol> --period --adjust --start --end` | `get_history_kline`
`sdk.kline.cnMinute` | A股分钟K线/分时 | `kline cnMinute <symbol> --period --adjust --start --end` | `get_minute_kline`
`sdk.kline.hk` | 港股历史K线 | `kline hk <symbol> --period --adjust --start --end` | `get_hk_history_kline`
`sdk.kline.hkMinute` | 港股分钟K线/分时 | `kline hkMinute <symbol> --period --adjust --start --end --ndays` | `get_hk_minute_kline`
`sdk.kline.us` | 美股历史K线 | `kline us <symbol> --period --adjust --start --end` | `get_us_history_kline`
`sdk.kline.usMinute` | 美股分钟K线/分时 | `kline usMinute <symbol> --period --adjust --start --end --ndays` | `get_us_minute_kline`
`sdk.kline.withIndicators` | 带指标K线(--ma 5,10 --macd --kdj --rsi ...) | `kline withIndicators <symbol> --period --adjust --start --end --market --ma --rsi --wr --bias --macd --kdj --boll --cci --atr --obv --roc --dmi --sar --kc` | `get_kline_with_indicators`
`sdk.kline.signals` | 指标信号识别(金叉/死叉/超买超卖/突破/反转) | `kline signals <symbol> --period --adjust --start --end --market --maFast --maSlow` | `get_kline_signals`
`sdk.chips.cn` | A股筹码分布 | `chips cn <symbol> --days --adjust --range --histogram --decimals` | `get_chip_distribution`
`sdk.chips.hk` | 港股筹码分布 | `chips hk <symbol> --days --adjust --range --histogram --decimals` | `get_hk_chip_distribution`
`sdk.chips.us` | 美股筹码分布 | `chips us <symbol> --days --adjust --range --histogram --decimals` | `get_us_chip_distribution`
`sdk.board.byStock` | 个股所属行业、地域、概念及其他标签 | `board byStock <codes...> --type` | `get_stock_boards`
`sdk.board.concept.byStock` | 个股概念及入选理由（东财或同花顺） | `board concept byStock <codes...> --conceptSource` | `get_stock_concepts`
`sdk.board.industry.list` | 行业板块列表 | `board industry list` | `get_industry_list`
`sdk.board.industry.spot` | 行业板块实时指标 | `board industry spot <symbol>` | `get_industry_spot`
`sdk.board.industry.constituents` | 行业板块成分股 | `board industry constituents <symbol>` | `get_industry_constituents`
`sdk.board.industry.kline` | 行业板块K线 | `board industry kline <symbol> --period --adjust --start --end` | `get_industry_kline`
`sdk.board.industry.minuteKline` | 行业板块分时 | `board industry minuteKline <symbol> --period` | `get_industry_minute_kline`
`sdk.board.concept.list` | 概念板块列表 | `board concept list` | `get_concept_list`
`sdk.board.concept.spot` | 概念板块实时指标 | `board concept spot <symbol>` | `get_concept_spot`
`sdk.board.concept.constituents` | 概念板块成分股 | `board concept constituents <symbol>` | `get_concept_constituents`
`sdk.board.concept.kline` | 概念板块K线 | `board concept kline <symbol> --period --adjust --start --end` | `get_concept_kline`
`sdk.board.concept.minuteKline` | 概念板块分时 | `board concept minuteKline <symbol> --period` | `get_concept_minute_kline`
`sdk.options.index.spot` | 股指期权T型报价 | `options index spot <product> <contract>` | `get_index_option_spot`
`sdk.options.index.kline` | 股指期权日K | `options index kline <symbol>` | `get_index_option_kline`
`sdk.options.etf.months` | ETF期权月份 | `options etf months <cate>` | `get_etf_option_months`
`sdk.options.etf.expireDay` | ETF期权到期日 | `options etf expireDay <cate> <month>` | `get_etf_option_expire_day`
`sdk.options.etf.minute` | ETF期权当日分时 | `options etf minute <code>` | `get_etf_option_minute`
`sdk.options.etf.dailyKline` | ETF期权日K | `options etf dailyKline <code>` | `get_etf_option_daily_kline`
`sdk.options.etf.fiveDayMinute` | ETF期权5日分时 | `options etf fiveDayMinute <code>` | `get_etf_option_five_day_minute`
`sdk.options.commodity.spot` | 商品期权T型报价 | `options commodity spot <variety> <contract>` | `get_commodity_option_spot`
`sdk.options.commodity.kline` | 商品期权日K | `options commodity kline <symbol>` | `get_commodity_option_kline`
`sdk.options.cffex.quotes` | 中金所期权当日报价 | `options cffex quotes` | `get_cffex_option_quotes`
`sdk.options.lhb` | 期权龙虎榜 | `options lhb <symbol> <date>` | `get_option_lhb`
`sdk.futures.kline` | 国内期货K线 | `futures kline <symbol> --period --adjust --start --end` | `get_futures_kline`
`sdk.futures.globalSpot` | 全球期货实时行情 | `futures globalSpot` | `get_global_futures_spot`
`sdk.futures.globalKline` | 全球期货K线 | `futures globalKline <symbol> --period --adjust --start --end` | `get_global_futures_kline`
`sdk.futures.inventorySymbols` | 期货库存品种列表 | `futures inventorySymbols` | `get_futures_inventory_symbols`
`sdk.futures.inventory` | 期货库存历史 | `futures inventory <symbol>` | `get_futures_inventory`
`sdk.futures.comexInventory` | COMEX 库存 | `futures comexInventory <symbol>` | `get_comex_inventory`
`sdk.sentiment.popularity` | 东方财富 A 股人气榜前 100 名 | `sentiment popularity --page --pageSize --includeQuotes` | `get_stock_popularity`
`sdk.sentiment.hotStocks` | 同花顺 A 股小时热股榜前 100 名 | `sentiment hotStocks --page --pageSize --includeAnalysis` | `get_hot_stocks`
`sdk.sentiment.hotBoards` | 同花顺热门概念或行业前 20 名 | `sentiment hotBoards --type --page --pageSize` | `get_hot_boards`
`sdk.fundFlow.individual` | 个股资金流历史 | `fundFlow individual <symbol>` | `get_individual_fund_flow`
`sdk.fundFlow.market` | 大盘资金流 | `fundFlow market` | `get_market_fund_flow`
`sdk.fundFlow.rank` | 个股资金流排名 | `fundFlow rank --indicator --page --pageSize` | `get_fund_flow_rank`
`sdk.fundFlow.sectorRank` | 板块资金流排名 | `fundFlow sectorRank --indicator --sectorType --page --pageSize` | `get_sector_fund_flow_rank`
`sdk.fundFlow.sectorHistory` | 单板块历史资金流 | `fundFlow sectorHistory <symbol>` | `get_sector_fund_flow_history`
`sdk.northbound.minute` | 北向/南向分时(--direction north\|south 或位置参数) | `northbound minute <direction> --direction` | `get_northbound_minute`
`sdk.northbound.summary` | 沪深港通资金汇总 | `northbound summary` | `get_northbound_flow_summary`
`sdk.northbound.holdingRank` | 北向持股排行 | `northbound holdingRank` | `get_northbound_holding_rank`
`sdk.northbound.history` | 北向/南向历史(--direction north\|south；--start/--end) | `northbound history <direction> --direction --start --end` | `get_northbound_history`
`sdk.northbound.individual` | 个股北向持仓历史 | `northbound individual <symbol>` | `get_northbound_individual`
`sdk.marketEvent.ztPool` | 涨停股池 | `marketEvent ztPool <type> <date>` | `get_zt_pool`
`sdk.marketEvent.stockChanges` | 盘口异动(type 可传 all 拉全类型) | `marketEvent stockChanges <type> --page --pageSize` | `get_stock_changes`
`sdk.marketEvent.individualChanges` | 个股当日盘口异动 | `marketEvent individualChanges <symbol> --date` | `get_individual_stock_changes`
`sdk.marketEvent.individualChangesHistory` | 个股近N天异动历史(--days 7) | `marketEvent individualChangesHistory <symbol> --days` | `get_individual_stock_changes_history`
`sdk.marketEvent.boardChanges` | 板块异动 | `marketEvent boardChanges` | `get_board_changes`
`sdk.marketEvent.unusualFluctuation` | 监管异动(异常波动预警) | `marketEvent unusualFluctuation --date --start --end --triggered` | `get_unusual_fluctuation`
`sdk.dragonTiger.detail` | 龙虎榜详情(必填 --start/--end) | `dragonTiger detail --start* --end*` | `get_dragon_tiger_detail`
`sdk.dragonTiger.stockStats` | 个股上榜统计 | `dragonTiger stockStats <period>` | `get_dragon_tiger_stock_stats`
`sdk.dragonTiger.institution` | 机构买卖统计(必填 --start/--end) | `dragonTiger institution --start* --end*` | `get_dragon_tiger_institution`
`sdk.dragonTiger.branchRank` | 营业部排行 | `dragonTiger branchRank <period>` | `get_dragon_tiger_branch_rank`
`sdk.dragonTiger.seatDetail` | 个股席位明细 | `dragonTiger seatDetail <symbol> <date>` | `get_dragon_tiger_seat_detail`
`sdk.blockTrade.marketStat` | 大宗交易市场统计 | `blockTrade marketStat` | `get_block_trade_market_stat`
`sdk.blockTrade.detail` | 大宗交易明细 | `blockTrade detail --start --end` | `get_block_trade_detail`
`sdk.blockTrade.dailyStat` | 大宗交易每日统计 | `blockTrade dailyStat --start --end` | `get_block_trade_daily_stat`
`sdk.margin.accountInfo` | 融资融券账户统计 | `margin accountInfo` | `get_margin_account_info`
`sdk.margin.targetList` | 融资融券标的 | `margin targetList <date>` | `get_margin_target_list`
`sdk.fund.dividendList` | 基金分红明细 | `fund dividendList` | `get_fund_dividend_list`
`sdk.fund.navHistory` | 基金历史净值 | `fund navHistory <code>` | `get_fund_nav_history`
`sdk.fund.rankHistory` | 基金同类排名走势 | `fund rankHistory <code>` | `get_fund_rank_history`
`sdk.fund.profile` | 基金深度资料 | `fund profile <code>` | `get_fund_profile`
`sdk.fund.theme.getThemeList` | 主题基金列表 | `fund theme getThemeList` | `get_theme_list`
`sdk.fund.theme.getThemeFunds` | 主题下基金排行 | `fund theme getThemeFunds <symbol>` | `get_theme_funds`
`sdk.calendar.isTradingDay` | 是否交易日 | `calendar isTradingDay <date>` | `is_trading_day`
`sdk.calendar.nextTradingDay` | 下一交易日 | `calendar nextTradingDay <date>` | `next_trading_day`
`sdk.calendar.prevTradingDay` | 上一交易日 | `calendar prevTradingDay <date>` | `prev_trading_day`
`sdk.calendar.marketStatus` | 市场状态 | `calendar marketStatus <market>` | `get_market_status`
`sdk.reference.shareCapital` | A 股股本变动历史 | `reference shareCapital <symbol> --start --end --order --page --pageSize` | `get_share_capital`
`sdk.reference.listingDates` | A 股上市日期及交易所 | `reference listingDates --symbol --page --pageSize` | `get_listing_dates`
`sdk.reference.dividendDetail` | 分红配股明细 | `reference dividendDetail <symbol>` | `get_dividend_detail`
`sdk.reference.tradingCalendar` | 交易日历(原始数组) | `reference tradingCalendar` | `get_trading_calendar`
`sdk.search` | 搜索股票/指数/基金 | `search <keyword>` | `search`
`sdk.market.snapshot` | 获取市场快照 ID、已观测数量、行情时间和过期时间，默认保存 60 秒 | `market snapshot --market --ttlMs` | `create_market_snapshot`
`sdk.agent.stockOverview` | 个股报价与最近 20 根前复权日线的均价和可用范围 | `agent stockOverview <symbol>` | `get_stock_overview`
`sdk.agent.compareStocks` | 跨市场对比报价，默认保持输入顺序，标注缺失证券 | `agent compareStocks <codes...> --fields --sortBy --order --page --pageSize` | `compare_stocks`
`sdk.agent.marketOverview` | 当前市场已获取报价的涨跌家数与涨跌榜，两侧各返回至多 limit 条 | `agent marketOverview --market --snapshotId --pageSize` | `get_market_overview`
`sdk.agent.financialSummary` | 财报摘要，含报告期、披露日期、收入利润、ROE 和报表币种 | `agent financialSummary <symbol> --page --pageSize` | `get_financial_summary`
`sdk.agent.recentAnnouncements` | 按页查询近期公告，在当前页内去重并按发布日期排序，保留原文链接 | `agent recentAnnouncements <symbol> --page --pageSize` | `get_recent_announcements`
`sdk.agent.sectorPerformance` | A 股行业或概念涨跌幅排名及领涨股 | `agent sectorPerformance --kind --order --page --pageSize` | `get_sector_performance`
`sdk.agent.screenStocks` | 在已获取的有效报价中筛选、去重和分页排名，默认按涨跌幅降序 | `agent screenStocks --market --snapshotId --fields --sortBy --order --page --pageSize --minPrice --maxPrice --minChange --maxChange` | `screen_stocks`
`sdk.screener.query` | 在同一快照内筛选和分页，使用 snapshotId 可复现排名 | `screener query --market --snapshotId --fields --sortBy --order --page --pageSize --minPrice --maxPrice --minChange --maxChange` | `query_screener`
`sdk.company.profile` | 中美港股当前发行人资料、上市身份、主营业务、行业及可选管理层。按分组返回来源和缺失原因。 | `company profile <symbol> --sections --language --managementLimit` | `get_company_profile`
`sdk.financial.metrics` | 财务指标与版本依据，金额为报表原币，Pct 为百分数。缺项返回 null。 | `financial metrics <symbol> --period --fields --limit --asOf` | `get_financial_metrics`
`sdk.valuation.history` | 历史估值，单一口径，交易币种市值、滚动 PE、滚动 PS 与 PB。 | `valuation history <symbol> --startDate* --endDate* --fields --basis --frequency --asOf --pageSize --pageToken` | `get_valuation_history`
`sdk.valuation.percentiles` | 估值历史分位，返回可比样本、覆盖率及拒算原因。 | `valuation percentiles <symbol> --startDate --endDate --years --minSamples --allowPartialWindow --fields --basis --frequency --asOf` | `get_valuation_percentiles`
`sdk.calendar.events` | 多证券业绩、分红、解禁及停复牌日历。日期为当地日期，现金按每股原币。 | `calendar events --symbols* --startDate* --endDate* --asOf --kinds --dateRole --includeEstimated --includeCancelled --pageSize --pageToken` | `get_calendar_events`
`sdk.indices.list` | 列出市场已登记的指数、编制方和别名。目录不保证权重可用。 | `indices list --market* --family --query --pageSize --pageToken` | `list_indices`
`sdk.indices.constituents` | 指数成员快照及百分数权重。标普 500 指定 on 按生效日回溯至 1996-01-02，不提供历史权重或公告时点 asOf。 | `indices constituents <indexId> --on --asOf --match --maxLagDays --weights --pageSize --pageToken` | `get_index_constituents`
`sdk.indices.changes` | 公告调仓与相邻完整快照间的增删。观察区间不代表确定的生效日。 | `indices changes <indexId> --startDate* --endDate* --asOf --mode --pageSize --pageToken` | `get_index_changes`
`sdk.holdings.filings` | 按披露日查询基金或 13F 管理人文件。报告期和提交日期独立。 | `holdings filings <holderId> --startDate* --endDate* --asOf --form --pageSize --pageToken` | `list_holding_filings`
`sdk.holdings.positions` | 单份文件原始持仓、股数或本金、市场价值和币种。未知单位留空。 | `holdings positions <filingId> --securityClass --pageSize --pageToken` | `get_holding_positions`
`sdk.holdings.bySecurity` | 在指定机构样本内按期末和可见版本查找持仓，无法确认不等于清仓。 | `holdings bySecurity <symbol> --holderIds* --periodEnd* --asOf --pageSize --pageToken` | `get_holdings_by_security`
`sdk.news.stock` | 按证券检索去重报道，保留媒体、原文、关联证券和更正。 | `news stock <symbol> --startDate --endDate --language --kinds --mode --includeAnnouncements --limit --pageToken` | `get_stock_news`
`sdk.capabilities.list` | 离线列出已注册能力与启用的公开来源 | `capabilities list` | `list_capabilities`
`sdk.capabilities.describe` | 查询能力的源、字段、复权和周期组合与本地健康度 | `capabilities describe <capability> --market --symbol --period --adjust --startDate --endDate --extended --series --indicator --exchange --status --indexId --weights --on --mode --kind --section --holderId --filingId --fields --asOf` | `describe_capability`
`sdk.capabilities.check` | 按市场、周期、复权等条件判断本地能否路由，不请求上游 | `capabilities check <capability> --market --symbol --period --adjust --startDate --endDate --extended --series --indicator --exchange --status --indexId --weights --on --mode --kind --section --holderId --filingId --fields --asOf` | `check_capability`
`sdk.quotes.get` | 跨市场批量行情，按请求顺序返回报价和缺失标的 | `quotes get <codes...> --fields --freshness --maxAge --allowStale` | `get_quotes`
`sdk.kline.history` | 按市场查询历史 K 线，默认严格前复权 | `kline history --symbol* --market --exchange --period --adjust --startDate --endDate` | `get_kline_history`
`sdk.kline.minute` | 三地 1/5/15/30/60 分钟线，默认不复权，量为股，金额为交易币种 | `kline minute --symbol* --market --period --adjust --startDate --endDate --ndays --extended` | `get_kline_minute`
`sdk.kline.intraday` | 按交易所当地时间查询最近交易日的一分钟分时，量为股，金额为交易币种 | `kline intraday --symbol* --market --startDate --endDate --ndays --extended` | `get_kline_intraday`
`sdk.kline.batch` | 按输入顺序获取多只股票的历史 K 线，逐个返回错误，最多 100 只。请限定日期以控制输出大小 | `kline batch <codes...> --period --adjust --startDate --endDate --concurrency` | `get_kline_batch`
`sdk.financial.indicators` | A/HK/US 个股核心财务指标（EPS/ROE/营收/净利/毛利率） | `financial indicators <symbol> --page --pageSize` | `get_financial_indicators`
`sdk.financial.income` | A/HK/US 个股利润表（多报告期） | `financial income <symbol> --page --pageSize --asOf --period` | `get_income_statement`
`sdk.financial.balance` | A/HK/US 个股资产负债表（多报告期） | `financial balance <symbol> --page --pageSize --asOf` | `get_balance_sheet`
`sdk.financial.cashflow` | A/HK/US 个股现金流量表（多报告期） | `financial cashflow <symbol> --page --pageSize --asOf --period` | `get_cashflow_statement`
`sdk.financial.forecast` | 业绩预告列表（可按代码或报告期筛选） | `financial forecast --symbol --reportDate --page --pageSize` | `get_performance_forecast`
`sdk.financial.express` | 业绩快报列表（可按代码或报告期筛选） | `financial express --symbol --reportDate --page --pageSize` | `get_performance_express`
`sdk.news.flash` | 7×24 实时财经快讯（东财 + 新浪双源容错） | `news flash --page --pageSize` | `get_market_news_flash`
`sdk.news.announcements` | A/HK/US 上市公司公告（东财/巨潮 + 港交所披露易 + SEC EDGAR） | `news announcements --symbol --keyword --page --pageSize` | `get_stock_announcements`
`sdk.corporate.topHolders` | 个股十大流通股东 | `corporate topHolders <symbol> --page --pageSize` | `get_top_shareholders`
`sdk.corporate.holderCount` | 个股股东户数与筹码集中度变化 | `corporate holderCount <symbol> --page --pageSize` | `get_shareholder_count`
`sdk.bond.convertibleList` | 可转债发行与条款列表 | `bond convertibleList --page --pageSize` | `get_convertible_bond_list`
`sdk.calendar.sessions` | A 股、港股和美股的交易所日历及半日市 | `calendar sessions --startDate* --endDate --market` | `get_trading_sessions`
`sdk.batch.cnHistory` | 按日期从通达信全市场日线压缩包读取 A 股不复权行情，调用时将下载大型文件 | `batch cnHistory --startDate* --endDate* --exchange --symbols` | `get_cn_history_batch`
`sdk.options.usChain` | 按到期日查询 Nasdaq 美股标准期权链，延时报价，权利金单位为美元每股。隐含波动率和希腊值返回 null | `options usChain <symbol> --expiration* --side --minStrike --maxStrike` | `get_us_option_chain`
`sdk.company.disclosures` | 按上市地披露日期查询中美港公司公告、监管文件与原文链接，区间最多 366 天 | `company disclosures <symbol> --startDate* --endDate* --keyword --page --pageSize` | `get_company_disclosures`
`sdk.holdings.ccass` | 查询港股 CCASS 参与者持股及两日变动，按参与者编号匹配 | `holdings ccass <symbol> --date* --compareDate --participantId` | `get_ccass_holdings`
`sdk.batch.cnDaily` | A 股最近一次收盘快照与同日估值，逐条核验交易日 | `batch cnDaily --tradeDate* --exchange --includeValuation` | `get_cn_daily_snapshot`
`sdk.reference.securities` | 交易所公布的 A 股名录，含沪深退市、深市暂停上市及北交所在市证券 | `reference securities --exchange --activeOn --status` | `get_security_master`
`sdk.reference.indexWeights` | 沪深 300、中证 500、中证 A500、科创 50 最新权重与深证成指定期权重，按文件实际日期过滤 | `reference indexWeights <index> --startDate* --endDate*` | `get_index_constituent_weights`
`sdk.corporate.actions` | 分红、回购、配股、股本变动或拆合股 | `corporate actions <symbol> --type* --startDate --endDate` | `get_corporate_actions`
`sdk.corporate.adjustmentFactors` | A 股日度后复权累计因子，仅返回实际交易日 | `corporate adjustmentFactors <symbol> --startDate --endDate` | `get_cn_adjustment_factors`
`sdk.macro.fx` | ECB 日度参考汇率和欧元交叉汇率，Frankfurter 备用源也限定 ECB 口径 | `macro fx --base* --quote* --startDate* --endDate*` | `get_fx_reference_rates`
`sdk.macro.series` | 美国公开利率和月度就业、物价指标，仅当前修订值 | `macro series <series> --startDate --endDate --asOf` | `get_macro_series`
`sdk.macro.indicators` | 按经济体和年份查询世界银行年度指标，返回最新修订值、单位和数据集更新日期，缺失值为 null | `macro indicators --economies* --indicator* --startYear* --endYear*` | `get_annual_indicators`
