# The Cleveland Fed's inflation nowcast against Kalshi's CPI market (2026-12-08)

## Result

Both tests failed. The Cleveland Fed publishes a fresh estimate of the month's inflation every business day, and
Kalshi's monthly CPI market does not lag it in a way that pays, nor does the estimate beat the market's own price.

- **Daily updates (Test D):** after an update moved the estimate, the nearest contract moved a further 1.0 cent in
  that direction over 48 hours (86 signals in 36 months). Trading it costs about 3.6 cents, so the average result
  was a loss of 2.7 cents.
- **Final estimate against final price (Test S):** betting on the estimate where it disagreed with the market lost
  1.7 cents a contract on average and won in 14 of 57 months.
- **The market is the better forecaster.** Scored against what happened, the market's last price before each
  release had a lower error (Brier score 0.143) than the probability implied by the estimate (0.192).
- **Nothing here reaches the alert thresholds**, and no trade is suggested.

The rules, thresholds and pass rules were committed (`df7b512`) before any CPI trade or settled CPI market was
downloaded. They are in [rules.ts](../src/nowcast/rules.ts).

## What was tested

Kalshi's CPI events have one contract per threshold ("Above 0.2%"), settled on the month-over-month change as
reported to one decimal place. The Cleveland Fed's chart file gives its estimate of that change for every business
day, and the bank says it updates "every business day around 10:00 a.m."; the tests treat an update as public at
10:30 Eastern.

**Test D, delayed reaction.** A signal is a day on which the estimate moved by at least 0.02 percentage points. The
contract tested is the one whose threshold sits nearest the new estimate. Entry is the first trade in the six hours
after 10:30, exit is the last trade within 48 hours, and the move counts as positive when it follows the update.

**Test S, who is right at the end.** For each month, the last estimate before the release is turned into a
probability for each contract, using the estimate's own past errors from earlier months only. Where that
probability differs most from the contract's last price, and by at least 10 points, the test buys the side the
estimate favours at the next trade and holds to settlement.

## Sample

| | Count |
|---|---|
| Settled CPI events, August 2021 to October 2026 | 63 |
| Contract tapes downloaded | 534 |
| Trades in those tapes | 213,642 |
| Test D signals | 200 |
| Test D: contract not trading at 5–95 cents beforehand | 60 |
| Test D: no trade in the entry window | 54 |
| Test D: scored | 86 |
| Test S: months scored | 57 |
| Test S: no gap of 10 points, or the gap closed before a trade | 6 |

## Test D numbers

| Horizon | Scored | Average move | After costs | t statistic, move by month | Verdict |
|---|---|---|---|---|---|
| 24 hours (secondary) | 80 | +2.1c | −1.6c | 0.9 | fail |
| **48 hours (primary)** | 86 | **+1.0c** | **−2.7c** | −0.1 | **fail** |
| 120 hours (secondary) | 86 | +3.1c | −0.5c | 0.8 | fail |

- At 48 hours, 45 signals moved with the update, 38 against, and 3 did not move.
- Held to settlement instead of sold (secondary), the same 86 entries averaged +8.0 cents a contract with a
  month-clustered t statistic of 0.6. That is too noisy to call positive.
- The pass rule's t statistic is on the result after costs, and at 48 hours that is −3.0.

## Test S numbers

| | Value |
|---|---|
| Months scored | 57 |
| Months won | 14 |
| Average profit per contract | −1.7c |
| t statistic across months | −0.3 |
| First half, second half | −5.5c, +2.0c |
| Every contract with a 10-point gap (secondary) | 127 signals in 59 months, −2.6c, t −0.2 |

Calibration over every contract that had a recent price (227 contracts in 62 months, secondary):

| Forecast | Brier score (lower is better) |
|---|---|
| Market's last price before the final estimate went public | 0.143 |
| Probability implied by the estimate | 0.192 |
| Average of the two | 0.155 |

The estimate scored better than the market in 20 of the 62 months. The month-clustered t statistic of the
difference is −2.6 in the market's favour.

The estimate's own error over these months had a root mean square of 0.17 percentage points, against the 0.14 to
0.16 the test assumed from earlier months.

## The release on Dec 10

At about 16:15 UTC on Dec 8 the estimate for November stood at −0.06%, and Kalshi's November contracts were quoted
at 68–69 cents for "above −0.2%", 27–28 cents for "above −0.1%" and 2–3 cents for "above 0.0%". The market is
leaning lower than the estimate. Test S's rule would read that as a gap, and Test S is the rule that just failed:
in the months tested, the market was the better guide. This is a description of what is displayed, not a
suggestion.

## Checks

- One Test D signal was recomputed by hand from the raw files (October 6, 2026: estimate 0.220 to 0.269, contract
  "above 0.2%", entry 36 cents, exit 40 cents) and matched the scored drift and net exactly.
- One Test S month was recomputed by hand (August 2021: probability 0.37 against a price of 0.50, bought the "no"
  side at 49 cents, profit 48.25 cents) and matched.
- All 534 tapes parse, and the download saw no failed or rate-limited request (667 requests).

## What this does and does not show

- The chart file is assumed to show each day's estimate as it was published. If past values were recomputed later,
  both tests flatter the estimate, and it still lost.
- The older contracts (121 of them) carry no strike field; their threshold was read from the title ("Above 1.3%").
  That choice was made before any tape was downloaded.
- The October 2025 event is in the sample because Kalshi settled it, although the chart file has no published
  figure for that month.
- The one-cent spread charge is an assumption; the tape shows trades, not resting quotes.
- Only headline month-over-month CPI was tested. Core CPI, year-over-year CPI and PCE were not, and neither were
  other nowcasts such as GDPNow.
- The secondary rows were read after the primary result and carry no verdict.

## How to reproduce

```
node scripts/nowcast-lag/fetch.mjs ../../research-ideas-data/nowcast-lag
node --import tsx scripts/nowcast-lag/score.ts ../../research-ideas-data/nowcast-lag
```

## Sources

- [Cleveland Fed, Inflation Nowcasting](https://www.clevelandfed.org/indicators-and-data/inflation-nowcasting) and
  its chart file `nowcast_month.json`
- Kalshi public API: `/events?series_ticker=KXCPI`, `/historical/markets?series_ticker=KXCPI`, `/markets/trades`,
  `/historical/trades`, `/historical/cutoff`
