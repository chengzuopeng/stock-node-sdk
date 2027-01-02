# Tool directory

154 SDK methods and CLI commands · 153 MCP tools · 37 enabled by default

[JSON Schema](/tools.json) · [Playground](/playground/index.html)

Profile | Tools
--- | ---
`core` | 37
`market` | 47
`research` | 43
`technical` | 21
`screening` | 36
`macro` | 8
`full` | 153

Required inputs are marked with an asterisk. All tools are in full.

Tool | SDK | Profiles | Inputs
--- | --- | --- | ---
`get_a_share_quotes` | `quotes.cn` | core, market, screening | `codes*`
`get_a_share_simple_quotes` | `quotes.cnSimple` | market | `codes*`
`get_hk_quotes` | `quotes.hk` | core, market | `codes*`
`get_us_quotes` | `quotes.us` | core, market | `codes*`
`get_fund_quotes` | `quotes.fund` | core, market | `codes*`
`get_fund_flow` | `quotes.fundFlow` | market | `codes*`
`get_panel_large_order` | `quotes.largeOrder` | market | `codes*`
`get_today_timeline` | `quotes.timeline` | core, market | `code*`
`get_a_share_code_list` | `codes.cn` | full | `simple, market`
`get_us_code_list` | `codes.us` | full | `simple, market`
`get_hk_code_list` | `codes.hk` | full | —
`get_fund_code_list` | `codes.fund` | full | —
`get_all_a_share_quotes` | `batch.cn` | screening | `batchSize, concurrency, market`
`get_all_hk_quotes` | `batch.hk` | screening | `batchSize, concurrency`
`get_all_us_quotes` | `batch.us` | screening | `batchSize, concurrency, market`
`get_quotes_by_codes` | `batch.byCodes` | screening | `codes*, batchSize, concurrency`
`get_history_kline` | `kline.cn` | core, market, technical | `symbol*, period, adjust, startDate, endDate`
`get_minute_kline` | `kline.cnMinute` | core, market, technical | `symbol*, period, adjust, startDate, endDate`
`get_hk_history_kline` | `kline.hk` | core, market, technical | `symbol*, period, adjust, startDate, endDate`
`get_hk_minute_kline` | `kline.hkMinute` | market, technical | `symbol*, period, adjust, startDate, endDate, recentDays`
`get_us_history_kline` | `kline.us` | core, market, technical | `symbol*, period, adjust, startDate, endDate`
`get_us_minute_kline` | `kline.usMinute` | market, technical | `symbol*, period, adjust, recentDays`
`get_kline_with_indicators` | `kline.withIndicators` | core, market, technical, screening | `symbol*, market, period, adjust, startDate, endDate, indicators`
`get_kline_signals` | `kline.signals` | core, market, technical, screening | `symbol*, period, adjust, startDate, endDate, market, maFast, maSlow`
`get_chip_distribution` | `chips.cn` | core, technical | `symbol*, days, adjust, range, includeHistogram, decimals`
`get_hk_chip_distribution` | `chips.hk` | technical | `symbol*, days, adjust, range, includeHistogram, decimals`
`get_us_chip_distribution` | `chips.us` | technical | `symbol*, days, adjust, range, includeHistogram, decimals`
`get_stock_boards` | `board.byStock` | core, research, screening | `codes*, type`
`get_stock_concepts` | `board.concept.byStock` | core, research, screening | `codes*, conceptSource`
`get_industry_list` | `board.industry.list` | core, screening | —
`get_industry_spot` | `board.industry.spot` | screening | `symbol*`
`get_industry_constituents` | `board.industry.constituents` | core, screening | `symbol*`
`get_industry_kline` | `board.industry.kline` | screening | `symbol*, period, adjust, startDate, endDate`
`get_industry_minute_kline` | `board.industry.minuteKline` | screening | `symbol*, period`
`get_concept_list` | `board.concept.list` | core, screening | —
`get_concept_spot` | `board.concept.spot` | screening | `symbol*`
`get_concept_constituents` | `board.concept.constituents` | core, screening | `symbol*`
`get_concept_kline` | `board.concept.kline` | screening | `symbol*, period, adjust, startDate, endDate`
`get_concept_minute_kline` | `board.concept.minuteKline` | screening | `symbol*, period`
`get_index_option_spot` | `options.index.spot` | full | `product*, contract*`
`get_index_option_kline` | `options.index.kline` | full | `symbol*`
`get_etf_option_months` | `options.etf.months` | full | `cate*`
`get_etf_option_expire_day` | `options.etf.expireDay` | full | `cate*, month*`
`get_etf_option_minute` | `options.etf.minute` | full | `code*`
`get_etf_option_daily_kline` | `options.etf.dailyKline` | full | `code*`
`get_etf_option_five_day_minute` | `options.etf.fiveDayMinute` | full | `code*`
`get_commodity_option_spot` | `options.commodity.spot` | full | `variety*, contract*`
`get_commodity_option_kline` | `options.commodity.kline` | full | `symbol*`
`get_cffex_option_quotes` | `options.cffex.quotes` | full | `pageSize`
`get_option_lhb` | `options.lhb` | full | `symbol*, date*`
`get_futures_kline` | `futures.kline` | core | `symbol*, period, startDate, endDate`
`get_global_futures_spot` | `futures.globalSpot` | full | `pageSize`
`get_global_futures_kline` | `futures.globalKline` | full | `symbol*, period, startDate, endDate, marketCode`
`get_futures_inventory_symbols` | `futures.inventorySymbols` | full | —
`get_futures_inventory` | `futures.inventory` | full | `symbol*, startDate, pageSize`
`get_comex_inventory` | `futures.comexInventory` | full | `symbol*, pageSize`
`get_stock_popularity` | `sentiment.popularity` | core, market, screening | `page, pageSize, includeQuotes`
`get_hot_stocks` | `sentiment.hotStocks` | core, market, screening | `page, pageSize, includeAnalysis`
`get_hot_boards` | `sentiment.hotBoards` | core, market, screening | `type, page, pageSize`
`get_individual_fund_flow` | `fundFlow.individual` | core, market | `symbol*, period`
`get_market_fund_flow` | `fundFlow.market` | market | —
`get_fund_flow_rank` | `fundFlow.rank` | core, market, screening | `indicator, page, pageSize`
`get_sector_fund_flow_rank` | `fundFlow.sectorRank` | market | `indicator, sectorType, page, pageSize`
`get_sector_fund_flow_history` | `fundFlow.sectorHistory` | market | `symbol*, period`
`get_northbound_minute` | `northbound.minute` | full | `direction`
`get_northbound_flow_summary` | `northbound.summary` | core | —
`get_northbound_holding_rank` | `northbound.holdingRank` | full | `market, period, date`
`get_northbound_history` | `northbound.history` | full | `direction, startDate, endDate`
`get_northbound_individual` | `northbound.individual` | full | `symbol*, startDate, endDate`
`get_zt_pool` | `marketEvent.ztPool` | core | `type, date`
`get_stock_changes` | `marketEvent.stockChanges` | full | `type, page, pageSize`
`get_individual_stock_changes` | `marketEvent.individualChanges` | full | `symbol*, date`
`get_individual_stock_changes_history` | `marketEvent.individualChangesHistory` | full | `symbol*, days`
`get_board_changes` | `marketEvent.boardChanges` | full | —
`get_unusual_fluctuation` | `marketEvent.unusualFluctuation` | full | `date, startDate, endDate, triggered`
`get_dragon_tiger_detail` | `dragonTiger.detail` | core | `startDate*, endDate*`
`get_dragon_tiger_stock_stats` | `dragonTiger.stockStats` | full | `period`
`get_dragon_tiger_institution` | `dragonTiger.institution` | full | `startDate*, endDate*`
`get_dragon_tiger_branch_rank` | `dragonTiger.branchRank` | full | `period`
`get_dragon_tiger_seat_detail` | `dragonTiger.seatDetail` | full | `symbol*, date*`
`get_block_trade_market_stat` | `blockTrade.marketStat` | full | —
`get_block_trade_detail` | `blockTrade.detail` | full | `startDate, endDate`
`get_block_trade_daily_stat` | `blockTrade.dailyStat` | full | `startDate, endDate`
`get_margin_account_info` | `margin.accountInfo` | full | —
`get_margin_target_list` | `margin.targetList` | full | `date`
`get_fund_dividend_list` | `fund.dividendList` | full | `year, page, fundType, rank, sort, code`
`get_fund_nav_history` | `fund.navHistory` | full | `code*, startDate, endDate`
`get_fund_rank_history` | `fund.rankHistory` | full | `code*, startDate, endDate`
`get_fund_profile` | `fund.profile` | full | `code*`
`get_theme_list` | `fund.theme.getThemeList` | core | `sort, order, category, pageSize, page`
`get_theme_funds` | `fund.theme.getThemeFunds` | full | `symbol*, sortColumn, sort, pageSize, page, fundType`
`is_trading_day` | `calendar.isTradingDay` | core, market | `date`
`next_trading_day` | `calendar.nextTradingDay` | market | `date`
`prev_trading_day` | `calendar.prevTradingDay` | market | `date`
`get_market_status` | `calendar.marketStatus` | core, market, macro | `market`
`get_share_capital` | `reference.shareCapital` | research | `symbol*, startDate, endDate, order, page, pageSize`
`get_listing_dates` | `reference.listingDates` | research | `symbol, page, pageSize`
`get_dividend_detail` | `reference.dividendDetail` | research | `symbol*`
`get_trading_calendar` | `reference.tradingCalendar` | research | —
`search` | `search` | core, market, research, technical, screening | `keyword*`
`create_market_snapshot` | `market.snapshot` | market, screening | `market, ttlMs`
`get_stock_overview` | `agent.stockOverview` | market, research, technical | `symbol*`
`compare_stocks` | `agent.compareStocks` | market, research, screening | `codes*, fields, sortBy, order, page, limit`
`get_market_overview` | `agent.marketOverview` | market, screening | `market, snapshotId, limit`
`get_financial_summary` | `agent.financialSummary` | research | `symbol*, page, limit`
`get_recent_announcements` | `agent.recentAnnouncements` | research | `symbol*, page, limit`
`get_sector_performance` | `agent.sectorPerformance` | screening | `kind, order, page, limit`
`screen_stocks` | `agent.screenStocks` | screening | `market, snapshotId, fields, sortBy, order, page, limit, minPrice, maxPrice, minChange, maxChange`
`query_screener` | `screener.query` | screening | `market, snapshotId, fields, sortBy, order, page, limit, minPrice, maxPrice, minChange, maxChange`
`get_company_profile` | `company.profile` | research | `symbol*, sections, language, managementLimit`
`get_financial_metrics` | `financial.metrics` | research | `symbol*, period, fields, limit, asOf`
`get_valuation_history` | `valuation.history` | research | `symbol*, startDate*, endDate*, fields, basis, frequency, asOf, pageSize, pageToken`
`get_valuation_percentiles` | `valuation.percentiles` | research | `symbol*, startDate, endDate, years, minSamples, allowPartialWindow, fields, basis, frequency, asOf`
`get_calendar_events` | `calendar.events` | market, research | `symbols*, startDate*, endDate*, asOf, kinds, dateRole, includeEstimated, includeCancelled, pageSize, pageToken`
`list_indices` | `indices.list` | market, research | `market*, family, query, pageSize, pageToken`
`get_index_constituents` | `indices.constituents` | market, research | `indexId*, on, asOf, match, maxLagDays, weights, pageSize, pageToken`
`get_index_changes` | `indices.changes` | market, research | `indexId*, startDate*, endDate*, asOf, mode, pageSize, pageToken`
`list_holding_filings` | `holdings.filings` | research | `holderId*, startDate*, endDate*, asOf, form, pageSize, pageToken`
`get_holding_positions` | `holdings.positions` | research | `filingId*, securityClass, pageSize, pageToken`
`get_holdings_by_security` | `holdings.bySecurity` | research | `symbol*, holderIds*, periodEnd*, asOf, pageSize, pageToken`
`get_stock_news` | `news.stock` | research | `symbol*, startDate, endDate, language, kinds, mode, includeAnnouncements, limit, pageToken`
`list_capabilities` | `capabilities.list` | market, research, technical, screening, macro | —
`describe_capability` | `capabilities.describe` | market, research, technical, screening, macro | `capability*, market, symbol, period, adjust, startDate, endDate, extended, series, indicator, exchange, status, indexId, weights, on, mode, kind, section, holderId, filingId, fields, asOf`
`check_capability` | `capabilities.check` | market, research, technical, screening, macro | `capability*, market, symbol, period, adjust, startDate, endDate, extended, series, indicator, exchange, status, indexId, weights, on, mode, kind, section, holderId, filingId, fields, asOf`
`get_quotes` | `quotes.get` | market, research, technical, screening | `codes*, fields, freshness, maxAge, allowStale`
`get_kline_history` | `kline.history` | market, technical | `symbol*, market, exchange, period, adjust, startDate, endDate`
`get_kline_minute` | `kline.minute` | market, technical | `symbol*, market, period, adjust, startDate, endDate, ndays, extended`
`get_kline_intraday` | `kline.intraday` | market, technical | `symbol*, market, startDate, endDate, ndays, extended`
`get_kline_batch` | `kline.batch` | market, technical | `codes*, period, adjust, startDate, endDate, concurrency`
`get_financial_indicators` | `financial.indicators` | core, research | `symbol*, page, pageSize`
`get_income_statement` | `financial.income` | research | `symbol*, page, pageSize, asOf, period`
`get_balance_sheet` | `financial.balance` | research | `symbol*, page, pageSize, asOf`
`get_cashflow_statement` | `financial.cashflow` | research | `symbol*, page, pageSize, asOf, period`
`get_performance_forecast` | `financial.forecast` | core, research | `symbol, reportDate, page, pageSize`
`get_performance_express` | `financial.express` | research | `symbol, reportDate, page, pageSize`
`get_market_news_flash` | `news.flash` | core, research | `page, pageSize`
`get_stock_announcements` | `news.announcements` | core, research | `symbol, keyword, page, pageSize`
`get_top_shareholders` | `corporate.topHolders` | core, research | `symbol*, page, pageSize`
`get_shareholder_count` | `corporate.holderCount` | research | `symbol*, page, pageSize`
`get_convertible_bond_list` | `bond.convertibleList` | full | `page, pageSize`
`get_trading_sessions` | `calendar.sessions` | core, market, macro | `startDate*, endDate, market`
`get_cn_history_batch` | `batch.cnHistory` | screening | `startDate*, endDate*, exchange, symbols`
`get_us_option_chain` | `options.usChain` | market | `symbol*, expiration*, side, minStrike, maxStrike`
`get_company_disclosures` | `company.disclosures` | research | `symbol*, startDate*, endDate*, keyword, page, pageSize`
`get_ccass_holdings` | `holdings.ccass` | research | `symbol*, date*, compareDate, participantId`
`get_cn_daily_snapshot` | `batch.cnDaily` | screening | `tradeDate*, exchange, includeValuation`
`get_security_master` | `reference.securities` | research | `exchange, activeOn, status`
`get_index_constituent_weights` | `reference.indexWeights` | research | `index*, startDate*, endDate*`
`get_corporate_actions` | `corporate.actions` | research | `symbol*, type*, startDate, endDate`
`get_cn_adjustment_factors` | `corporate.adjustmentFactors` | research | `symbol*, startDate, endDate`
`get_fx_reference_rates` | `macro.fx` | macro | `base*, quote*, startDate*, endDate*`
`get_macro_series` | `macro.series` | macro | `series*, startDate, endDate, asOf`
`get_annual_indicators` | `macro.indicators` | macro | `economies*, indicator*, startYear*, endYear*`
