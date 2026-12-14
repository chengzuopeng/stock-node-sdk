# 市场与数据源

| 市场 | 标识与默认币种 | 交易时区 | 报价源示例 |
|---|---|---|---|
| CN / A | CN:600519 · CNY | Asia/Shanghai | Tencent, Sina, Eastmoney |
| HK | HK:00700 · HKD | Asia/Hong_Kong | Tencent, Sina, Eastmoney, CNBC |
| US | US:AAPL · USD | America/New_York | Tencent, Sina, Eastmoney, Nasdaq, CNBC |

默认自动选源，可以通过 `{ source: "tencent" }` 限制来源。备用源按请求的复权、时间和字段能力筛选。每次查询以实际返回的 `source` 为准。默认币种仅作参考，财报看 `reportingCurrency`，交易看 `tradingCurrency`。涨跌幅按百分数表示。A 股旧版完整报价中的 volume 以手为单位，amount 以万元为单位。跨市场比较前先确认单位。

## 能力与授权

| 能力 | 来源与前提 |
|---|---|
| A 股日线 | 东方财富和腾讯支持相应复权口径，新浪仅用于不复权 |
| 公告 | 东方财富、巨潮、港交所披露易、SEC，按市场与输入选择 |
| 参考数据和快照 | Tushare Pro 需要 TUSHARE_TOKEN 和相应账户权限 |
| 汇率与宏观 | ECB 参考汇率，FRED 序列需要 FRED_API_KEY |
| 美股指定行情源 | Alpaca 需要 APCA_API_KEY_ID 和 APCA_API_SECRET_KEY |

SEC 请求请提供有效的 `secUserAgent` 联系信息。按来源核实许可、时效和频率限制。传入自定义 `fetchImpl` 或代理时，避免记录含凭据的请求。

## 扩展市场

`sdk.markets.register()` 为当前实例添加代码规则、交易所、时区、币种、能力和日历。再通过 `sdk.registerAdapter()` 注册 `quotes.jp` 或 `kline.jp.history` 等能力。JP 只是离线测试样例。裸代码 `7203` 在有多个合法解释时需要提供市场或交易所。已公布的日历可区分休市与半日市，超出已知年份返回 `undefined`。
