# API reference

154 SDK methods and CLI commands · 153 MCP tools · 37 enabled by default

Append a command to `stock-node-sdk`. An asterisk marks a required flag. Use `--help` for options.

[Quotes and bars](/en/api/quotes-kline) · [Indicators and backtesting](/en/api/analysis) · [Request controls](/en/guide/requests)

SDK | Purpose | CLI | MCP
--- | --- | --- | ---
`sdk.quotes.cn` | a share quotes | `quotes cn <codes...>` | `get_a_share_quotes`
`sdk.quotes.cnSimple` | a share simple quotes | `quotes cnSimple <codes...>` | `get_a_share_simple_quotes`
`sdk.quotes.hk` | hk quotes | `quotes hk <codes...>` | `get_hk_quotes`
`sdk.quotes.us` | us quotes | `quotes us <codes...>` | `get_us_quotes`
`sdk.quotes.fund` | fund quotes | `quotes fund <codes...>` | `get_fund_quotes`
`sdk.quotes.fundFlow` | fund flow | `quotes fundFlow <codes...>` | `get_fund_flow`
`sdk.quotes.largeOrder` | panel large order | `quotes largeOrder <codes...>` | `get_panel_large_order`
`sdk.quotes.timeline` | today timeline | `quotes timeline <code>` | `get_today_timeline`
`sdk.codes.cn` | a share code list | `codes cn --simple --market` | `get_a_share_code_list`
`sdk.codes.us` | us code list | `codes us --simple --market` | `get_us_code_list`
`sdk.codes.hk` | hk code list | `codes hk` | `get_hk_code_list`
`sdk.codes.fund` | fund code list | `codes fund` | `get_fund_code_list`
`sdk.batch.cn` | all a share quotes | `batch cn --batchSize --concurrency --market` | `get_all_a_share_quotes`
`sdk.batch.hk` | all hk quotes | `batch hk --batchSize --concurrency` | `get_all_hk_quotes`
`sdk.batch.us` | all us quotes | `batch us --batchSize --concurrency --market` | `get_all_us_quotes`
`sdk.batch.byCodes` | quotes by codes | `batch byCodes <codes...> --batchSize --concurrency` | `get_quotes_by_codes`
`sdk.batch.raw` | raw batch | `batch raw <params>` | —
`sdk.kline.cn` | history kline | `kline cn <symbol> --period --adjust --start --end` | `get_history_kline`
`sdk.kline.cnMinute` | minute kline | `kline cnMinute <symbol> --period --adjust --start --end` | `get_minute_kline`
`sdk.kline.hk` | hk history kline | `kline hk <symbol> --period --adjust --start --end` | `get_hk_history_kline`
`sdk.kline.hkMinute` | hk minute kline | `kline hkMinute <symbol> --period --adjust --start --end --ndays` | `get_hk_minute_kline`
`sdk.kline.us` | us history kline | `kline us <symbol> --period --adjust --start --end` | `get_us_history_kline`
`sdk.kline.usMinute` | us minute kline | `kline usMinute <symbol> --period --adjust --start --end --ndays` | `get_us_minute_kline`
`sdk.kline.withIndicators` | kline with indicators | `kline withIndicators <symbol> --period --adjust --start --end --market --ma --rsi --wr --bias --macd --kdj --boll --cci --atr --obv --roc --dmi --sar --kc` | `get_kline_with_indicators`
`sdk.kline.signals` | kline signals | `kline signals <symbol> --period --adjust --start --end --market --maFast --maSlow` | `get_kline_signals`
`sdk.chips.cn` | chip distribution | `chips cn <symbol> --days --adjust --range --histogram --decimals` | `get_chip_distribution`
`sdk.chips.hk` | hk chip distribution | `chips hk <symbol> --days --adjust --range --histogram --decimals` | `get_hk_chip_distribution`
`sdk.chips.us` | us chip distribution | `chips us <symbol> --days --adjust --range --histogram --decimals` | `get_us_chip_distribution`
`sdk.board.byStock` | stock boards | `board byStock <codes...> --type` | `get_stock_boards`
`sdk.board.concept.byStock` | stock concepts | `board concept byStock <codes...> --conceptSource` | `get_stock_concepts`
`sdk.board.industry.list` | industry list | `board industry list` | `get_industry_list`
`sdk.board.industry.spot` | industry spot | `board industry spot <symbol>` | `get_industry_spot`
`sdk.board.industry.constituents` | industry constituents | `board industry constituents <symbol>` | `get_industry_constituents`
`sdk.board.industry.kline` | industry kline | `board industry kline <symbol> --period --adjust --start --end` | `get_industry_kline`
`sdk.board.industry.minuteKline` | industry minute kline | `board industry minuteKline <symbol> --period` | `get_industry_minute_kline`
`sdk.board.concept.list` | concept list | `board concept list` | `get_concept_list`
`sdk.board.concept.spot` | concept spot | `board concept spot <symbol>` | `get_concept_spot`
`sdk.board.concept.constituents` | concept constituents | `board concept constituents <symbol>` | `get_concept_constituents`
`sdk.board.concept.kline` | concept kline | `board concept kline <symbol> --period --adjust --start --end` | `get_concept_kline`
`sdk.board.concept.minuteKline` | concept minute kline | `board concept minuteKline <symbol> --period` | `get_concept_minute_kline`
`sdk.options.index.spot` | index option spot | `options index spot <product> <contract>` | `get_index_option_spot`
`sdk.options.index.kline` | index option kline | `options index kline <symbol>` | `get_index_option_kline`
`sdk.options.etf.months` | etf option months | `options etf months <cate>` | `get_etf_option_months`
`sdk.options.etf.expireDay` | etf option expire day | `options etf expireDay <cate> <month>` | `get_etf_option_expire_day`
`sdk.options.etf.minute` | etf option minute | `options etf minute <code>` | `get_etf_option_minute`
`sdk.options.etf.dailyKline` | etf option daily kline | `options etf dailyKline <code>` | `get_etf_option_daily_kline`
`sdk.options.etf.fiveDayMinute` | etf option five day minute | `options etf fiveDayMinute <code>` | `get_etf_option_five_day_minute`
`sdk.options.commodity.spot` | commodity option spot | `options commodity spot <variety> <contract>` | `get_commodity_option_spot`
`sdk.options.commodity.kline` | commodity option kline | `options commodity kline <symbol>` | `get_commodity_option_kline`
`sdk.options.cffex.quotes` | cffex option quotes | `options cffex quotes` | `get_cffex_option_quotes`
`sdk.options.lhb` | option lhb | `options lhb <symbol> <date>` | `get_option_lhb`
`sdk.futures.kline` | futures kline | `futures kline <symbol> --period --adjust --start --end` | `get_futures_kline`
`sdk.futures.globalSpot` | global futures spot | `futures globalSpot` | `get_global_futures_spot`
`sdk.futures.globalKline` | global futures kline | `futures globalKline <symbol> --period --adjust --start --end` | `get_global_futures_kline`
`sdk.futures.inventorySymbols` | futures inventory symbols | `futures inventorySymbols` | `get_futures_inventory_symbols`
`sdk.futures.inventory` | futures inventory | `futures inventory <symbol>` | `get_futures_inventory`
`sdk.futures.comexInventory` | comex inventory | `futures comexInventory <symbol>` | `get_comex_inventory`
`sdk.sentiment.popularity` | stock popularity | `sentiment popularity --page --pageSize --includeQuotes` | `get_stock_popularity`
`sdk.sentiment.hotStocks` | hot stocks | `sentiment hotStocks --page --pageSize --includeAnalysis` | `get_hot_stocks`
`sdk.sentiment.hotBoards` | hot boards | `sentiment hotBoards --type --page --pageSize` | `get_hot_boards`
`sdk.fundFlow.individual` | individual fund flow | `fundFlow individual <symbol>` | `get_individual_fund_flow`
`sdk.fundFlow.market` | market fund flow | `fundFlow market` | `get_market_fund_flow`
`sdk.fundFlow.rank` | fund flow rank | `fundFlow rank --indicator --page --pageSize` | `get_fund_flow_rank`
`sdk.fundFlow.sectorRank` | sector fund flow rank | `fundFlow sectorRank --indicator --sectorType --page --pageSize` | `get_sector_fund_flow_rank`
`sdk.fundFlow.sectorHistory` | sector fund flow history | `fundFlow sectorHistory <symbol>` | `get_sector_fund_flow_history`
`sdk.northbound.minute` | northbound minute | `northbound minute <direction> --direction` | `get_northbound_minute`
`sdk.northbound.summary` | northbound flow summary | `northbound summary` | `get_northbound_flow_summary`
`sdk.northbound.holdingRank` | northbound holding rank | `northbound holdingRank` | `get_northbound_holding_rank`
`sdk.northbound.history` | northbound history | `northbound history <direction> --direction --start --end` | `get_northbound_history`
`sdk.northbound.individual` | northbound individual | `northbound individual <symbol>` | `get_northbound_individual`
`sdk.marketEvent.ztPool` | zt pool | `marketEvent ztPool <type> <date>` | `get_zt_pool`
`sdk.marketEvent.stockChanges` | stock changes | `marketEvent stockChanges <type> --page --pageSize` | `get_stock_changes`
`sdk.marketEvent.individualChanges` | individual stock changes | `marketEvent individualChanges <symbol> --date` | `get_individual_stock_changes`
`sdk.marketEvent.individualChangesHistory` | individual stock changes history | `marketEvent individualChangesHistory <symbol> --days` | `get_individual_stock_changes_history`
`sdk.marketEvent.boardChanges` | board changes | `marketEvent boardChanges` | `get_board_changes`
`sdk.marketEvent.unusualFluctuation` | unusual fluctuation | `marketEvent unusualFluctuation --date --start --end --triggered` | `get_unusual_fluctuation`
`sdk.dragonTiger.detail` | dragon tiger detail | `dragonTiger detail --start* --end*` | `get_dragon_tiger_detail`
`sdk.dragonTiger.stockStats` | dragon tiger stock stats | `dragonTiger stockStats <period>` | `get_dragon_tiger_stock_stats`
`sdk.dragonTiger.institution` | dragon tiger institution | `dragonTiger institution --start* --end*` | `get_dragon_tiger_institution`
`sdk.dragonTiger.branchRank` | dragon tiger branch rank | `dragonTiger branchRank <period>` | `get_dragon_tiger_branch_rank`
`sdk.dragonTiger.seatDetail` | dragon tiger seat detail | `dragonTiger seatDetail <symbol> <date>` | `get_dragon_tiger_seat_detail`
`sdk.blockTrade.marketStat` | block trade market stat | `blockTrade marketStat` | `get_block_trade_market_stat`
`sdk.blockTrade.detail` | block trade detail | `blockTrade detail --start --end` | `get_block_trade_detail`
`sdk.blockTrade.dailyStat` | block trade daily stat | `blockTrade dailyStat --start --end` | `get_block_trade_daily_stat`
`sdk.margin.accountInfo` | margin account info | `margin accountInfo` | `get_margin_account_info`
`sdk.margin.targetList` | margin target list | `margin targetList <date>` | `get_margin_target_list`
`sdk.fund.dividendList` | fund dividend list | `fund dividendList` | `get_fund_dividend_list`
`sdk.fund.navHistory` | fund nav history | `fund navHistory <code>` | `get_fund_nav_history`
`sdk.fund.rankHistory` | fund rank history | `fund rankHistory <code>` | `get_fund_rank_history`
`sdk.fund.profile` | fund profile | `fund profile <code>` | `get_fund_profile`
`sdk.fund.theme.getThemeList` | theme list | `fund theme getThemeList` | `get_theme_list`
`sdk.fund.theme.getThemeFunds` | theme funds | `fund theme getThemeFunds <symbol>` | `get_theme_funds`
`sdk.calendar.isTradingDay` | is trading day | `calendar isTradingDay <date>` | `is_trading_day`
`sdk.calendar.nextTradingDay` | next trading day | `calendar nextTradingDay <date>` | `next_trading_day`
`sdk.calendar.prevTradingDay` | prev trading day | `calendar prevTradingDay <date>` | `prev_trading_day`
`sdk.calendar.marketStatus` | market status | `calendar marketStatus <market>` | `get_market_status`
`sdk.reference.shareCapital` | share capital | `reference shareCapital <symbol> --start --end --order --page --pageSize` | `get_share_capital`
`sdk.reference.listingDates` | listing dates | `reference listingDates --symbol --page --pageSize` | `get_listing_dates`
`sdk.reference.dividendDetail` | dividend detail | `reference dividendDetail <symbol>` | `get_dividend_detail`
`sdk.reference.tradingCalendar` | trading calendar | `reference tradingCalendar` | `get_trading_calendar`
`sdk.search` | search | `search <keyword>` | `search`
`sdk.market.snapshot` | create market snapshot | `market snapshot --market --ttlMs` | `create_market_snapshot`
`sdk.agent.stockOverview` | stock overview | `agent stockOverview <symbol>` | `get_stock_overview`
`sdk.agent.compareStocks` | compare stocks | `agent compareStocks <codes...> --fields --sortBy --order --page --pageSize` | `compare_stocks`
`sdk.agent.marketOverview` | market overview | `agent marketOverview --market --snapshotId --pageSize` | `get_market_overview`
`sdk.agent.financialSummary` | financial summary | `agent financialSummary <symbol> --page --pageSize` | `get_financial_summary`
`sdk.agent.recentAnnouncements` | recent announcements | `agent recentAnnouncements <symbol> --page --pageSize` | `get_recent_announcements`
`sdk.agent.sectorPerformance` | sector performance | `agent sectorPerformance --kind --order --page --pageSize` | `get_sector_performance`
`sdk.agent.screenStocks` | screen stocks | `agent screenStocks --market --snapshotId --fields --sortBy --order --page --pageSize --minPrice --maxPrice --minChange --maxChange` | `screen_stocks`
`sdk.screener.query` | query screener | `screener query --market --snapshotId --fields --sortBy --order --page --pageSize --minPrice --maxPrice --minChange --maxChange` | `query_screener`
`sdk.company.profile` | company profile | `company profile <symbol> --sections --language --managementLimit` | `get_company_profile`
`sdk.financial.metrics` | financial metrics | `financial metrics <symbol> --period --fields --limit --asOf` | `get_financial_metrics`
`sdk.valuation.history` | valuation history | `valuation history <symbol> --startDate* --endDate* --fields --basis --frequency --asOf --pageSize --pageToken` | `get_valuation_history`
`sdk.valuation.percentiles` | valuation percentiles | `valuation percentiles <symbol> --startDate --endDate --years --minSamples --allowPartialWindow --fields --basis --frequency --asOf` | `get_valuation_percentiles`
`sdk.calendar.events` | calendar events | `calendar events --symbols* --startDate* --endDate* --asOf --kinds --dateRole --includeEstimated --includeCancelled --pageSize --pageToken` | `get_calendar_events`
`sdk.indices.list` | list indices | `indices list --market* --family --query --pageSize --pageToken` | `list_indices`
`sdk.indices.constituents` | index constituents | `indices constituents <indexId> --on --asOf --match --maxLagDays --weights --pageSize --pageToken` | `get_index_constituents`
`sdk.indices.changes` | index changes | `indices changes <indexId> --startDate* --endDate* --asOf --mode --pageSize --pageToken` | `get_index_changes`
`sdk.holdings.filings` | list holding filings | `holdings filings <holderId> --startDate* --endDate* --asOf --form --pageSize --pageToken` | `list_holding_filings`
`sdk.holdings.positions` | holding positions | `holdings positions <filingId> --securityClass --pageSize --pageToken` | `get_holding_positions`
`sdk.holdings.bySecurity` | holdings by security | `holdings bySecurity <symbol> --holderIds* --periodEnd* --asOf --pageSize --pageToken` | `get_holdings_by_security`
`sdk.news.stock` | stock news | `news stock <symbol> --startDate --endDate --language --kinds --mode --includeAnnouncements --limit --pageToken` | `get_stock_news`
`sdk.capabilities.list` | list capabilities | `capabilities list` | `list_capabilities`
`sdk.capabilities.describe` | describe capability | `capabilities describe <capability> --market --symbol --period --adjust --startDate --endDate --extended --series --indicator --exchange --status --indexId --weights --on --mode --kind --section --holderId --filingId --fields --asOf` | `describe_capability`
`sdk.capabilities.check` | check capability | `capabilities check <capability> --market --symbol --period --adjust --startDate --endDate --extended --series --indicator --exchange --status --indexId --weights --on --mode --kind --section --holderId --filingId --fields --asOf` | `check_capability`
`sdk.quotes.get` | quotes | `quotes get <codes...> --fields --freshness --maxAge --allowStale` | `get_quotes`
`sdk.kline.history` | kline history | `kline history --symbol* --market --exchange --period --adjust --startDate --endDate` | `get_kline_history`
`sdk.kline.minute` | kline minute | `kline minute --symbol* --market --period --adjust --startDate --endDate --ndays --extended` | `get_kline_minute`
`sdk.kline.intraday` | kline intraday | `kline intraday --symbol* --market --startDate --endDate --ndays --extended` | `get_kline_intraday`
`sdk.kline.batch` | kline batch | `kline batch <codes...> --period --adjust --startDate --endDate --concurrency` | `get_kline_batch`
`sdk.financial.indicators` | financial indicators | `financial indicators <symbol> --page --pageSize` | `get_financial_indicators`
`sdk.financial.income` | income statement | `financial income <symbol> --page --pageSize --asOf --period` | `get_income_statement`
`sdk.financial.balance` | balance sheet | `financial balance <symbol> --page --pageSize --asOf` | `get_balance_sheet`
`sdk.financial.cashflow` | cashflow statement | `financial cashflow <symbol> --page --pageSize --asOf --period` | `get_cashflow_statement`
`sdk.financial.forecast` | performance forecast | `financial forecast --symbol --reportDate --page --pageSize` | `get_performance_forecast`
`sdk.financial.express` | performance express | `financial express --symbol --reportDate --page --pageSize` | `get_performance_express`
`sdk.news.flash` | market news flash | `news flash --page --pageSize` | `get_market_news_flash`
`sdk.news.announcements` | stock announcements | `news announcements --symbol --keyword --page --pageSize` | `get_stock_announcements`
`sdk.corporate.topHolders` | top shareholders | `corporate topHolders <symbol> --page --pageSize` | `get_top_shareholders`
`sdk.corporate.holderCount` | shareholder count | `corporate holderCount <symbol> --page --pageSize` | `get_shareholder_count`
`sdk.bond.convertibleList` | convertible bond list | `bond convertibleList --page --pageSize` | `get_convertible_bond_list`
`sdk.calendar.sessions` | trading sessions | `calendar sessions --startDate* --endDate --market` | `get_trading_sessions`
`sdk.batch.cnHistory` | cn history batch | `batch cnHistory --startDate* --endDate* --exchange --symbols` | `get_cn_history_batch`
`sdk.options.usChain` | us option chain | `options usChain <symbol> --expiration* --side --minStrike --maxStrike` | `get_us_option_chain`
`sdk.company.disclosures` | company disclosures | `company disclosures <symbol> --startDate* --endDate* --keyword --page --pageSize` | `get_company_disclosures`
`sdk.holdings.ccass` | ccass holdings | `holdings ccass <symbol> --date* --compareDate --participantId` | `get_ccass_holdings`
`sdk.batch.cnDaily` | cn daily snapshot | `batch cnDaily --tradeDate* --exchange --includeValuation` | `get_cn_daily_snapshot`
`sdk.reference.securities` | security master | `reference securities --exchange --activeOn --status` | `get_security_master`
`sdk.reference.indexWeights` | index constituent weights | `reference indexWeights <index> --startDate* --endDate*` | `get_index_constituent_weights`
`sdk.corporate.actions` | corporate actions | `corporate actions <symbol> --type* --startDate --endDate` | `get_corporate_actions`
`sdk.corporate.adjustmentFactors` | cn adjustment factors | `corporate adjustmentFactors <symbol> --startDate --endDate` | `get_cn_adjustment_factors`
`sdk.macro.fx` | fx reference rates | `macro fx --base* --quote* --startDate* --endDate*` | `get_fx_reference_rates`
`sdk.macro.series` | macro series | `macro series <series> --startDate --endDate --asOf` | `get_macro_series`
`sdk.macro.indicators` | annual indicators | `macro indicators --economies* --indicator* --startYear* --endYear*` | `get_annual_indicators`
