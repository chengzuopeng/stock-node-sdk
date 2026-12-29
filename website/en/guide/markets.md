# Markets and data sources

| Market | Symbol and default currency | Local time | Example quote sources |
|---|---|---|---|
| CN / A | CN:600519 · CNY | Asia/Shanghai | Tencent, Sina, Eastmoney |
| HK | HK:00700 · HKD | Asia/Hong_Kong | Tencent, Sina, Eastmoney, CNBC |
| US | US:AAPL · USD | America/New_York | Tencent, Sina, Eastmoney, Nasdaq, CNBC |

Routing is automatic. Pass `{ source: "tencent" }` to restrict sources. The router checks requested adjustments, periods and required fields. Inspect the actual source on each response. Distinguish default currency, reportingCurrency and tradingCurrency. Changes are percentages. Legacy full CN quotes express volume in lots and amount in ten thousand CNY. Check units before aggregating.

## Coverage and credentials

| Capability | Sources and requirements |
|---|---|
| CN daily bars | Eastmoney and Tencent support adjustments. Sina provides unadjusted history |
| Announcements | Eastmoney, CNINFO, HKEXnews and SEC depending on inputs |
| Reference data and snapshots | Tushare Pro requires TUSHARE_TOKEN and account entitlements |
| FX and macro | ECB reference rates. FRED observations require FRED_API_KEY |
| US feed-specific bars | Alpaca requires APCA_API_KEY_ID and APCA_API_SECRET_KEY |

Provide a valid contact in `secUserAgent` for SEC requests. Observe provider licensing, delay and rate limits. Keep credentials out of logs when using custom fetch or proxies.

## Add a market

Register symbol rules, exchanges, timezone, currency, capabilities and calendar per SDK instance with `sdk.markets.register()`. Add matching adapters with `sdk.registerAdapter()` for capabilities such as `quotes.jp` or `kline.jp.history`. JP is a test fixture only. Qualify ambiguous codes such as `7203` by market or exchange. Published calendars distinguish half days and closures and return `undefined` beyond known years.
