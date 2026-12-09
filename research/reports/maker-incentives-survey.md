# Maker-Incentive and Liquidity-Reward Survey (December 2026)

Written 2026-12-09 (UTC). Read-only survey of public filings, docs, and unauthenticated endpoints; descriptive only, not advice.

## Summary

Only **Gemini Predictions** runs an open US resting-order liquidity-reward program (plus a stackable per-fill maker rebate) with live pools, unauthenticated order books, and trade tapes, making it testable like Kalshi. **Polymarket US** and **ForecastEx** also offer open US resting-order programs with published formulas, and **Novig** and **ProphetX** offer open US fill-based rebates, but none exposes both public books and trades. **Polymarket International** publishes live pools, books, and trades and is fully testable, but excludes US persons.

| Venue | Program | Who can join | What is paid | Size | Testable |
|---|---|---|---|---|---|
| Gemini Predictions | Liquidity Rewards | US users (no MMs/affiliates) | Two-sided quotes (1-min) | $10–$10k/day (148 events) | yes |
| Gemini Predictions | Maker Rebate | US users (stacks) | Filled maker orders | 30% of fee (+$0.08/100 net) | yes |
| Polymarket US | Liquidity Incentive | US users (no LPP MMs) | Resting orders (1-sec) | $3–$5,000/period seen | partly |
| Polymarket US | Maker Rebate | US ≥$10M 30-day maker vol | Filled straight makers | Θ = −0.0035 to −0.0104 | no |
| ForecastEx | Liquidity Incentive | US (FCM pass-through) | Best-bid orders (1-sec) | 3-day vol ÷ 3,000 (10 bps) | no |
| Polymarket Intl | Liquidity Rewards | Non-US only (US barred) | Resting orders (1-min) | Up to $1,000/day | yes |
| Polymarket Intl | Maker Rebates | Non-US ≥$200k wtd vol | Filled maker orders | Tiered % of taker fee | yes |
| Novig (Ludlow) | Live & Futures Credits | All US Members | Filled straight makers | 10% live / 50% futures | no |
| ProphetX | Make Vol & Tiers | All US direct Members | Make vol / points | 20%–80%; ≤50%+$2k/mo | no |
| JuiceX | Maker Liquidity Rebate | Enrolled prop Members | Filled ASC makers | 25%–40% of taker fee | no |
| CDNA / OG.com | Macro Volume Incentive | All US (macro only) | Weekly fee rebate | Redacted | no |
| Rothera / Coinbase / CME / DKeX | Designated MM | Approved MMs/ECPs/props | Quoting/volume rules | Redacted | no |
| Sporttrade / PredictIt | None found | — | — | — | no |

## Per-Venue Findings

**Gemini Predictions (Gemini Titan, LLC).** Its [Liquidity Rewards filing](https://www.cftc.gov/filings/orgrules/rules10262636961.pdf) (2026-10-26; 2026-11-10 to 2027-10-31) opens `$10–$10,000`/day pools to US users while excluding contracted MMs and affiliates. Fixed 1-minute snapshots (1,440/day, 5:00 p.m. ET) score two-sided resting quotes (`≥100`/side, own spread `≤$0.10`; one-sided scores zero) as `size / max(|price−mid|, floor)^exponent`, splitting each minute's pool pro-rata (`$1.00` daily min, no cap, paid ~5:30 p.m. ET). Unauthenticated [`/liquidity-rewards/config`](https://api.gemini.com/v1/prediction-markets/liquidity-rewards/config) and [`/liquidity-rewards/events`](https://api.gemini.com/v1/prediction-markets/liquidity-rewards/events) (fetched 2026-12-09 02:04 UTC) returned `exponent=2`, `floor=0.001`, and 148 events (e.g., `BTC05M2612090205`: `$500/day`, `0` makers; `HYPE2612092200`: `$250/day` across 2 events, `4` makers). Its stackable [Maker Rebate](https://developer.gemini.com/prediction-markets/maker-rebate-program.md) ([rates](https://api.gemini.com/v1/prediction-markets/maker-rebate/rates), 02:08 UTC) pays `0.30 × 0.07 × C × P × (1−P)` daily since 2026-06-11 (net `+$0.08`/100 at 50¢). Public L2 [books](https://api.gemini.com/v1/book/GEMI-NBA-2612090000-BOS-ATL-M-BOS) and aggressor-tagged [trades](https://api.gemini.com/v1/trades/GEMI-NBA-2612090000-BOS-ATL-M-BOS) returned 200 (02:07 UTC); only per-account two-sided eligibility is unobserved in aggregate books.

**Polymarket US (QCX LLC).** Its [Liquidity Incentive Program](https://docs.polymarket.us/incentives/liquidity) ([notice](https://docs.polymarket.us/notices-and-filings), 2026-11-03) runs random 1-second snapshots for US users (LPP MMs excluded; some states restricted). Orders in the raw walk to `TargetSize` score `DiscountFactor^(ticks from best) × size`, normalized per side per second (optional `MaxSpread` check); `$1.00` min, no cap, paid ~7 business days post-period, no end date stated. [polymarket.us/rewards](https://polymarket.us/rewards) and unauthenticated [`/v1/incentives`](https://api.prod.polymarketexchange.com/v1/incentives) (2026-12-09 02:03 UTC) list pools (e.g., `aec-wcbb-airf-csufl-2026-12-20`: live `$10`, `discountFactor=0.3`, `targetSize=1000`, `maxSpread=0.03`, started 2026-12-06; `/rewards` showed up to `$5,000`). However, [`market-data`](https://docs.polymarket.us/trader-guide/market-data) confirms **no public trade tape** and `/v1/markets/.../book` returned 401. Also offered: [Maker Rebates](https://www.cftc.gov/filings/orgrules/rules10232636270.pdf) (2026-10-23; [`/fees`](https://docs.polymarket.us/fees); `Θ = −0.0035` to `−0.0104` on straights at `≥$10M`/30d), institutional [LPP](https://www.cftc.gov/filings/orgrules/rules12072666003.pdf) (2026-12-07; 18 months from 2026-12-17; ECP/entity, `≥$1M`/mo, redacted), and [Series-Based MM](https://www.cftc.gov/filings/orgrules/rules09302630733.pdf) (2026-09-30; approved MMs).

**ForecastEx / Interactive Brokers.** Certified 2026-12-07 ([Exhibit A](https://www.cftc.gov/filings/orgrules/rules11302660260.pdf), 2026-11-30), its **Liquidity Incentive Program** (2026-12-05 to 2027-12-31) runs random 1-second snapshots across 316 products (`TargetSize` 200–5,000) for US users (FCM pass-through required; affiliates excluded). Only Best Yes/No bids score once both sides exceed `TargetSize`. Daily pools equal `3-day volume ÷ 3,000` (10 bps, rounded up to `$1`), paid monthly (`$1.00` min, no cap). [`/data`](https://forecastex.com/data) posts only 10-minute pairs and daily CSVs (no book/tape); no live Daily Incentive Report appeared at [`/regulatory/liquidity-providers`](https://forecastex.com/regulatory/liquidity-providers). Its [Incentive Coupon](https://forecastex.com/faq) pays on held positions; [Retainer](https://www.cftc.gov/filings/orgrules/rules11132652798.pdf) (`2026-12-31`) and MM (`2027-12-31`) programs require MM approval.

**Polymarket International.** Excludes US persons ([Terms](https://polymarket.com/tos)). [Liquidity Rewards](https://docs.polymarket.com/programs/liquidity-rewards) sample books randomly once per minute, scoring `((v−s)/v)^2 × b × size` (3× single-sided penalty; zero outside `[0.10, 0.90]`), paid daily 00:00 UTC in pUSD/USDC (`$1` min, no cap). Unauthenticated [`/rewards/markets/multi`](https://clob.polymarket.com/rewards/markets/multi) (2026-12-09 02:05 UTC) returned `jensen-huang-announced-resignation-or-removal-again-by-december-31-2026` at `$1,000/day` (`max_spread=4.5¢`, `min_size=200`, start `2026-12-04`); public [`/book`](https://clob.polymarket.com/book) and [v2 trades](https://data-api.polymarket.com/v2/trades) returned 200. [Maker Rebates](https://docs.polymarket.com/programs/maker-rebates) require `≥$200k` 30-day weighted maker volume. Holding rewards appeared on 34/100 top markets on [Gamma](https://gamma-api.polymarket.com/markets) (02:04 UTC; held positions only).

**Novig (Ludlow Exchange).** Running 2026-12-01 to 2027-11-30 ([Live](https://www.cftc.gov/filings/orgrules/rules11132653181.pdf), [Futures](https://www.cftc.gov/filings/orgrules/rules11132653188.pdf), 2026-11-13), US Members earn **10%** (live) or **50%** (sports futures) of taker fees at fill with no enrollment; enrolled campaigns add share/uptime/parlay credits ([CFTC `LEX`](https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationRules?Organization=LEX)). Public books/trades unconfirmed.

**ProphetX.** Open US programs: [Make Volume Rebate](https://www.cftc.gov/filings/orgrules/rules08152617271.pdf) (2026-08-14; 12 months from 2026-06-29; marginal 20%–80% rebate on its 2% fee above `$50k`–`$7.5M`/mo) and [Trading Volume Program](https://www.cftc.gov/filings/orgrules/rules11252658230.pdf) (2026-11-12; 2026-12-01 to 2027-11-30; 8-tier points rebate up to 50% + `$2,000`/mo). Neither pays unfilled orders.

**Other Venues.** **CDNA / Crypto.com / OG.com** offers an open weekly [Macro Volume Incentive](https://www.cftc.gov/filings/orgrules/rules09162626774.pdf) (to 2027-10-31; redacted) plus MM-only programs ([Macro MM](https://www.cftc.gov/filings/orgrules/rules12072665679.pdf), 2026-12-07; [Sports DMM](https://www.cftc.gov/filings/orgrules/rules10072632383.pdf), 2026-10-07). **Robinhood's** JV **Rothera** ([Strategic MM](https://www.cftc.gov/filings/orgrules/rules11132652703.pdf), [Quote Quality](https://www.cftc.gov/filings/orgrules/rules11272659980.pdf), eff. 2026-12-01), **Coinbase Derivatives** ([Crypto Binary MM](https://www.cftc.gov/filings/orgrules/rules11252659873.pdf), 2026-11-25, to 2027-06-30), **CME** ([Event Swaps MM](https://www.cftc.gov/filings/orgrules/rules10142633719.pdf), to 2027-04-30; [Volume Incentive](https://www.cftc.gov/filings/orgrules/rules10142633744.pdf), to 2027-02-28, max 7 firms), and **Railbird / DKeX** ([MM](https://www.cftc.gov/filings/orgrules/rules10192634689.pdf), 2026-10-19; [RFQ Combos](https://www.cftc.gov/filings/orgrules/rules07242611796.pdf), 2026-07-24) restrict incentives to approved MMs/ECPs/prop firms (redacted); no open retail programs found. **JuiceX** ([filing](https://www.cftc.gov/filings/orgrules/rules12072665998.pdf), 2026-12-07; 2026-12-21 to 2027-01-31) pays enrolled prop Members 25%–40% of taker fees at fill. No program found at **Sporttrade** ([site](https://www.getsporttrade.com/)) or **PredictIt** ([site](https://www.predictit.org/); Aristotle `ARST` MM filing `68861`, 2026-12-01, is separate). Onchain **Limitless** documents [LP Rewards](https://docs.limitless.exchange/user-guide/lp-rewards.md) and [Maker Rebates](https://docs.limitless.exchange/user-guide/maker-rebates.md).

## Could Not Verify

- ForecastEx Incentive Coupon APY (IBKR 404) and IBKR pass-through for ForecastEx's LIP.
- Polymarket International Holding Rewards APR (absent from `llms.txt`).
- Public books/trades on Novig (`www.novig.com` 405), ProphetX, and JuiceX.
- Redacted rates at CDNA, Rothera, Coinbase, CME, Railbird/DKeX, and Polymarket US LPP.
- US eligibility and live pool endpoints for Limitless.

## Check by the main agent (2026-12-09)

- I fetched three of the cited endpoints myself at about 02:17 UTC. Gemini's reward configuration returned a
  10-cent maximum spread, 100-contract minimum size, exponent 2, floor 0.001 and a $1.00 minimum, as reported. Its
  events list returned 50 events in one response (the survey's 148 would need paging, which I did not repeat):
  16 distinct pools totalling $2,700 a day, the largest $500 a day each for the 5-minute and 15-minute Bitcoin
  events, and a count of qualifying makers per event from 0 to 9. The eleven crypto events showing zero makers had
  an end time one minute before my request, so that zero says nothing; a month-end oil event and an hourly event
  also showed zero.
- Polymarket US's incentives endpoint returned 100 markets, all basketball, with 200 active periods: pools of $3
  ("day of") and $10 ("live") each, discount factor 0.3, target 1,000, $1,300 in all. Its book did answer on the
  gateway host the project already uses, but 14 to 24 seconds old (see `sports-maker-feasibility.md`), and its
  trade file is published hours later without the taker side.
- Not re-checked by me: the other venues' filings, the ForecastEx program, the Novig and ProphetX rebates.
- What follows from it: Gemini's program is the one that can be tested from public data the way Kalshi's was. It
  is pre-declared as Test G in `predeclared-2026-12-08-makers.md`.
