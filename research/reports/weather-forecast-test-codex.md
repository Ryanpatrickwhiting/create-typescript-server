# Test W · NOAA forecasts and Kalshi daily highs

**Test W failed.** At 10:00 UTC, the NOAA-based rule lost **3.8942 cents per contract** after fees on **5,427 trades**. The first half lost **$122.4030** and the second lost **$88.9326**. The daily t statistic was **−8.28570**. Only the trade-count condition passed. The market midpoint also predicted settlement more accurately than the model on the priced binary markets.

## Data coverage

| Input | September 1–30 calibration | October 1–December 9 scoring | Total |
|---|---:|---:|---:|
| 07Z NBP station cards with all three percentiles | 720 / 720 | 1,680 / 1,680 | 2,400 / 2,400 |
| 07Z cards public before the decision | 696 / 720 | 1,680 / 1,680 | 2,376 / 2,400 |
| Previous-day 19Z cards, complete and timely | 720 / 720 | 1,680 / 1,680 | 2,400 / 2,400 |
| Full-day CLI highs | 718 / 720 | 1,678 / 1,680 | 2,396 / 2,400 |

All 200 NOAA objects were found. The September 24 07Z object was stamped 15:40:09 UTC, so its 24 cards were excluded from the morning calibration. No station card or target percentile was missing. The parser used the printed run and forecast lead for D+1 00Z. A second parser selected the printed calendar-day and 00Z columns and reproduced all 4,800 percentile triples. [NOAA archive example](https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20261209/07/text/blend_nbptx.t07z)

IEM's station-year service contained 2,399 numeric station-date highs. The original bulletins identified three as afternoon maxima only, at Oklahoma City on September 16 and San Diego on October 29 and November 17. The full-day Phoenix report for September 27 marked its high missing. No published full-day high was available for any of the four. We matched all 24 station identifiers and checked the daily values against the original text, including the issue time of corrected editions. [IEM daily CLI service and parameters](https://mesonet.agron.iastate.edu/json/cli.py?help) · [IEM original bulletin archive](https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?help)

Kalshi listed 10,074 markets in 1,679 of the 1,680 possible scored city-days. Houston on December 4 had no listed event. We matched all tickers against the feasibility inventory and checked the strike fields against the market rules. Of these markets, 10,068 settled YES or NO and six had official fractional payouts. [Kalshi market schema](https://docs.kalshi.com/api-reference/market/get-market)

The full 23:00–10:00 UTC pulls returned 1,983,730 one-minute bars across all 10,074 markets. We used 1,296 individual historical requests and 610 live batches covering 8,778 markets. Every requested ticker appeared in the raw responses. A usable price required both YES closes in the same candle. The relevant hour was open on the left and closed at the decision. [Historical candles](https://docs.kalshi.com/api-reference/historical/get-historical-market-candlesticks) · [Batch candles](https://docs.kalshi.com/api-reference/market/batch-get-market-candlesticks)

| Decision | Usable markets | Missing a paired close in the hour | Paired close exactly at decision | Walk-forward pool size |
|---|---:|---:|---:|---:|
| 10:00 UTC | 8,947 | 1,127 | 2,956 | 670–2,324 |
| 00:00 UTC | 9,778 | 296 | 2,606 | 694–2,348 |

Every pool cleared 500. Each pooled error was the full-day CLI high minus its station's forecast median, divided by the station forecast spread. At the decision, we multiplied those earlier errors by the current spread and added the current median. The spread was `max(1, (P90 − P10) / 2.563)` in °F. The YES probability was the share of resulting whole-degree highs satisfying the strike. For a purchase at price `p`, the fee per contract was `ceil(700 × p × (1 − p)) / 10000` dollars. Of the morning signals, three settled at an official scalar payout. Every signal had a known payoff.

## The four pass conditions

| Condition | Required | 10:00 UTC result | Met |
| --- | --- | --- | --- |
| Trade count | At least 300 | 5,427 | Pass |
| Mean net per contract | At least +2.0¢ | -3.8942¢ | Fail |
| t on 70 daily sums | At least 2.5 | -8.28570 | Fail |
| Net in each 35-day half | Both positive | -122.4030 USD and -88.9326 USD | Fail |

The total was -211.3356 USD. The daily mean was -3.01908 USD and its sample standard error was 0.36437 USD. The two halves were October 1–November 4 and November 5–December 9. All 70 dates had trades and enter the statistic.

## Reported but not deciding

### Midnight, alternative thresholds and exact-minute candles

| Rule | Trades | Mean net (¢) | Total net ($) | Daily t | First half ($) | Second half ($) |
| --- | --- | --- | --- | --- | --- | --- |
| 00:00 UTC, 19Z run, 0.03 | 6,119 | -3.3654 | -205.9301 | -8.41087 | -130.8287 | -75.1014 |
| 10:00 UTC, threshold 0.00 | 7,542 | -3.0685 | -231.4288 | -8.43838 | -135.1522 | -96.2766 |
| 10:00 UTC, threshold 0.05 | 4,671 | -3.9901 | -186.3789 | -7.76637 | -110.3701 | -76.0088 |
| 10:00 UTC, threshold 0.10 | 3,248 | -4.2752 | -138.8581 | -6.43611 | -82.4661 | -56.3920 |
| Only candles ending at 10:00 UTC, 0.03 | 1,930 | -3.6225 | -69.9141 | -4.79353 | -46.2449 | -23.6692 |

### Forecast accuracy

Six priced markets had fractional settlements and no binary outcome. On the remaining 8,941 paired markets over 70 dates, the model’s Brier score was **0.128127** and the YES midpoint’s was **0.089461**. Lower is better. Regressing settlement minus midpoint on model probability minus midpoint gave a slope of **-0.081447** with a date-clustered standard error of **0.021448** and an intercept of -0.001366.

### Results by side and entry price

| Group | Trades | Mean net (¢) | Total net ($) |
| --- | --- | --- | --- |
| YES | 3,153 | -2.8920 | -91.1857 |
| NO | 2,274 | -5.2836 | -120.1499 |
| under 0.15 | 2,662 | -2.1062 | -56.0665 |
| 0.15 to 0.85 | 2,608 | -5.6846 | -148.2550 |
| over 0.85 | 157 | -4.4676 | -7.0141 |

### Results by city

| City | Trades | Mean net (¢) | Total net ($) |
| --- | --- | --- | --- |
| Atlanta | 231 | -3.4631 | -7.9997 |
| Austin | 279 | -1.4040 | -3.9172 |
| Boston | 245 | -1.1251 | -2.7564 |
| Chicago | 225 | -3.6620 | -8.2394 |
| Dallas | 265 | -4.0731 | -10.7937 |
| Denver | 243 | -2.1119 | -5.1318 |
| Houston | 254 | -1.8223 | -4.6286 |
| Las Vegas | 249 | -2.9381 | -7.3159 |
| Los Angeles | 210 | -4.5892 | -9.6373 |
| Louisville | 180 | -4.7718 | -8.5892 |
| Miami | 196 | -5.7241 | -11.2193 |
| Minneapolis | 240 | -2.7918 | -6.7003 |
| New Orleans | 212 | -4.9929 | -10.5850 |
| New York City | 195 | -7.4386 | -14.5053 |
| Newark | 193 | -8.2267 | -15.8775 |
| Oklahoma City | 249 | -4.7878 | -11.9215 |
| Philadelphia | 234 | -3.9846 | -9.3240 |
| Phoenix | 256 | -4.0686 | -10.4155 |
| San Antonio | 268 | -4.7648 | -12.7697 |
| San Diego | 188 | -5.8790 | -11.0526 |
| San Francisco | 213 | -4.7412 | -10.0988 |
| Seattle | 207 | -0.7828 | -1.6203 |
| Trenton | 175 | -5.6477 | -9.8835 |
| Washington, DC | 220 | -2.8878 | -6.3531 |

### Climate Report high versus settlement

The published full-day high fell outside Kalshi’s winning strike in **0 of 1,677** comparable city-days. Houston lacked a December 4 event. Of the listed city-days, 2 lacked a full-day CLI high. One of these, San Diego on November 17, also had no unique YES winner. Kalshi’s own result determined every trade payoff.

## Ten trades for hand checking

These are the first ten morning signals sorted by date, station and ticker. Times are UTC. Bid/ask are YES closes in dollars. The probability column gives the number of pool members whose rounded temperature satisfies the strike, divided by the pool size. The last column is the net dollar result for one contract.

| Station, date | Market | YES strike (°F) | P10 / P50 / P90 (°F) | Hits / pool = model probability | Bar end | Bid / ask ($) | Side at price ($) | Fee ($) | Settled | Net ($) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| KATL 2026-10-01 | `KXHIGHTATL-26OCT01-B87.5` | 87–88 inclusive | 85 / 87 / 90 | 260 / 670 = 0.388060 | 09:57 | 0.5800 / 0.5900 | NO 0.4200 | 0.0171 | NO | +0.5629 |
| KATL 2026-10-01 | `KXHIGHTATL-26OCT01-T85` | <85 | 85 / 87 / 90 | 87 / 670 = 0.129851 | 10:00 | 0.0100 / 0.0200 | YES 0.0200 | 0.0014 | NO | -0.0214 |
| KAUS 2026-10-01 | `KXHIGHAUS-26OCT01-B91.5` | 91–92 inclusive | 85 / 91 / 96 | 132 / 670 = 0.197015 | 09:58 | 0.1100 / 0.1200 | YES 0.1200 | 0.0074 | NO | -0.1274 |
| KAUS 2026-10-01 | `KXHIGHAUS-26OCT01-T87` | <87 | 85 / 91 / 96 | 118 / 670 = 0.176119 | 10:00 | 0.5100 / 0.5200 | NO 0.4900 | 0.0175 | NO | +0.4925 |
| KAUS 2026-10-01 | `KXHIGHAUS-26OCT01-T94` | >94 | 85 / 91 / 96 | 136 / 670 = 0.202985 | 09:57 | 0.0300 / 0.0400 | YES 0.0400 | 0.0027 | NO | -0.0427 |
| KBOS 2026-10-01 | `KXHIGHTBOS-26OCT01-B75.5` | 75–76 inclusive | 73 / 77 / 79 | 158 / 670 = 0.235821 | 10:00 | 0.3300 / 0.3400 | NO 0.6700 | 0.0155 | NO | +0.3145 |
| KBOS 2026-10-01 | `KXHIGHTBOS-26OCT01-B79.5` | 79–80 inclusive | 73 / 77 / 79 | 160 / 670 = 0.238806 | 09:58 | 0.1100 / 0.1200 | YES 0.1200 | 0.0074 | YES | +0.8726 |
| KBOS 2026-10-01 | `KXHIGHTBOS-26OCT01-T75` | <75 | 73 / 77 / 79 | 118 / 670 = 0.176119 | 09:59 | 0.2600 / 0.2800 | NO 0.7400 | 0.0135 | NO | +0.2465 |
| KDEN 2026-10-01 | `KXHIGHDEN-26OCT01-B68.5` | 68–69 inclusive | 68 / 70 / 74 | 158 / 670 = 0.235821 | 09:57 | 0.3100 / 0.3200 | NO 0.6900 | 0.0150 | NO | +0.2950 |
| KDEN 2026-10-01 | `KXHIGHDEN-26OCT01-B70.5` | 70–71 inclusive | 68 / 70 / 74 | 194 / 670 = 0.289552 | 09:57 | 0.3900 / 0.4100 | NO 0.6100 | 0.0167 | YES | -0.6267 |

For the first row, the estimated chance of the purchased side was 0.611940. Subtracting its entry price of $0.4200 and fee of $0.0171 leaves 17.4840¢ of modeled edge. Its actual payoff was $1.0000, giving a net of +0.5629 USD.

## Ambiguities

The following choices were recorded before either scorer ran. Only the alternatives expressly requested in the declaration were scored.

| Point | Interpretation used | Alternative left untested |
|---|---|---|
| Historical cards in the pool | Apply the forecast eligibility rule on each historical station-day. A card's stored object must predate that day's decision, including during September. Use the 19Z cycle's own historical errors for the midnight test. | Admit late cards during calibration, or reuse the morning pool at midnight. |
| CLI publication | The pool requires a published daily high. Retain D−2 as the latest eligible date and use the latest full-day CLI edition issued by the decision. The original and corrected October 27 Minneapolis highs were 61°F and 56°F. Earlier published editions for five station-dates were retained for the as-of check. | Use the final archive snapshot with D−2 as the sole availability proxy, or count afternoon-only observations as daily maxima. |
| Rounding | At an exact half-degree choose the higher integer, including below zero. | Round negative ties away from zero. |
| Trade conditions | Evaluate the two threshold inequalities independently. If a candle satisfies both, each qualifying side supplies one signal. Every qualifying signal has equal size. | Discard a crossed pair or choose a single side. |
| Fractional settlement | All six San Diego markets on November 17 have Kalshi `result=scalar`. Enter qualifying trades on the stated probabilities and quotes, then use Kalshi's published `settlement_value_dollars` as the YES payoff and its complement as the NO payoff. Binary Brier scores and the paired binary-outcome regression have no YES/NO label for those markets. A unique YES winner is also unavailable for the CLI check. | Drop the six markets from trading, or manufacture a binary winner from the CLI or the highest payout. Neither alternative was scored. |
| Price bands | Use the price paid for the purchased side. Both 0.15 and 0.85 belong to the middle band. | Group NO purchases by the quoted YES price. |
| Regression | Include an intercept and report the conventional CR1 finite-sample correction to the date-clustered standard error. Give each market with a usable model, price and binary settlement one observation. | Fit through the origin or omit the finite-sample correction. |
| Settlement discrepancies | Examine every scored station-date with a CLI high and exactly one market settled YES, even if there was no trade. Separately count days that cannot be checked. | Restrict this count to days with trades. |

The declaration at commit `f69d36a` fixed the sample, the 3-cent trade threshold, all four pass conditions and the six non-deciding reports. [Test W declaration](predeclared-2026-12-08-makers.md)

## Limits

The last eligible candle can be 59 minutes old. Its bid and ask closes reveal neither the size available nor whether a one-contract order would have filled at the decision time. The fee allocates a 100-contract order's rounded commission over its contracts. A sequence of actual one-contract orders could pay a different fee. [Kalshi candle specification](https://docs.kalshi.com/api-reference/market/get-market-candlesticks)

The NBP maximum covers 12:00 UTC on D through 06:00 UTC on D+1. The Climate Report covers a local-standard-time day. Errors from the walk-forward pool reflect the average difference between those windows. NOAA changed the blend on November 3. All 70 scored dates come from one autumn, and Kalshi's settlement vendor can report a different high from the CLI. [Forecast and station audit](weather-forecast-feasibility.md)

NOAA's HTTP `Last-Modified` dates the archived object. The WMO issue time dates a CLI edition. Neither archive records when a particular trader first received the bulletin. Using CLI issue times preserved the 61°F Minneapolis high at decisions before the corrected 56°F report was issued. [Original Minneapolis report](https://mesonet.agron.iastate.edu/api/1/nwstext/202610280634-KMPX-CDUS43-CLIMSP) · [Revised report](https://mesonet.agron.iastate.edu/api/1/nwstext/202610300538-KMPX-CDUS43-CLIMSP)

The proposed counterparty is a trader quoting a temperature bucket from an earlier or less precise forecast. The pre-test illustration of $450 per month assumed 500 contracts per day bought three cents below fair value. The candles do not establish that capacity. [Test W declaration](predeclared-2026-12-08-makers.md)

## Reproduction

The independent Python recheck agreed with TypeScript on 5,427 trades, −3.8941514649 cents per contract, t = −8.2857009396, and half sums of −$122.4030 and −$88.9326. It also reproduced the pool size, trade count and net result on each of the 70 dates from the saved inputs, including the selection of each morning quote from the raw response. The side, price-band and city tables each reconcile to the main total.

The request ledger counted **2,189 GETs** of the 12,000 maximum. That includes 200 NOAA, 32 IEM, 1,956 Kalshi API and one Kalshi documentation request. The two IEM documentation-discovery 404s are included. All market and candle requests returned HTTP 200. The smallest same-host interval was 1.377445 seconds, and all requests used `research-readonly/1.0`. The pull began with 12.229 GB free on C: and ended with 12.069 GB free. Each NOAA object was streamed, and the 200 retained sets of station cards occupy 2,491,668 bytes compressed.

All Test W inputs and machine-readable results are under `C:\Users\Ryanp\Projects\research-ideas-data\weather-forecast\test-w\`. The files in `noaa/` are gzip-compressed copies of the 24 selected cards per cycle, with each object's URL and publication stamp. `highs-raw/` contains IEM's station-year responses. The AFOS bulletin ZIP and issuance audit are alongside it. `kalshi-market-listings/` and `kalshi-candles/` hold the market records and the complete returned minute candles. The `calls` table in `requests.sqlite` records every Test W GET, including discovery and errors.

From `research/`, these commands read the saved data offline. The TypeScript scorer writes `score.json` and the deciding trades in `trades.jsonl`. The independent Python scorer writes `recheck.json` and reconstructs the morning quote from the raw candle responses.

```sh
node --import tsx scripts/weather-forecast/score.ts
python -B scripts/weather-forecast/recheck.py
python -B scripts/weather-forecast/audit_w_inputs.py
```

From `research/`, `npm run typecheck` passed and `node --import tsx --test src/weatherforecast/*.test.ts` passed all 15 tests.

## Main agent's check (added after Codex's run)

I wrote [`scripts/checks/testw-score.py`](../scripts/checks/testw-score.py) from the declaration before
reading this report, and ran it on the raw cards, highs, markets and candles.

| | This report | My scorer |
|---|---|---|
| Trades | 5,427 | 5,424 |
| Mean net a contract | −3.894 cents | −3.89 cents |
| t on 70 daily sums | −8.286 | −8.28 |
| First half / second half | −$122.40 / −$88.93 | −$122.40 / −$88.35 |
| Brier, model / market mid (8,941 markets) | 0.1281 / 0.0895 | 0.1281 / 0.0895 |

The three-trade difference is the San Diego event of November 17, which Kalshi settled at fractional
values: Codex scored those trades at the published payout and I skipped them. The first three Austin
trades in the hand-check table match my output field for field. Typecheck is clean and all 286 tests pass.

**Exploratory, after the result** ([`scripts/checks/testw-explore.py`](../scripts/checks/testw-explore.py)).
On the 1,226 city-days where every market had a price and one market won, the outcome was in the
market's highest-priced bucket 726 times (59.2%; that bucket's average price was 0.571) and in the bucket
holding NOAA's median 480 times (39.2%). The forecast's median missed the high by 1.73 °F on average and
82% of highs fell inside its 10th-to-90th percentile band, so the forecast is doing what it says. The
market is sharper than it by 10:00 UTC. A better-shaped model on the same forecast would not close a gap
that size.
