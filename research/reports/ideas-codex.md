# Can a US trader earn the spread on short-dated crypto contracts?

**I found no repeatable trade that cleared both $20 net and 15% annualized at verifiable size.** Holding the recorded BTC maker fills to settlement earned 1.00¢ per contract across 24 windows and lost 0.99¢ across seven later windows. The most promising variant, posting only for the early favorite, averaged $25.73 per modeled fill in the later sample. Six of those seven favorites won. A separate 29-day check put the average at $6.28 per 1,000 BTC contracts even if the trader always got the posted bid.

The clearest two-leg opportunity was a BTC hourly strike against a 15-minute contract. Matching the cheapest prints over five seconds produced $24.95 in hindsight. A one-second reaction delay cut it to $13.08. The spot model also flagged one winning later-day print above the threshold, but repricing it with spot known when it traded cut its expected net from $28.34 to $8.60. These are candidates for a depth recording. Neither tape establishes that another trader could have taken both the price and size.

## Ideas ranked for further work

| Rank | Mechanism and counterparty | Public test and main way it can mislead |
|---|---|---|
| 1 | A trader seeking immediate execution in an already lopsided BTC window may pay a passive maker for immediacy. | **Tested.** Use signed Kalshi executions and settlement, then commit a quote before later trades. The makers that actually filled may have much faster cancellation and better queue position. |
| 2 | Hourly strike traders and 15-minute up/down traders can move at different speeds even when both contracts use the same closing index average. | **Tested.** Compare the nearest bracketing strikes, sided candles and then sided executions. The profit can require buying both legs in different seconds. |
| 3 | As the closing average accumulates, someone trading off the latest spot price alone may overpay for a reversal. | **Tested.** Reconstruct the average so far from Kraken and compare delayed trades with settlement. A single exchange's deviation from the index can dominate the remaining uncertainty. |
| 4 | After spot jumps, resting quotes on the binary may take time to adjust to distance from the strike and recent volatility. | **Tested.** Match delayed, spot-derived valuations to the aggressor's side and print size. A model error can look like a stale price even when the market moved first. |
| 5 | Large same-side sweeps may reveal when informed takers are picking off a queue. A maker could avoid quoting immediately after a sweep. | Group public executions by exchange timestamp, price levels and side. Compare the *next* clocked posting opportunity across matched volatility regimes. One market order can produce many prints. |
| 6 | Kraken and Coinbase can temporarily disagree. A maker relying on one venue may sell too cheaply when independent USD books agree against it. | Use synchronized spot trades, constituent freshness, market tape and published fixings. Exchange clocks, bid/ask bounce and unequal trade rates can manufacture apparent consensus. |
| 7 | On a volatile hour, hedgers may bid up nearby hourly strikes relative to the volatility implied by up/down contracts. | Compare digital prices against one fitted terminal distribution, using the same index average, time and forward. A sloping volatility smile and jump risk can justify different implied volatilities. |
| 8 | At the start of a window, traders using the last spot tick may anchor to the wrong opening average before the target is widely visible. | Timestamp public target publication, first two-sided prices and the preceding minute of spot. A final market record cannot establish when the target became visible. |
| 9 | BTC news can move ETH before a thinner ETH binary updates. A taker might beat stale ETH orders when BTC and ETH spot move together. | Compare delayed ETH-side prints after BTC shocks, conditioning on contemporaneous ETH spot. A common move or an old ETH print can masquerade as a BTC lead. |

The ranking weighs evidence, observable size and the feasibility of the next test. Earlier work compared the US venues' tapes against each other, examined taker calibration by whole minute and replayed cross-venue convergence. Here the comparison is against the maker's own fills, a spot-based forecast, or a different contract on the same venue. All contract legs in the tests are on Kalshi, available to eligible US participants subject to the series restrictions. Kraken supplies observations only. [Earlier structural study](structural-scan.md) · [Convergence replay](convergence-book.md) · [Project summary](SLICE1-SUMMARY.md)

## Contracts, sample and fees

Kalshi pays YES when the closing average is at least the opening target. BTC uses BRTI and ETH uses ETHUSDRTI. The closing observation is the simple average of 60 index values in the minute before expiry, rounded to two decimals. I checked the published result against the target and `expiration_value`. Kraken contributes USD trades from one venue. CF Benchmarks constructs its reference index from order data across eligible venues. [BTC contract record](https://api.elections.kalshi.com/trade-api/v2/markets/KXBTC15M-26DEC011715-15) · [ETH contract record](https://api.elections.kalshi.com/trade-api/v2/markets/KXETH15M-26DEC011715-15) · [BRTI methodology](https://www.cfbenchmarks.com/data/indices/BRTI)

The discovery sample uses every regularly spaced cached window from the Dec 2 US trade date. BTC opens hourly from Dec 1 at 22:00 UTC through Dec 2 at 21:00. ETH opens every other hour through 20:00. Three extra contiguous BTC tapes in the cache fall outside that sampling rule. After seeing a positive BTC maker markout, I chose a later sample by clock time, before reading its tapes. On Dec 3 the BTC windows open at 00:00 UTC and every three hours through 21:00. ETH opens every six hours through 18:00. Each window lasts 15 minutes. The settlement tests use each market as a unit of uncertainty because all its prints share a payout. [Kalshi public trades](https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=KXBTC15M-26DEC011715-15&limit=1) · [Discovery market records](https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXBTC15M&status=settled&min_close_ts=1796162400&max_close_ts=1796248800&limit=1000)

Both 15-minute series and both hourly strike series report `quadratic` with multiplier 1. The historical series-change queries and the event-override query returned empty lists. Each modeled taker order pays 0.07 × quantity × price × (1 − price), rounded up to the cent. Makers pay zero. Kalshi receives the taker fee. The maker's return comes from the price and subsequent payout or sale. The alert requires **at least $20 net on one trade and 15% simple annualized**. For a hold to settlement the annualized fraction is net profit divided by premium plus fees, multiplied by one year divided by time until the published settlement. This describes the time capital was tied up. It omits idle time and cannot estimate a year's earnings. [BTC fees](https://api.elections.kalshi.com/trade-api/v2/series/KXBTC15M) · [ETH fees](https://api.elections.kalshi.com/trade-api/v2/series/KXETH15M) · [Event overrides](https://api.elections.kalshi.com/trade-api/v2/events/fee_changes?show_historical=true) · [Fee implementation](../src/venues/fees.ts)

## 1. What makers earned on the recorded fills

A YES taker bought from a maker at price p. The maker's subsequent markout per contract is p minus the later YES price. A NO taker gives the maker the opposite exposure. Each execution enters once at its printed quantity. The horizon mark is the last exchange timestamp at or before the horizon, strictly after entry and at most one second old. Simultaneous prints contribute their volume-weighted price to that mark. Marks end at the close. Settlement uses the actual binary payout on every print. Quantities reconcile to the exchange's published volume to a hundredth of a contract in every sampled tape. [Maker calculation](../scripts/ideas-codex/maker.mts)

| Sample | Asset | Markets | Prints | Contracts | 1 s, ¢ | 5 s, ¢ | 30 s, ¢ | 60 s, ¢ | Settlement, ¢ | 95% interval, ¢ | Mean $/print at settlement |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| Discovery | BTC | 24 | 1,293,631 | 123,885,953.78 | -0.004 | 0.054 | 0.163 | 0.257 | 0.997 | -0.042 to 2.036 | 0.95 |
| Discovery | ETH | 12 | 79,360 | 3,783,067.77 | -0.078 | 0.043 | -0.112 | -0.020 | -1.904 | -3.677 to -0.132 | -0.91 |
| Holdout | BTC | 7 | 473,034 | 40,977,224.72 | 0.093 | 0.091 | 0.115 | 0.005 | -0.987 | -3.489 to 1.515 | -0.85 |
| Holdout | ETH | 4 | 34,776 | 1,633,713.66 | 0.252 | 0.341 | 0.272 | -0.445 | -4.213 | -7.500 to -0.926 | -1.98 |

The intervals cluster by market and use a Student reference. The holdout had seven of the eight scheduled BTC windows. Kalshi's settled listing omits eight consecutive BTC quarter-hour closes on Dec 3, and an unfiltered query around the scheduled 09:15 UTC close returned no market. I kept the original schedule. This leaves a gap during a volatile period. [Unfiltered listing at the missing close](https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXBTC15M&min_close_ts=1796289299&max_close_ts=1796289301&limit=1000)

Spread bounce matters. Requiring a fresh bid hit and ask lifted gives a discovery one-second midpoint markout of +0.020¢ for BTC and −0.117¢ for ETH. Pricing an immediate unwind at the appropriate side and charging a taker exit fee gave BTC −0.94¢ at one second and −0.57¢ at 60 seconds. ETH gave −1.46¢ and −0.78¢. These are price sensitivities with unverified exit depth. Median discovery print sizes were 11.48 BTC contracts and 12 ETH contracts.

**Where the apparent BTC spread came from.** In the discovery windows, buying the favorite as maker with more than five minutes left and YES below 0.20 or at least 0.80 earned 7.81¢ per contract. Buying the longshot in those same tails lost 7.11¢. The two sides attracted different volumes. In the final-minute middle band the BTC settlement markout looks even larger at 8.10¢, but only two markets contributed. The earlier half earned 15.63¢ and the later half lost 18.53¢ there.

The joint breakdown below uses signed cents per contract at **1, 5, 30 and 60 seconds, then settlement**, in that order. A dash means the mark would fall at or beyond the close. The maker script also emits denominators, both sample halves and the later-day cross-tab.

| Seconds left | YES price | BTC, discovery | ETH, discovery |
|---|---|---|---|
| (0,60]s | [0,.20) | 0.02 / 0.01 / 0.04 / — / 0.07 | 0.09 / 0.60 / 0.28 / — / 0.25 |
| (0,60]s | [.20,.80) | 0.36 / 1.12 / 7.80 / — / 8.10 | -3.05 / -2.58 / -2.37 / — / -2.16 |
| (0,60]s | [.80,1] | 0.06 / 0.04 / -0.02 / — / 0.04 | 0.14 / 0.39 / 1.23 / — / 0.49 |
| (60,300]s | [0,.20) | 0.01 / 0.03 / 0.09 / 0.09 / -0.01 | 0.03 / 0.28 / 0.05 / 0.45 / -0.32 |
| (60,300]s | [.20,.80) | -0.65 / 0.10 / 0.03 / 0.26 / -0.25 | -0.29 / -0.39 / -1.02 / -1.18 / -4.65 |
| (60,300]s | [.80,1] | -0.03 / -0.01 / -0.00 / -0.20 / 0.24 | -0.13 / -0.02 / -0.22 / -0.43 / -0.66 |
| (300,900]s | [0,.20) | 0.08 / 0.07 / 0.09 / 0.39 / 2.55 | 0.36 / 0.45 / 0.82 / 0.98 / 0.66 |
| (300,900]s | [.20,.80) | 0.01 / 0.08 / 0.31 / 0.56 / 1.53 | -0.15 / -0.12 / -0.20 / 0.12 / -4.39 |
| (300,900]s | [.80,1] | 0.10 / 0.08 / 0.08 / 0.02 / 2.92 | 0.11 / 0.41 / 0.67 / 0.39 / -0.33 |

**Could a passive order capture it?** Every five seconds in the first ten minutes, a clocked rule looks for a bid hit and an ask lifted within the last second, both in the same price tail. It would post the two observed prices after a one-second delay and leave them for three seconds. The strict replay credits volume only when a later buyer paid above that ask or a seller sold below that bid. It charges the posted price, uses each execution at most once and limits filled inventory to 1,000 contracts on each side per market. It holds fills to the published settlement. This requires acceptance at the intended price, timely cancellation, and order flow still large enough to trade through the trader's added quantity. A conditional large-print result also requires being able to receive large fills without taking all the small ones first. The tape cannot establish any of those conditions. [Clocked maker replay](../scripts/ideas-codex/maker-post.mts)

| Sample | Asset | Attempted side orders | Filled | Contracts | Total net $ | Mean $/filled order | 95% interval, $ | Wins ≥$20 / losses ≥$20 | Simple annualized % |
|---|---|---:|---:|---:|---:|---:|---|---|---:|
| Discovery | BTC | 132 | 62 | 45,000.00 | 85.90 | 1.39 | -6.12 to 8.89 | 28 / 28 | 19,270 |
| Discovery | ETH | 113 | 69 | 14,973.77 | -786.67 | -11.40 | -42.50 to 19.70 | 17 / 15 | -567,978 |
| Holdout | BTC | 29 | 17 | 14,000.00 | -24.12 | -1.42 | -6.77 to 3.93 | 8 / 9 | -22,112 |
| Holdout | ETH | 71 | 37 | 6,657.95 | 91.85 | 2.48 | -0.25 to 5.21 | 6 / 5 | 187,471 |

The two-sided rule missed the dollar threshold on both days for both assets. Giving a BTC order priority even at a touch increased the discovery mean to $6.84. Excluding orders that might have been marketable on arrival changed it to −$4.22. A retrospective size filter also looks tempting. Discovery tail markouts implied a minimum of 743 contracts for $20. The 1,438 later prints large enough averaged $18.15 after clipping size to 1,000, with a market-cluster interval of −$4.87 to +$41.18. A maker choosing where to stand does not get to see the incoming print size.

**Favorite-only follow-up.** Restricting the same posting rule to buying the favorite yielded $63.21 per modeled BTC fill on the discovery tape and $25.73 on the holdout, above both numerical thresholds. The latter is eight fills across seven markets. Its market-cluster 95% interval runs from −$280.14 to +$331.61 per fill. The worst lost $830. The first qualifying favorite in each holdout market won six of seven at a mean premium of $0.829. The Wilson lower bound on its win probability is 0.487.

A longer check uses the first minute-close with both sides in the same early price tail, once per market, in minutes 1–9. It uses the cached candles before the discovery sample, from Nov 3 through Dec 1 at 21:45 UTC. This directly tests whether choosing the first early favorite and receiving a passive price could support the tape result. The first BTC favorite won 1,524 of 1,791 markets. Granting the original bid and 1,000 contracts on every signal earned **$6.28 per market** (95% interval by UTC day −$8.68 to +$21.24). Buying at the next minute's ask with the taker fee lost $13.62. In the 588 markets where that ask fell below the original bid, paying the original bid lost **$82.05** on average. ETH's corresponding means were +$6.02, −$10.16 and −$73.82 across 1,838 first signals and 626 adverse moves. Candle size is unknown. The BTC $6.28 annualizes to 271% even allowing a day of capital commitment, but gets less than a third of the required dollars. This is the strongest evidence against counting the short tape's favorite-only return as a retail edge. [Historical check](../scripts/ideas-codex/maker-history.mts) · [Public candle source](https://api.elections.kalshi.com/trade-api/v2/series/KXBTC15M/markets/KXBTC15M-26DEC011715-15/candlesticks?start_ts=1796162400&end_ts=1796163300&period_interval=1)

## 2. Buying the cheaper claim at a shared hourly fixing

An hourly “above” strike and a 15-minute up/down target can bracket each other. Buy YES on the lower threshold and NO on the higher one. At least one leg pays $1 and both pay between the thresholds. The screen requires the same currency, closing instant, index and 60-second average, plus at least one cent of strike separation for strict inequality and rounding. Both markets had to be open. The script checked their published fixing values and results. For each close it examined the nearest eligible hourly strike on either side of the 15-minute target at each of the 14 pre-close minute ends. Buying NO costs one minus the YES bid. Candle prices have no displayed quantity, so every positive after-fee candidate is checked against subsequent trades with the required aggressor side. [Hourly BTC market](https://api.elections.kalshi.com/trade-api/v2/markets/KXBTCD-26DEC0123-T59699.99) · [15-minute leg](https://api.elections.kalshi.com/trade-api/v2/markets/KXBTC15M-26DEC012300-00) · [Hourly ETH source](https://api.elections.kalshi.com/trade-api/v2/series/KXETHD) · [Endpoint calculation](../scripts/ideas-codex/endpoint.mts)

| Sample | Asset | Eligible hourly closes | Usable pair-minutes | Gross positive | After both fees |
|---|---|---:|---:|---:|---:|
| Dec 1 23:00–Dec 2 22:00 UTC | BTC | 24 | 577 | 10 | 1 |
| Same | ETH | 24 | 516 | 3 | 0 |
| Dec 2 23:00–Dec 3 22:00 UTC | BTC | 20 | 505 | 11 | 1 |
| Same | ETH | 20 | 465 | 2 | 0 |

On the later day, the 07:00 and 08:00 UTC fixings lacked eligible hourly brackets, and the 09:00 and 10:00 UTC 15-minute closes were absent for both assets. The positive holdout quote at 05:57 UTC on BTC earned $3.95 per 1,000 pairs and needed 5,056 pairs for $20. Its best rolling one-second tape match was $6.02. The best combinations over five seconds starting at delays of zero, one and five seconds gave $8.21, $7.37 and $9.00. Neither day verified a $20 single trade. The closest case was on the discovery day.

On Dec 2 at 03:57:00 UTC, the 15-minute BTC YES ask was $0.974 at a $59,699.27 target. Hourly NO cost $0.020 at a strictly higher $59,699.99 strike. The after-fee floor was $2.84 per 1,000 pairs. At the quoted prices it took 7,009 whole pairs to reach $20. The later settlement came 331.283 seconds after the signal, which would annualize that floor to 27,246% if both legs filled. Both sides had compatible executions in the first second. Even allocating the cheapest prints to the trader produced only $14.02 on 4,433 pairs there. [Candle prices for the two legs](https://api.elections.kalshi.com/trade-api/v2/markets/candlesticks?market_tickers=KXBTC15M-26DEC012300-00%2CKXBTCD-26DEC0123-T59699.99&start_ts=1796183100&end_ts=1796184000&period_interval=1)

Pooling the first five seconds in hindsight yielded $24.95 on 5,703.55 matched pairs. Moving the five-second interval one second later cut the optimistic result to $13.08. Starting five seconds later gave $0. Buying each leg in arrival order at the original price limit, up to 7,009 each, took 6,273.58 YES and 5,703.55 NO. Paying for those extra YES contracts left a **worst-case loss of $531.27**, even with access to every qualifying print. Capturing the $24.95 would require the cheaper prints on both legs while avoiding the unmatched position.

## 3. Does Kraken spot lead Kalshi?

At each whole second, the spot input is the last Kraken USD trade already observed. Each timestamp in an average uses this previous-tick convention. A new signal requires a current spot trade no more than five seconds old. I adjust the single-exchange level by the difference between Kraken's opening-minute average and Kalshi's opening target. The volatility estimate uses nonoverlapping five-second USD changes over the preceding 15 minutes. I add the mean squared opening-adjusted fixing error from up to 24 earlier quarter-hours of the same asset, requiring at least four already settled at this window's open. The first discovery window in each asset lacks that history. The model assumes zero drift and normal increments. It sees no later spot tick or closing outcome. It assumes the published opening target was known by the decision time. [Kraken trade endpoint](https://docs.kraken.com/api-reference/market-data/get-recent-trades) · [Model](../scripts/ideas-codex/fair-value.mjs)

| Sample | Asset | Ends | Mean signed error, $ | Mean absolute error, $ | RMSE, $ | Max absolute error, $ | Opening-adjusted MAE, $ | Wrong side raw / adjusted |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Discovery | BTC | 24 | 0.389 | 2.634 | 3.739 | 9.502 | 3.001 | 0 / 0 |
| Discovery | ETH | 12 | 0.017 | 0.128 | 0.148 | 0.291 | 0.131 | 0 / 0 |
| Holdout | BTC | 7 | 10.311 | 10.311 | 12.559 | 19.027 | 4.057 | 0 / 0 |
| Holdout | ETH | 4 | 0.121 | 0.238 | 0.296 | 0.523 | 0.297 | 0 / 0 |

Error is Kraken's closing-minute average minus Kalshi's published expiration value. All selected windows landed on the right side at the end. The selected windows understate basis risk. Across the 92 covered quarter-hours in the longer holdout spot extract, the largest raw BTC discrepancy was **$274.84**. The closing-minute Kraken prices in that window were at most 1.20 seconds old. A fresh single-venue trade price can differ materially from the benchmark. Discovery spot prices were also intermittently old. The last trade was over five seconds old on 143 of 1,440 sampled BTC fixing seconds and 273 of 720 ETH seconds. Earlier observed ticks remain in the average when spot stands still. [Largest discrepancy, published market](https://api.elections.kalshi.com/trade-api/v2/markets/KXBTC15M-26DEC030515-15)

Two tests distinguish prices someone actually paid from a decision someone could have made. The first scores each recorded aggressor against the model as of one or five whole seconds earlier, charging the fee on the lesser of the print and 1,000 contracts. The second makes a decision every 15 seconds starting 30 seconds after open. It uses each side's most recent aggressor print strictly before the decision and no more than two seconds old. If the references imply a crossed book, it skips the decision. It selects the side with the greatest positive model edge and sets the original reference price as its limit. The dollar screen requires projected net of at least $20 at the 1,000-contract cap. The first same-side print within one second after the specified delay must meet that limit. The replay credits just that print, capped at 1,000. An attempt which misses can retry at the next clock. A match ends the strategy for that market. This tests timing and size while granting access to someone else's execution. [Tape and delay calculation](../scripts/ideas-codex/spot-tape.mjs)

**Timing.** For each window I correlated one-second changes in spot-derived fair value and the midpoint of fresh, noncrossed opposite-side Kalshi prints. Each market gets equal weight. With BTC spot one second ahead, correlations averaged −0.005 on discovery and −0.011 on holdout. In the same second they were +0.289 and +0.390. With Kalshi one second ahead they were +0.202 and +0.256. With spot five seconds ahead they were +0.011 and +0.003. ETH showed the same ordering at one second. This tape gives little support for a usable Kraken lead.

The following rows use only pre-fixing prints. “Positive” means the lagged model favored the side the actual taker bought after the rounded fee. The cents column gives the subsequent settlement return per contract on that subset. The final column counts prints projecting both thresholds at their observed, capped size and how many subsequently realized both. Those overlapping bets within each binary window share the same outcome.

| Sample | Asset | 1 s positive / assessed | Realized ¢ | 5 s positive / assessed | Realized ¢ | 5 s projected / also realized |
|---|---|---:|---:|---:|---:|---|
| Discovery | BTC | 305,369 / 1,045,432 | -1.00 | 324,037 / 1,038,537 | -0.96 | 11,314 / 5,571 |
| Discovery | ETH | 15,198 / 46,449 | 3.00 | 16,546 / 46,607 | 3.88 | 302 / 119 |
| Holdout | BTC | 135,145 / 425,169 | 6.81 | 145,655 / 422,253 | 4.79 | 4,661 / 2,394 |
| Holdout | ETH | 9,739 / 27,491 | 7.15 | 10,917 / 27,567 | 7.73 | 186 / 54 |

The fixed-clock dollar screen below uses one entry per market. Each pair of figures shows one-second / five-second delay. The last column prices a sale after 30 seconds using the first opposing-side print within the next second, limited to the smaller of entry and exit quantities and charging both taker fees.

| Sample | Asset | Matched entries | Median contracts | Largest projected net, $ | Total settlement net, $ | Entries projecting both | Also realized both | Total 30 s exit net, $ |
|---|---|---:|---|---|---|---|---|---|
| Discovery | BTC | 23 / 23 | 19.00 / 12.94 | 3.94 / 10.64 | 88.03 / 85.71 | 0 / 0 | 0 / 0 | -6.20 / -12.76 |
| Discovery | ETH | 10 / 10 | 2.47 / 2.50 | 2.70 / 1.78 | 5.81 / 13.33 | 0 / 0 | 0 / 0 | -0.97 / -2.37 |
| Holdout | BTC | 7 / 7 | 7.17 / 2.68 | 1.77 / 28.34 | 2.28 / 162.31 | 0 / 1 | 0 / 1 | -0.80 / -1.00 |
| Holdout | ETH | 4 / 4 | 9.71 / 3.73 | 1.39 / 0.65 | 19.07 / 9.45 | 0 / 0 | 0 / 0 | -0.40 / -0.10 |

**One later BTC trade passed on the old signal.** At 15:01:00 UTC on Dec 3 the model valued YES at 0.486 and set a $0.44 limit. Five seconds later 258.85 contracts traded at $0.36. Applying the old probability to the later price gave $28.34 expected net. A buyer holding that print to its YES payout would have earned $161.48 on $97.37 of premium and fees. At the original $0.44 limit, this size projected just $7.34. By the fill the observable Kraken valuation had fallen to 0.409, leaving **$8.60 expected** at the actual price. The return in the table is dominated by one binary outcome. There was no independently supported $20 advantage at the time and size of execution. [Published holdout market](https://api.elections.kalshi.com/trade-api/v2/markets/KXBTC15M-26DEC031015-15)

**Check on different markets.** At exactly five minutes after open, score the model against the minute-close midpoint on windows excluded from the trade-tape sample. Require at least 2¢ of projected edge after the fee on one contract. Keep the side fixed and require the next minute's executable quote to be at least as favorable. On the holdout the market midpoint had a lower Brier score for both assets. Fourteen qualifying BTC quotes persisted and lost 10.84¢ per contract on average. Nine ETH quotes persisted and lost 24.19¢. Their first-day counterparts earned 2.45¢ on 11 BTC selections and lost 15.76¢ on nine ETH selections. Published minutes lack size, and the candle cache ends before the last scheduled holdout windows. [Candle check](../scripts/ideas-codex/spot-candles.mjs)

## 4. What the closing average revealed in the final minute

To approximate the index fixing, I sample Kraken at the 60 integer seconds from close minus 60 through close minus one. At a decision time, each elapsed second contributes its already observed price. For the unknown seconds, the conditional mean is the latest spot. Future price increments receive weights proportional to how many remaining fixings they affect. I use the resulting variance of the average plus the historical proxy-error variance. The comparison model uses the latest spot and the variance of a single terminal price. Both use the same opening correction, volatility and historical error. Scores compare both models and a Kalshi print no more than two seconds old on exactly the same windows. Brier score is the mean squared probability error, so lower is better. [Fixing calculation](../scripts/ideas-codex/fair-value.mjs) · [Scores and orders](../scripts/ideas-codex/spot-tape.mjs)

Each cell gives **markets / partial-average Brier / terminal-spot Brier / Kalshi Brier** at the decision clock. Very small scores round to zero here. The sample is sparse when ETH has no recent market trade.

| Sample | Asset | 60 s left | 30 s left | 10 s left |
|---|---|---|---|---|
| Discovery | BTC | 21 / 0.03132 / 0.03171 / 0.03787 | 21 / 0.00371 / 0.01064 / 0.00020 | 21 / 0.00043 / 0.02593 / 0.00000 |
| Discovery | ETH | 2 / 0.14609 / 0.13799 / 0.18605 | 5 / 0.00018 / 0.01307 / 0.00007 | 3 / 0.00000 / 0.00144 / 0.00000 |
| Holdout | BTC | 6 / 0.01147 / 0.02024 / 0.03227 | 7 / 0.00005 / 0.00238 / 0.00000 | 7 / 0.00000 / 0.00001 / 0.00000 |
| Holdout | ETH | 2 / 0.03015 / 0.06023 / 0.00605 | 1 / 0.00000 / 0.00377 / 0.00000 | 2 / 0.00000 / 0.00000 / 0.00000 |

BTC's known average improved the 10-second forecast relative to a terminal spot price, especially on discovery. By then the market was generally already trading near the winning side. The five-second-lag print screen found many apparent opportunities in the final minute, but buying the model-favored prints **lost money per contract for both assets on both dates**.

| Sample | Asset | 1 s positive / assessed | Realized ¢ | 5 s positive / assessed | Realized ¢ | 5 s projected / also realized |
|---|---|---:|---:|---:|---:|---|
| Discovery | BTC | 14,203 / 39,532 | -4.53 | 13,030 / 34,308 | -3.89 | 1,734 / 4 |
| Discovery | ETH | 1,011 / 3,125 | 3.76 | 1,060 / 2,641 | -1.99 | 85 / 10 |
| Holdout | BTC | 5,996 / 15,680 | -1.42 | 5,613 / 13,084 | -2.59 | 418 / 1 |
| Holdout | ETH | 743 / 2,137 | 1.13 | 819 / 1,700 | -3.64 | 15 / 0 |

For an actionable check, apply the fixed-clock dollar screen at 60, 30 and 10 seconds left, stopping after the first matched print per market. With a one-second delay it matched two discovery BTC entries (−$1.97 combined), one discovery ETH entry (+$0.02) and one holdout ETH entry (−$2.99). At five seconds only the two discovery BTC entries matched (−$1.62 combined). No matched entry projected $20 at the size that printed. The maximum projected net on any of these fills was $5.34. The full replay output includes independent checkpoint-only and terminal-spot alternatives.

One BTC example shows what can go wrong when the model assigns too much probability to a last-second reversal. Ten seconds before the close it gave NO a 9.54% chance. Five seconds later 915.99 NO contracts printed at $0.001. The model projected $86.42 net at that size. The index finished at $59,641.36 against a $59,631.02 target, so holding NO to settlement lost $0.99 including the fee. This trade appears in the separate ten-second checkpoint strategy. A strategy that took its first eligible trade earlier in the window could not count it again. [Published outcome](https://api.elections.kalshi.com/trade-api/v2/markets/KXBTC15M-26DEC012115-15)

## What I could not verify and what I would test next

The remaining uncertainty that matters most is how much of both hourly and 15-minute books was available at the same instant. Both positive BTC comparisons occurred three minutes before a shared fixing. That timing emerged from the data. I would record both public books with exchange and receive times across new hour-ends, lock the timing rule before collection, and count an opportunity only at the depth still available after the chosen delay. A partial hedge must carry the cost of its unmatched contracts.

For makers, post-only acceptance, queue ahead, cancellations and unfilled exposure are unobserved. Even a trade through the limit can change when an extra order enters the book. A read-only depth replay on new dates should record these quantities wherever public data permits and carry forward the predeclared inventory budget. For fair value, the most informative next comparison is a second synchronized USD venue on near-strike fixings, checking cross-venue basis against the published index. The current record contains final targets and settlement times but gives no timestamp for when the opening target was first broadcast. Ideas 5–9 in the ranking remain untested.

## Reproduction and data inventory

Run from `research/` in the task worktree. Source fetchers use public unauthenticated GET requests. Run the Kalshi fetchers sequentially. Data and derived JSON are under `C:\Users\Ryanp\Projects\research-ideas-data\codex\`. The first-day Kalshi tapes and minute candles are read from the original cache specified in the brief. Each replay is independent. Alternative clock delays, thresholds and execution assumptions reuse observations across experiments and their results cannot be added.

```powershell
node scripts/ideas-codex/fetch-kalshi.mjs
node scripts/ideas-codex/fetch-holdout.mjs
node scripts/ideas-codex/fetch-spot.mjs
node scripts/ideas-codex/fetch-spot.mjs --holdout
node --import tsx scripts/ideas-codex/endpoint.mts
node --import tsx scripts/ideas-codex/endpoint.mts --holdout
node --import tsx scripts/ideas-codex/maker.mts
node --import tsx scripts/ideas-codex/maker.mts --holdout
node --import tsx scripts/ideas-codex/maker-post.mts
node --import tsx scripts/ideas-codex/maker-post.mts --holdout
node --import tsx scripts/ideas-codex/maker-history.mts
node --import tsx scripts/ideas-codex/spot-tape.mjs
node --import tsx scripts/ideas-codex/spot-tape.mjs --holdout
node --import tsx scripts/ideas-codex/spot-candles.mjs
node --import tsx scripts/ideas-codex/spot-candles.mjs --holdout
node scripts/ideas-codex/tables.mjs
node scripts/ideas-codex/fetch-spot.mjs --inventory
node scripts/ideas-codex/fetch-spot.mjs --holdout --inventory
node scripts/ideas-codex/fetch-holdout.mjs --inventory
node scripts/ideas-codex/inventory.mjs
npm run typecheck
npm test
```

The acquisition used paginated public APIs throughout. It fetched **zero bulk archives**. The [complete request inventory](../../../research-ideas-data/codex/request-inventory.csv) lists each contributing response by exact URL and decoded bytes, including the preliminary endpoint queries. The commands above regenerate the inventory locally. The captured responses total 245,844,270 decoded bytes across 1,357 pages and metadata requests. The external data folder, including derived exports, occupied about 131 MB at verification.

| Public source | Discovery responses / bytes | Holdout responses / bytes |
|---|---:|---:|
| Kraken BTC/USD trades | 126 / 8,668,066 | 436 / 29,997,289 |
| Kraken ETH/USD trades | 39 / 2,605,856 | 106 / 7,082,648 |
| Kalshi 15-minute listings, series and fee metadata | 7 / 423,543 | 3 / 422,090 |
| Kalshi 15-minute tape | Existing approved cache | 513 / 152,165,100 |
| Kalshi matched hourly and up/down study | 68 / 23,981,877 | 56 / 19,929,600 |
| Kalshi preliminary tape interval | 3 / 568,201 | — |

The Kraken exports include a first post-cutoff print as a coverage check and retain only past prices when scoring. All exchange trade IDs in each download were contiguous after removing duplicate page boundaries. The independent warm-up overlap matched on all 5,716 BTC and 2,023 ETH trades. Full market-level output, markout cell sizes, delayed entry details and source manifests are retained in the data folder. The scripts ran on the cached data, project typechecking passed, and all 113 existing tests passed.
