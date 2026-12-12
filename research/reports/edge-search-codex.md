# Search for repeatable public information advantages

**None of 31 screens through round 3 earned a forward test.** The [register](edge-register.md) now has 55 ideas. [Round 3](#round-3--december-11-2026) closed the declared crypto reversal as chance on both assets. The Treasury and silver corrections each improved the midpoint by less than one standard error. Both lost money after costs, including with the print-based resting bids. The strongest adverse result worth checking on untouched contracts was the hockey overtime model.

## Round 1 · December 11, 2026

**None of nine exploratory screens earned a forward test.** Eight had later entries. Seven of those lost money after costs. The one positive rule went against early ether price moves that exceeded a volatility estimate. It earned 1.39¢ per contract across 79 later events, with a 5.22¢ standard error and t of 0.27. It lost 10.81¢ per contract in October. The coastal forecast screen had no later entries, so I added the state gasoline screen to obtain eight measured later results.

The minimum was a positive after-cost mean, t ≥ 2, at least 50 independent bets and an identifiable mechanism. Even before allowing for nine looks and common shocks, the highest later t was 0.27. There is no sizing proposal or deciding data pull. The next untested idea by initial rank is **E010**, translating the option volatility term structure into daily S&P 500 range probabilities. First check the historical timestamps and data permissions.

The [register](edge-register.md) holds all 25 hypotheses, ranking assumptions, exact rule definitions, sources and dates. The rankings are search priorities from before scoring. They assume a 100-lot fills, and they are not estimates of established income. All screens use Kalshi. No other trading account is assumed.

### Later results after costs

Entries are separate underlying events. The mean, ordinary sample standard error, and average quoted width are in cents per contract. The date column groups repeated observations with a common calendar shock. The last column shows dollars with 100 contracts per entry. No claimed fills.

|ID|Signal|Earlier n / mean ¢|Later n|Dates|Mean ¢|SE ¢|t|Date-clustered t|Width ¢|Net at 100|
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|E001|Airport five-minute reports → hourly LA temperature|165 / −2.79|273|38|−5.82|1.64|−3.55|−4.14|3.72|−$1,590.08|
|E002|Prior creator maxima → weekly views|30 / −14.90|59|6|−7.78|2.31|−3.37|−2.02|5.19|−$458.79|
|E003|US BTC futures premium impulse → 15-minute fixing|27 / −3.11|108|35|−6.95|4.52|−1.54|−1.42|1.00|−$750.78|
|E004|Early ETH price move versus spot volatility|43 / −10.81|79|33|+1.39|5.22|0.27|0.29|1.04|+$109.51|
|E005|NBA win price → home margin|3 / −54.91|11|9|−13.55|13.93|−0.97|−1.04|1.09|−$149.07|
|E006|NHL visitor on consecutive road nights|14 / +7.54|22|16|−7.31|10.75|−0.68|−0.75|1.00|−$160.80|
|E007|Aviation forecast coastal gradient → daily high|1 / +20.78|0|0|—|—|—|—|—|$0.00|
|E008|Four-day TSA partial → weekly average|35 / −8.05|66|66|−5.82|3.58|−1.63|−1.63|3.29|−$383.85|
|E009|Four state changes → national gasoline price|12 / +14.15|30|30|−6.25|4.08|−1.53|−1.53|1.73|−$187.54|

E001–007 use October 13–31 and November 1–December 8, 2026. E008 uses the Sundays in 2024 and January 5, 2025 through September 27, 2026. I excluded the final quarter of 2026 because the TSA availability check showed recent counts. E009 uses August 28–September 19 and September 20–November 10, 2026. The saved tables have 978 rows, 648 later. Those are counts of decisions across different rules. No pooled independence or portfolio return is implied.

### What the screens measured

- **E001.** The five-minute KLAX T-group is a proxy for the Synoptic index. Integer Celsius reports and the nearest available strike left 361 of 400 training observations in the (0,1] °F difference bin. That gave the rule little ability to separate hours. Only 479 of 1,232 prospective lines had usable quotes. The temperature losses remain negative when clustered by day.
- **E002.** Past creator-specific threshold wins did poorly against the price by Saturday, when much of the week was observable. The scorer excluded 75 lines that had already closed. Of 1,899 threshold comparisons meeting the history requirement, 717 had usable quotes. Only six week endings contribute to the later result. Even six may overstate independence if the same releases affect successive weeks.
- **E003–004.** Neither result supports paying for a faster feed. The BTC rule had 197 premium signals with quotes and 135 entries within the price cap. ETH had 676 usable initial readings, 122 signals and a subsequent quote for each. The ETH rule's later profit is about a quarter of one standard error. One position per fixing avoids ladder replication. Adjacent hours can still share volatility conditions.
- **E005–006.** Both depend on schedule proxies. Expected expiration less three hours may differ from tip or puck drop. A moneyline and a margin line were both quoted for 346 of 368 qualifying NBA games. Only 14 entries remained across both periods. For hockey, the October home outcome less midpoint was +10.75¢ on 14 qualifying games (SE 13.17¢), versus +3.41¢ on 111 controls. The weak sign gate held. The later losses leave no evidence that price setters missed travel. No sports advantage is claimed.
- **E007.** Each MOS station had 59 daily maxima including buffer dates. Only 27 dates had the required gradient and strike, 12 had a usable quote and just one met the cost cap. That was an earlier entry. The later sample cannot measure the forecast effect. An archive run time is not a receipt timestamp.
- **E008.** All 142 target Sundays had a projection. There were 52 training residuals, 115 usable quotes and 101 total entries. The nominal weekday release schedule is on [TSA's page](https://www.tsa.gov/travel/passenger-volumes), request 38. The archive lacks first-publication timestamps and may include revisions or holiday delays. Even granting the published partial counts, the weekend extrapolation lost money. The earlier column uses in-sample errors.
- **E009.** All 75 target dates had a complete lagged panel. The fitted slope on the difference between the weighted state change and national change was −0.6955 over 23 earlier dates. Of 48 quoted dates, 42 met the threshold. The in-sample profit disappeared later. The latest settled state contracts in requests 30–33 were dated November 10 or 14. Continuing availability is unverified.

### Reproduction and limitations

Only the independent research screens requested for this round were run. The register was written locally before pulling outcomes for each new rule. These are exploratory screens without a git declaration. The owner reserved commits and any formal deciding test for the main agent. Existing project verdicts are unchanged.

Use `C:\Users\Ryanp\Projects\research-ideas-data\edge-search\` on the study PC. Each E-number has a JSONL compact table with the signal, UTC decision seconds, YES bid and ask and quote time, chosen side, padded entry, order fee per contract, time charge, settlement time, side outcome and net dollars per unit. Its JSON companion has the early and later statistics, coverage and fitted parameters. No new raw downloads are needed to reproduce the results. From `research/` run the following offline.

~~~powershell
node --import tsx scripts/edge-search/check.ts
1..9 | ForEach-Object { node --import tsx ("scripts/edge-search/E{0:D3}.ts" -f $_) }
npm run typecheck
npm test
~~~

The [offline check](../scripts/edge-search/check.ts) recomputes the fee by integer arithmetic, cash and net from each quote. Each ID script reloads its saved bets when present. The summary code is shared. This is an internal consistency check. The main agent's independent reimplementation remains separate. To check without project code, split by the date column as in the register, take `entry = ask + .01` for YES or `1 − bid + .01` for NO, then `fee = ceil(700 × entry × (1−entry)) / 10000` per contract, using exact decimal arithmetic. Charge `(entry+fee) × .05 × max(86400,paid−at)/(365×86400)`. Subtract entry, fee and carry from the side outcome. Costs used for signal selection exclude unknown realized settlement delays. For E002, the decision reserves seven days of carry.

The headline SE is sample SD divided by √n. For the date sensitivity, center returns on the overall mean and sum those residuals within date, then compute `sqrt(G/(G−1) × sum(squared date sums)) / n` for G dates. Both use the same unweighted event mean. Repeated creators, teams and nearby market conditions can still correlate across dates. The largest acceptable spread is 20¢. The code takes the latest candle inside the window and skips an invalid final close. A candle has no depth, and the earlier price may have disappeared. The 1¢ cushion covers only a small adverse move. The 100-lot dollar column assumes capacity with no direct account fees beyond the [project taker convention](../src/venues/fees.ts). Specific historical fee changes, exact fill probability, taxes and operator time are not established. The 5% annual cash rate is an assumption.

### Source trail

`R1-http.jsonl` joins start and end by id. It records each URL, UTC time, response status, hash, free bytes and staged size at request start. Source URLs in the [register](edge-register.md) for future ideas are research leads. No observations from those uninspected links enter the results. The [collector](../scripts/edge-search/inputs.ts) and [quote reader](../scripts/edge-search/run.ts) show the paths and exact fields. Outcome and quote inputs came from the public Kalshi market and historical endpoints. No trading API authentication, live orders, access to pending tests, or database reads.

|IDs|Source and query for this round|
|---|---|
|All|Request 8 cutoff, 9 series including fee multipliers, 66 event fee changes (empty). Public Kalshi `/markets` and `/historical/markets` by series and close window. Binary result is the payoff. Single-market historical candles and batch market candles give the two YES closes in dollars.|
|E001|KXTEMPLAXHS plus [IEM](https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?help) LAX report type 1 METAR, October 12 to December 10. Quote requests 130–230.|
|E002|KXYTVIEWSW by name extracted from rules. August onward prior thresholds and settlement dates, quote requests 231–263. No retrospective chart lookup.|
|E003–004|[Local Coinbase inputs](../scripts/edge-search/local.ts) from sibling `funding-carry/{BTC-USD,BIP-20DEC30-CDE,ETH-USD}/YYYY-MM-DD.jsonl.gz`, October 12 to December 8. Array columns 0 (minute start seconds) and 4 (close), available after 60 seconds. Quote requests 264–301 and 302–408.|
|E005–006|KXNBAGAME, KXNBASPREAD and KXNHLGAME ticker date, teams, expected expiration, settlement and quote requests 409–460 and 461–512. No external box scores.|
|E007|KXHIGHLAX, KXHIGHTSFO, KXHIGHTSAN, KXHIGHMIA and [IEM GFS MOS](https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?help) runtime at 00 UTC for the next 00 UTC n_x. Requests 120–122 and 513–518 include a rate limit, retried more slowly. Quotes 519–529.|
|E008|KXTSAW including TSAW, 2023–2026 [TSA tables](https://www.tsa.gov/travel/passenger-volumes) and hourly quotes 530–671.|
|E009|KXAAAGASD and CA, FL, NY, TX suffixes in requests 675–686. [EIA SEDS physical consumption](https://www.eia.gov/state/seds/sep_use/total/csv/use_all_phy.csv) request 687, MSN MGTCP column 2023, weights 314150, 223757, 124770, 347210 in that order. Hourly quotes 688–734.|

### Capacity and checks

The offline checker sweeps all entries and settlements, including earlier data. Peak premium plus fees tied up in a single rule was $343.30 for E002. All nine modeled positions fit even a $5,000 account when assessed separately. A quote alone cannot establish that a 100-lot would have filled. The oldest entry quotes were three hours for E002 and five hours for E008. E003, E004 and E009 had exact entry candle times. Maximum ages for E001, E005, E006 and E007 were 4, 8, 5 and 2 minutes. The timing weaknesses would matter especially if a positive screen emerged.

December 11 UTC, 20:41:23–21:09:21, **734 requests**. The request log has 731 HTTP 200 responses, one 403 and one 404 on robots checks and one 429 on IEM. The fastest same-host start spacing was 1.551 seconds. Before the first bulk pull the disk guard stopped at the floor. PowerShell then showed 7.87 GiB free and later 13.41 GiB at resumption (progress log, 15:46–15:47 Eastern). Minimum free bytes at any actual request start were 11,668,860,928. Maximum staged folder size observed at request starts was 13,386,850 bytes. After raw cleanup the nine tables, nine summaries and request ledger totaled 883,209 bytes. `npm run typecheck` and `npm test` passed with 306 tests. The additional strict TypeScript check on the new scripts passed too.

## Round 2 · December 11, 2026

**No survivor in eleven new exploratory screens.** Nine had later bets. All nine lost money. Eight had both a fit sample and later bets. Of those, five worsened Brier accuracy and three received zero weight on earlier observations. No slow signal met the positive-information condition for print replay. The two unpriced screens and one empty calibration are coverage failures. The register distinguishes those and small samples from tested failures.

The strongest result ran against the hypothesis. **Bitcoin continuation after a volume burst lost 20.47¢** per contract on 65 later bets, including 3.04¢ of costs. The pull toward the last crossed $500 grid point lost 12.15¢ on 138 later bets, including 3.03¢ of costs. The respective midpoint residuals were −17.42¢ and −9.13¢ (unrounded mean plus drag below). Neither adverse result justifies changing sides on the same sample. The volume correction had a positive fitted weight in training, so the reversal was not a forecast made by the earlier data. No reverse rule was scored.

The minimum for further work on a surviving rule was incremental information, positive net, t ≥ 2 on at least 50 independent later bets, and a mechanism. Only five screens had even 50 later entries. Across both rounds there have been 20 looks, including shared series, dates and earlier project research. There is no positive result to adjust for selection, size or submit for a forward test. No deciding data were pulled.

### Information beyond the price

All values come from the matching R2 `.json` file's `info` fields or the offline check below. A positive gain favors adding the signal. The fit column counts earlier priced observations. An unchanged Brier score with a fitted weight of zero means the proposed addition was rejected in training. There is no estimate when even the fit sample is empty.

|ID|Signal|Fit n|Weight|Later quotes|Mid Brier|Adjusted|Gain|Paired SE|
|---|---|---:|---:|---:|---:|---:|---:|---:|
|E010|VIX term spread and prior S&P close|34|.3372|66|.109115|.111799|−.002684|.002221|
|E011|Treasury auction concession|0|—|0|—|—|—|—|
|E012|Speech type and word frequency|12|.8895|81|.124330|.191116|−.066786|.015755|
|E013|Weekend and prior gasoline move|49|0|91|.099441|.099441|0|0|
|E015|Hourly temperature and daily high|0|—|0|—|—|—|—|
|E023|Dry morning and dew point|0|—|12|.133627|—|—|—|
|E026|Bitcoin shock relative to ether|25|0|25|.204943|.204943|0|0|
|E027|Bitcoin round-number crossings|187|.0239|138|.207225|.207393|−.000168|.000102|
|E028|Wind from Newark toward Manhattan|19|0|24|.008794|.008794|0|0|
|E041|Neighboring Treasury strikes|49|.3082|19|.158229|.158260|−.000032|.003093|
|E042|Spot volume burst and close location|70|.2931|76|.231349|.235897|−.004548|.001597|

### Later result after costs

Mean, SE, width and drag in cents per contract. `Day t` uses R1's date-cluster calculation. Dollars assume all 100 contracts available. Rows refer to distinct events within one rule. No sum across rules. Dates are a further check on independence. Earlier means use the same cost rule and may include fitted observations.

|ID|Earlier n / mean|Later n|Dates|Mean|SE|t|Day t|Width|Drag|Net at 100|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|E010|32 / −5.86|51|51|−7.99|4.22|−1.90|−1.90|4.00|3.74|−$407.61|
|E011|0 / —|0|0|—|—|—|—|—|—|—|
|E012|12 / +4.42|72|72|−10.58|4.05|−2.61|−2.61|4.17|4.28|−$761.49|
|E013|45 / −6.29|85|85|−7.01|3.37|−2.08|−2.08|2.15|2.98|−$596.20|
|E015|0 / —|0|0|—|—|—|—|—|—|—|
|E023 fallback|0 / —|12|12|−5.14|11.05|−0.47|−0.47|7.08|5.60|−$61.73|
|E026|25 / −11.04|25|22|−10.83|9.11|−1.19|−1.17|1.24|3.09|−$270.74|
|E027|187 / −4.03|138|99|−12.15|3.81|−3.19|−3.21|0.99|3.03|−$1,677.28|
|E028|16 / −5.71|9|8|−3.81|2.61|−1.46|−1.46|1.78|2.25|−$34.25|
|E041|32 / −0.89|12|7|−6.95|12.29|−0.57|−0.45|15.67|10.28|−$83.36|
|E042|54 / −3.53|65|57|−20.47|5.63|−3.64|−3.65|1.00|3.04|−$1,330.28|

### How to read the screens

The [register](edge-register.md) records the rules, cutoffs, reasons for possible mispricing, and pre-test assumptions. I wrote the rules locally before collecting each screen's history. The main agent owns formal declarations and commits. This round uses only the Kalshi event leg in each test. No orders or trading API authentication.

On each eligible two-sided quote let m denote the YES midpoint, y the exchange's binary YES result, and x the signed correction in the register. Estimate one weight from earlier quotes with outcomes known before the split, restricting Σx(y−m)/Σx² to [0,1]. Use zero for an empty fit. The later information measure is mean (y−m)² minus mean (y−clip(m+weight × x))². Positive values mean the correction improved the Brier score. Its SE comes from the paired differences. A small positive value is a reason to check execution. It does not by itself establish skill.

On |x| ≥ 2 percentage points, test the original direction even if fitting rejected it. Use the observed YES ask or 1 minus the YES bid, add 1¢, then apply the R1 rounded taker formula and time charge through exchange settlement. No scaling of quote depth. The drag includes half the observed spread, allowance, fee and cash. R2 uses the contemporary series terms as a common cost case throughout. R2 request 10 returned no event overrides. Historical terms, accessible size and the account's own tax and fee treatment are unverified.

### Source trail and notes

- **E010.** Requests 81–215. [FRED series](https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS,VXVCLS,SP500) and KXINX including older daily and weekly prefixes. The listing starts April 28, 2022. I calibrated the stress-day volatility scale on 78 earlier returns including the April 2022 warm-up in the source. Scale 0.8981. Of 119 plans, 100 had quotes. The three-calendar-day lag and using yesterday's cash close as center leave out information visible by 10 ET, a serious handicap. This does not settle whether a contemporaneous option surface helps.
- **E011.** Requests 216–234. [Fiscal Data](https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/auctions_query) auction_date October 9–December 10, [FRED](https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10,DGS2) and KX10YRRATEH. No timed plans. A 14 ET reference dated to that hour is unusable if not paid by 14:10.
- **E012.** Requests 235–358. Kalshi market title for event type and YES subtitle for normalized word, grouped by scheduled ticker date. One eligible line on 135 dates, 94 priced. Only 12 earlier observations, so the 0.890 fit placed a large weight on repetition with little evidence. Quote coverage can depend on what a speaker already said. The generalization loss is large even with these timing limitations.

- **E011 audit.** Requests 614–616. Repeating the same dated auction query returned one nominal coupon bond, October 21, and one inflation-linked note, October 22. Do not infer that other dates had no auctions. Of the 16 October 21 lines at 14 ET, the earliest settlement came 3,642.625 seconds after 14 ET, versus 600 seconds permitted. Run E011.ts with `--audit` only with a fresh network allowance. The audit checks timestamps without using payoff values.
- **E013.** Requests 359–573. 4,670 KXAAAGASD records including the old US ticker, 103 earlier changes in the fitted cells, 265 eligible dates, 140 usable quotes. The fit assigned zero weight to the change distribution. Weekday and previous sign did not earn a correction to the quote. K settlements supply the AAA prices.
- **E015.** Requests 574–613. First available target-hour listing September 10, 2026. Just 13 pairs passed the integer implication. Only three of their 26 individual legs had an eligible candle and none formed a pair. No estimate of incremental information. The smoothed 0.5 penalty in the summary comes from zero early hourly wins.
- **E026.** Requests 621–704. 34,247 KXETH15M records back to December 10, 2025. The preselected BTC shock with an ETH lag occurred on just 51 scheduled windows. Exactly timed quotes covered 50. The estimate rests on only 22 later dates. Source files for both coins are `funding-carry/{BTC-USD,ETH-USD}/YYYY-MM-DD.jsonl.gz` for September 30, 2025 through December 8, 2026. Read array element 4 at element 0 plus 60 seconds, ignoring data after each cutoff. See [Test C](funding-carry.md) and [R2 reader](../scripts/edge-search/r2-coin.ts).

- **E023.** Requests 617–620 and 754–793. [IEM regular NYC airport reports](https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?help) by calendar year, report type 3, hours ending 06–11 UTC, numeric dry precipitation only. 51,972 available hours, 869 K events. Under the explicit greater-than-zero market schema, timing and morning weather filters there were no earlier observations. The 35 later plans used 50% from empty smoothed cells. Twelve had prices. No humidity effect can be inferred. The latest settled event found was July 15, 2026.
- **E041.** Requests 822–938. Among 561 KX10YRRATEH triples, 615 individual legs had usable prices, 68 triples met all criteria and 19 were later. The fit barely changed the later Brier score. Later costs of 10.28¢ per contract included a 15.67¢ average quoted spread charged at half width. Just seven later dates contributed to the economic result. E011 and E041 share an underlying series, though E011 produced no entries.

- **E028.** Requests 939–1,035. The 2,149 KXTEMPNYCHS hour events start September 10. [IEM](https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?help) regular reports include 8,256 NYC hours and 8,245 Newark hours in 2026 through the query cutoff. A westerly wind and fresh reports yielded 170 candidate hours, 43 priced. The net result reflects nine later entries on eight dates. Report timestamps stand in for availability. This transport proxy also assumes the Manhattan station represents the contract's Synoptic reading.

- **E027.** Requests 705–753, 794–821 and 1,036–1,298, plus the same BTC spot input as E026. The 34,260 KXBTC15M records start December 10, 2025. The three separate collection windows reflect two interruptions at the disk floor. The 325 exact quotes included 187 earlier and 138 later. The fit allowed only 2.39% of the grid correction through. Repeated crossings did not help.

- **E042.** Reused the 34,260 listings from requests 705–740 before E027 cleanup. Requests 1,299–1,434 supplied quotes for all 146 plans. Source [Coinbase](https://api.coinbase.com/api/v3/brokerage/market/products/BTC-USD/candles) via the same dated BTC files. I separately checked all 146 rows from those files. For each `at`, take the 65 minute bars with starts from `at−4080` inclusive to `at−180` exclusive. In each five-row block sum field 5, zero-based. The last sum must be at least 1.25 times the sum of the sixth and seventh sorted previous totals. With H = max(field 2), L = min(field 3) and C the last field 4 over the final five, x = .16 × (C−(H+L)/2)/(H−L). This matched to within 1e−9 for every row.
- **Settlement spot checks.** Requests 1,435–1,440 re-read K markets for the first, middle (floor of n/2, zero-based) and last later entries of E027 and E042. All six sides and settlement directions matched, with quote exactly two minutes after open and the last signal input three minutes before the quote. Example KXBTC15M-26NOV300245-45, E042, opened November 30 at 07:30 UTC. A YES at 42¢ including allowance plus 1.71¢ fee and .00599¢ cash lost 43.716¢. Official 59,568.16 was below 59,818.69. See last E042.jsonl row and request 1,440.

### Reproducing round 2 offline

Use the same external `edge-search` directory as R1. R2's [collector](../scripts/edge-search/r2-public.ts) records every request in `R2-http.jsonl`, one start and one completion row per ID, with URL, UTC times, status, body hash, free bytes and staged folder bytes at start. Series metadata, fee overrides and archive cutoff were requests 8–10. Requests 11–73 cover listing depth, source checks and terms, then 74–80 sampled market schemas. The [market reader](../scripts/edge-search/r2-market.ts) filters by series, ticker date and actual open interval. Before the October 12 archive boundary the API requires individual historical candlestick reads. Live batches were filtered separately to each ticker's decision time. No book was carried forward through a missing window.

From `research/` on this PC run these without collection flags.

~~~powershell
node --import tsx scripts/edge-search/r2-check.ts
python -I -B scripts/checks/edge-search-check.py ..\..\research-ideas-data\edge-search
10,11,12,13,15,23,26,27,28,41,42 | ForEach-Object { node --import tsx ("scripts/edge-search/E{0:D3}.ts" -f $_) }
npm run typecheck
npm test
~~~

The [offline checker](../scripts/edge-search/r2-check.ts) reads `E###-signals.ndjson`, verifies entry timing and recomputes the earlier fit, paired errors and all taker bets. Each `.jsonl` bet table retains date, signal, actual YES quote, decision, side, entry, fee, cash, payment timestamp, side outcome and net. `.json` holds the split date, coverage, fit and metrics. Only those with a trade are in the bet tables. Empty tables have no mean, SE or t. The check uses project code. Independent recomputation belongs to the main agent.

For an independent check, split the signal rows by the stored `cut`. Early training for the correction also requires payment before UTC midnight at the split or the first later decision if earlier. Use the signed `x` from the signal row, unflipped YES `y`, and `m = (a+b)/2`. For economics use `x > 0` for YES and `x < 0` for NO and apply the R1 exact fee, minimum one-day carry and SE arithmetic above. Cluster by the stored UTC or event date. The calendar filters often leave far fewer independent dates than the planning budgets. Maximum cash is the peak sum of 100 times entry plus fee while open, counted until actual payment. Overlapping methods do not establish a combined portfolio.

The [passive fill checker](../scripts/edge-search/r2-rest.ts) is gated on a positive information result. Its rule requires an opposing print in the registered window. A quote is never a fill. The series considered here have zero maker fee under the recorded metadata. Queue rank and whether the extra order would have changed the later tape cannot be verified from public prints.

### Verification and remaining work

The offline check reproduced all R2 rows. I also ran the existing [separate Python arithmetic check](../scripts/checks/edge-search-check.py) without network flags. All 20 summaries matched, with zero net mismatches and clean date splits. It counts all non-survivors as dead in its console output. The register's coverage distinctions control. This is my use of the existing checker, pending the main agent's own review. The R2 tables hold 872 entries, 469 later (column sums above). Maximum modeled premium plus fee per rule at any instant was $156.09 in E041 across the full sample. The oldest decision quote was eight minutes in E010. Other maxima were two minutes for E041, one for E028, zero for the remaining priced screens. See `peak` and `maxAge` in the summaries. Real 100-lot capacity is unknown.

The TypeScript project check, the extra strict check of the scripts and all 322 tests passed. Progress log at `.holding/codex-edge-search-progress.log` from the project root. R2's request log covers 21:22:37–22:12:10 UTC December 11, 2026. 1,440 starts, 1,437 HTTP 200, two robots 404s, one IEM 429. Slowed IEM to 16 seconds between starts. Minimum same-host gap 1.454 seconds. The disk guard held downloads initially and interrupted E027 twice. Collection resumed only above 10 GiB. Minimum free bytes at request start 11,389,177,856. Largest staged folder at request start 19,058,754 bytes. Final directory with both rounds 2,317,129 bytes, no temporary files. No database or pending forward-test reads. No Git changes to the index or branch.

Next check E018's state publication lead, E029's first-seen sponsor data and E030's concurrent hockey listings. A handful of decisions or a historical chart without original timestamps cannot resolve those questions.

## Round 3 · December 11, 2026

**Zero survivors in eleven additional screens.** Ten had later entries. Texas load stopped at a singular fit. Count E043 once in the register, with two separate decisions. Across 31 screens, two crypto assets and shared days there is ample room for chance outcomes. Neither small Brier improvement warrants inference, even before adjustment for multiple looks. No forward sizing or drawdown claim follows. The next research priority is E052 if a dated exhibit and call archive is available.

### E043 · The declared reversal did not replicate

Both tests closed as chance. The [main agent's declaration](TEST-LEDGER.md#not-yet-tested) required a positive net mean on **both** sides of July 1, 2026 and t ≥2 for sums over ≥50 active UTC dates across the entire span, separately for each coin. Both earlier means were negative. Neither pooled daily t was positive.

Before costs, the later YES residual regression on the **negated** burst signal gave slopes +.579 BTC (305 exact quotes) and +.897 ETH (370). This descriptive regression includes an intercept and quoted bursts below the trading threshold. Nothing was fitted for trading. The declared later entries cleared the midpoint by 1.874¢ and 4.114¢ respectively, from net plus drag of 3.038¢ and 3.154¢. The apparent ETH remainder was only 0.36 ordinary standard errors.

|Asset and period|Bets|Mean ¢|SE ¢|t per bet|Active days|Daily sum mean ¢|Daily SE ¢|Daily t|Dollars at 100|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|BTC before|233|−2.076|3.001|−.69|135|−3.583|4.579|−.78|−483.76|
|BTC from|247|−1.164|2.838|−.41|124|−2.318|5.712|−.41|−287.49|
|BTC all|480|−1.607|2.061|−.78|259|−2.978|3.623|−.82|−771.25|
|ETH before|313|−1.691|2.535|−.67|155|−3.414|4.705|−.73|−529.14|
|ETH from|276|+.960|2.658|+.36|138|+1.919|5.734|+.33|+264.86|
|ETH all|589|−.449|1.834|−.24|293|−.902|3.670|−.25|−264.28|

Source is `E043.json`, asset objects, with [code](../scripts/edge-search/E043.ts), [signal](../src/edgesearch/volume.ts) and [calendar and scoring](../src/edgesearch/confirmation.ts). R3 HTTP 1–4 for source access and fee metadata, 5–40 and 41–76 for listings, 77–606 and 607–1,302 for quotes. Both series first closed December 10, 2025. All openings through December 8, 2026 subject to the declaration. BTC had 602 bursts in 7,103 eligible windows, 598 priced. ETH had 798 in 8,495, 758 priced. The 40 missing ETH quotes were among the first 150 candidates. They carry no imputed value.

For offline verification split `E043-quotes.ndjson` and `E043-bets.ndjson` by ticker prefix. These names keep the two populations out of the older single-population checks. On Test C's [Coinbase](funding-carry.md) date files concatenate the prior UTC day at midnight crossings, use the E042 arithmetic above and take the opposite sign of `signal.burstX`, stored in `signal.x`. Apply the R1 costs above. Group net cents by date and take ordinary mean over its sample SE on daily sums. The one run is complete. The script prints the saved summary by default. No variant or new sample was run.

### Exploratory information and economics

The registration is in the [R3 register](edge-register.md#round-3--11-december-2026). K means the Kalshi series data, with request numbers indexing `R3-http.jsonl`. All dates below are in 2026 unless otherwise specified. R3 request 4 supplied `R3-metadata.json`. All binary order series used quadratic multiplier 1, no event overrides (request 3). Use the same fee, extra cent, no interest credit, one-day minimum 5% ACT/365 cash charge, decision clock and signed correction as R2. Quotes establish neither size nor a fill. The Brier test uses all eligible quotes, including small signals. Economics uses only |x| ≥ .02, on the hypothesized side even when the correction got no training weight. Means and standard errors are in cents per $1 contract. Repeated dates are dependence warnings.

#### E044 · Gold perpetual against an event fixing

The first linear instrument in this search showed **the opposite of the proposed mean reversion**. On 598 later hourly decisions over 27 dates, a 1 bp larger fixing discrepancy in the direction of expected correction predicted −1.687 bp of subsequent midpoint change (date-clustered slope SE .789). This is a least-squares slope with intercept. Only four signals met the 5 bp threshold on those later dates, far short of the required 50. The earlier 13 entries averaged −$0.239. The four later positions averaged −$4.668 per 500 contracts (SE $1.746, t −2.67), including −$3.769 from midpoint movement and $0.899 modeled costs. **The adverse move before costs was more than four times the drag.** The total later loss was $18.67. The spread at entry averaged 1.330 bp.

Requests 1,377–86 for KXGOLD15M, 1,387 rejected a five-day query, 1,581–1,711 for daily chunks of [gold perpetual candles](https://external-api.kalshi.com/trade-api/v2/margin/markets/KXGOLDPERP/candlesticks). The earlier inspection of two December 9 hourly candles (1,376) is outside the December 8 cutoff. First complete joined observation September 10, split November 1. Of 2,202 fixing pairs, 2,137 paid in time, 1,441 had eligible books and two lacked exits. Only 1,439 complete windows are scored. The missing exit exposure is unresolved. [K market metadata](kalshi-perps-carry.md) in `kalshi-perps/markets.json` gives 0.001 oz per contract, $0.0001 tick, and a different index from the event's Pyth source. This basis need not close. The 91 gold funding timestamps in `kalshi-perps/kalshi-funding.json` fall at 14 or 15 UTC on the hour. The positions begin at minute five and finish at minute twenty. Use [metals tier 0](kalshi-perps-execution-gemini.md) at .72 bp per side and another 1 bp for slippage on top of bid/ask. Extra exchange charges and realized liquidity are unknown.

For replication use `E044-perp.ndjson`, `E044-bets.ndjson` and `E044.json`. The quote fields a0, a1 are half-hour lag and current snapshots, f0 and f1 the corresponding fixings. With m the quote midpoint, x = 10⁷ × (m(a0)/f0 − m(a1)/f1). Regress 10⁴ × (m(exit)/m(q) − 1) on x with intercept. Sum centered x times regression residual by date, square and sum the date totals, multiply by D/(D−1) for D dates, take the square root and divide by sum of squared centered x for slope SE. For entries long when x ≥5 pay the ask × 1.0001 rounded up to tick and receive exit bid × .9999 rounded down. Short when x ≤−5 with proceeds and payment reversed. Multiply difference by 500, subtract both commissions rounded up separately to cents and entry notional × .05/(365 × 96). [Implementation](../src/edgesearch/gold.ts).

#### Event-contract forecasts before costs

All inputs come from the compact E-number files under `edge-search`. Extract `info.fit`, `weight`, `gain.n`, `raw`, `adjusted`, `gain.mean`, `gain.se` from each JSON summary. Positive difference favors the signal. An em dash means undefined. Paired SE treats events separately and can understate common-date uncertainty. E043 has a separate declaration above.

|ID|Fit n|Weight|Later quotes|Mid Brier|Adjusted|Difference|Paired SE|
|---|---:|---:|---:|---:|---:|---:|---:|
|E014 mortgage|13|.70752|32|.142344|.205141|−.062798|.030623|
|E030 hockey|190|.23854|241|.149576|.150097|−.000521|.000249|
|E045 gasoline|9|0|47|.107644|.107644|0|0|
|E046 Treasury|576|1|1,091|.208163|.207664|+.000498|.000565|
|E047 silver|1,336|.86374|459|.184761|.184739|+.000022|.000182|
|E048 repo|5|.48761|23|.007435|.023124|−.015689|.007079|
|E049 airport traffic|39|.21311|21|.104762|.122042|−.017280|.007130|
|E050 approval|23|0|51|.107398|.107398|0|0|
|E051 Texas load|0|—|0|—|—|—|—|

**E046 was informative in the table but not payable as a taker.** The part attributed to a quiet curve did worse than midpoint. In the 89 quoted cases with the 6-point correction the YES outcome beat mid by 2.522¢, giving a Brier change of −.000573. The 1,002 other observations received a 1-point correction and their YES residual averaged 3.466¢, giving +.000593. For each group use 2x times mean residual minus x² (the correction never hits the upper bound here, subject to rounding and clipping). The all-quote improvement came from this baseline. This is weak evidence even for the baseline and no evidence of neglected quietness.

#### Event-contract economics

Each rule has one choice per event. The date t is the R2 date-clustered sensitivity. The E043 daily-sum test above has a different denominator. Drag includes half the observed spread, one cent, fee and cash. Dollar totals are spreadsheet arithmetic for one 100-lot per occasion. Do not pool the rules.

|ID|Earlier n / mean ¢|Later n / dates|Mean ¢|SE ¢|t|Date t|Width ¢|Drag ¢|Net $|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|E014|12 / +20.577|31 / 31|−6.828|6.981|−.98|−.98|5.290|4.732|−211.68|
|E030|74 / −7.763|91 / 34|−11.644|3.445|−3.38|−3.68|1.802|3.127|−1,059.60|
|E045|7 / −15.716|44 / 44|−.737|4.953|−.15|−.15|4.545|4.214|−32.42|
|E046|47 / −3.189|89 / 19|−2.638|5.160|−.51|−.49|5.225|5.160|−234.76|
|E047|77 / −8.779|12 / 10|−4.553|15.009|−.30|−.27|7.833|6.220|−54.64|
|E048|5 / +3.929|20 / 20|−11.023|1.849|−5.96|−5.96|8.450|5.948|−220.45|
|E049|37 / +3.279|20 / 20|−9.953|7.597|−1.31|−1.31|7.850|6.078|−199.06|
|E050|23 / −4.588|51 / 51|−8.070|4.657|−1.73|−1.73|4.196|3.953|−411.58|
|E051|0 / —|0 / 0|—|—|—|—|—|—|0|

**Resting bids on E046.** Although only 12 minutes remained, I applied the existing R2 proxy as an additional execution check. Requests 2,471–2,560 for [Kalshi prints](https://api.elections.kalshi.com/trade-api/v2/markets/trades). The 89 later signals produced 24,037 tape rows (`sum(prints)` in `E046-maker.ndjson`). Require the first opposing taker after five seconds through the original bid before close, cap size at 100 and floor that print, no maker fee on this series. The proxy filled 77/89 events (86.52%), 1,516 contracts. Equal weight per filled event earned +.110¢ per unit (SE 5.692¢, t .02). Actual size weighting gives **−$76.01**, or −5.014¢ per filled unit. All signals including twelve zeros averaged −.854¢ per intended contract (SE 1.661¢, t −.51). The unfilled orders earned zero as specified. Historical queue priority and price impact remain unknown. This is execution arithmetic from `E046-maker.json`, never evidence of actual fills.

**Resting bids on E047.** Requests 4,741–52, using the same limit and print rules on the hourly leg with ten minutes remaining. The 255 prints yielded 4/12 hits (33.33%), 91 total units, **−$27.52**. Filled-event mean −20.260¢ (SE 25.811¢, t −.78). All intended −2.293¢ (SE 2.260¢, t −1.01). See `E047-maker.ndjson` and `E047-maker.json`. These were the only two R3 corrections with positive Brier changes. I extended the R2 resting diagnostic to both despite short horizons. The few observed fills and missing queue information prevent any execution conclusion.

#### What was joined

- **E014.** Requests 1,388–92 and 1,712–1,801. FRM events from July 2021 to February 2024 and KX30YMORTW from August 2026. [Treasury yields](https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10) and [Freddie Mac PMMS](https://fred.stlouisfed.org/graph/fredgraph.csv?id=MORTGAGE30US) separately because the joint endpoint returned an archive. 831 lines, 95 plans, 45 quotes, 20 training errors. The old subtitle supplied the threshold on untyped contracts. Changes in survey window, holidays, spread, and later revisions to the external files can undermine this proxy. Split January 1, 2023.
- **E030.** Requests 1,346–51, 1,555–76 and 2,021–2,289. First period tie, nearest total to 5.5 and regulation draw via at least one OT period. The earlier overtime series ended before the first-period listing. Overlap began September 29. The total includes a deciding goal, the equality probability is for regulation. Earlier game data determined a 1.44336 ratio adjustment for this imperfect model. Of 499 games, 1,432 individual legs priced, 435 complete sets. Four early games were unpaid at the training cutoff of November 1. The unscaled early comparison already failed (−.006195), so this is a rejected sports signal. All 91 later entries would have taken YES and only 11 won. **It lost 8.516¢ per contract before costs**, substantially more than the 3.127¢ drag. Calendar changes, incorrect endgame assumptions and estimation noise are plausible. There is no demonstrated public sports input the price ignores.
- **E045.** Requests 1,577–80 and 2,290–2,417. 1,227 lines for Monday AAA against [EIA weekly retail](https://fred.stlouisfed.org/graph/fredgraph.csv?id=GASREGW), 135 projections, 56 quoted. Split January 1, 2025. Early sample especially small. The two surveys may track different customers. The last usable quote was for October 26, 2026.
- **E046.** Requests 1,393–1,400 and 1,802–1,893. Each tenor has 2,031 windows from October 19. Paired paid fixings gave 1,893 plans, 1,667 quoted, split November 10. No privileged Pyth feed. Receipt of a previous fixing is proxied by payment. Different inputs can share the same curve shock.
- **E047.** K silver terms 1,364–67, listings 1,404–1,539, hourly quotes 2,561–3,723, corresponding 15-minute quotes 3,724–4,740. Among 119,816 hourly lines and 8,889 quarter-hour records, 2,031 common hours beginning July 31. Every settlement obeyed the implication. In `E047-fixings.ndjson` convert both strikes to integer mills. Where hourly s + 1 equals quarter t the outcomes must match (41 cases). For s + 1 greater than t, hourly YES implies quarter YES. Otherwise quarter YES implies hourly YES. A 15-minute target is treated as public by five minutes after opening. Its first display time is unverified. Of 1,808 valid hourly closes, 1,796 also had the other price. Midpoints violated the constraint 217 times including 45 on or after November 10. Count nonzero x above 1e−12. One earlier pair was still unpaid at the fit cutoff. Only twelve later displacements reached 2¢. A 1.667¢ midpoint gain on those signals could not cover 6.220¢ drag. The precise arithmetic link survived inspection, but the apparent advantage was far smaller than sampling error.
- **E048.** Requests 1,550–52, 1,978–79 and 2,422–70. All 565 SOFR lines from August 6, split September 15. [SOFR](https://fred.stlouisfed.org/graph/fredgraph.csv?id=SOFR) and [New York Fed BGCR](https://markets.newyorkfed.org/api/rates/secured/bgcr/search.json?startDate=2026-07-01&endDate=2026-12-10) after the FRED BGCR request returned 404. Kept the older strict and newer inclusive operators. 86 forecasts, only 28 quotes. Just **one of 20** later entries won. Even before costs they lost 5.075¢. The large negative t is particularly unreliable in that skewed sample.
- **E049.** Requests 1,540–49 and 1,897–1,977. [TSA archives](https://www.tsa.gov/travel/passenger-volumes), 2,170 dates. 140 projections, 60 priced. July–October 2021 versus October–December 2026, separated at January 1, 2025. That five-year gap, revisions and the large changes in travel patterns make transfer especially hard.
- **E050.** Requests 1,553–54 and 1,980–2,020. 909 K lines for [RCP approval](https://www.realclearpolling.com/polls/approval/donald-trump/approval-rating), 97 plans, 74 valid quotes, split October 10. Six later wins on 51, loss of 4.118¢ at the midpoint plus 3.953¢ costs. History alone does not reveal the composition of the next polling update.
- **E051.** Requests 1,401–03 and 1,894–96. [IEM airport observations](https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?help) at Dallas/Fort Worth and Houston, 8,228 and 8,246 reported hours, joined to K's first [ERCOT](https://www.ercot.com/gridinfo/load/load_hist) hourly peak for each operating day. All 36 early rows in `E051.json` → `audit.training` have `a[2] = 0`. No cold mornings below the model's threshold on the two-station average. Singular as declared. No price pull or parameter change. This is a coverage failure, excluded from claims of a measured result.

#### Proposed checks for adverse results

These are proposals for the main agent only. No retrospective reversal was scored. For E044 test **continuation** on unseen gold hours ending at **:15**, not :00, using the same two fixings 30 minutes apart and same clocks relative to the second fixing, costs and 500-unit size. Use only dates after a separate declaration so that neither input nor return windows overlap this screen. Require a full year, at least 50 active days, no missing exits on triggered trades, positive halves and daily sum t ≥2 before any further work. For E050's adverse result test a reversal of the frozen retention estimate on new dates only, starting after a declaration with 180 calendar days, using the same cells, training estimates, clocks, fees and threshold. Require ≥50 active dates, positive net in each half and daily t ≥2. These weak leads rank below unexplored mechanisms.

The higher priority adverse result is **E030**. A possible explanation is too much probability assigned to OT by ignoring late empty-net play when scoring is lopsided. For the main agent to declare before collecting any deciding data, take the opposite side on new games only, unchanged E030 timing, eligibility and 2-point signal threshold, freeze the factor from `E030.json` and use the original costs. Use the next 120 calendar days after declaration, one per game, with synchronized public timestamps and a validated puck-drop schedule. Require ≥50 dates with entries, a positive mean on each 60-day half and t ≥2 on daily sums across all 120 days with inactive dates omitted. The same test on the old bets would be selection. No further look on those games.

For E048 the large adverse t and E049's loss beyond spread warrant caution. If pursued, declare separate reversals of the exact original model with unchanged training errors and clock on the next 180 days of each series after declaration. Require ≥50 independent days, positive halves and daily t ≥2. Require release-time vintages. The original samples had only 20 entries each. Neither has priority over E030.

### Reproducing and checking round 3

Use the external `C:\Users\Ryanp\Projects\research-ideas-data\edge-search\` directory from the first two rounds. The [inventory](../scripts/edge-search/r3-inventory.ts), [input join](../scripts/edge-search/r3-data.ts), [HTTP client](../scripts/edge-search/r2-public.ts) and [market reader](../scripts/edge-search/r2-market.ts) log or reference the actual URLs and timestamps. The `R3-http.jsonl` start row records URL, UTC time, free bytes and stage bytes, with a status, response length and hash of decoded response text on completion. The two nontext probes at 1,373 and 1,392 did not supply any scored data. History and current endpoints overlapped at the archive boundary. Deduplication used the ticker, with historical record taking precedence. Use `R3-metadata.json` for the fee and archive checks. R3 ran December 11 22:21:20 through December 12 00:18:01 UTC, December 11 local. 4,752 requests, 4,746 HTTP 200, one 400 and five 404. Shortest same-host start gap 1.363 seconds. Minimum free before a request 11,296,321,536 bytes. Peak folder size observed at a request start 54,843,177 bytes. Final folder 11,258,441 bytes, no temporary files. No collector database access or reads of pending forward tests.

From `research/` use these offline checks. No collection flags. E043 prints its saved result only. The other scripts with complete tables replay their arithmetic.

~~~powershell
node --import tsx scripts/edge-search/r3-check.ts
node --import tsx scripts/edge-search/r2-check.ts
node --import tsx scripts/edge-search/E044.ts
python -I -B scripts/checks/edge-search-check.py ..\..\research-ideas-data\edge-search
python -I -B scripts/checks/edge-search-info-check.py ..\..\research-ideas-data\edge-search
npm run typecheck
npm test
~~~

For the nine ordinary binary tables use the R2 reconstruction instructions above. Each JSON summary has `early`, `late`, `peak`, `drag`, `audit` and the quote-level `info`. Maximum simultaneous modeled premium plus fee across individual R3 binary rules was $232.04 in E030. Per-date sums gave t −3.43 E030, −.50 E046, −.28 E047, from `r3-check.ts`. The ordinary independent Python checker matched all 29 binary tables from all rounds that use its format, with no net mismatches. Its companion matched the information summaries with no late labels in the fit. The scripts label all non-survivors dead, including insufficient coverage. E043 and E044 use the distinct tables described above to avoid combining assets or treating linear prices as probabilities. [R3 checks](../scripts/edge-search/r3-check.ts) verified E043 timing, side, fee and net for 1,069 bets and the silver constraints. E044 replay matched its bet file. I ran the existing checkers. The main agent's own review remains separate.

The repository typecheck, strict script check (`node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --strict --target ES2023 --module nodenext --types node --skipLibCheck (Get-ChildItem scripts/edge-search/*.ts).FullName`) and all 337 tests passed. The resting check initially exposed JavaScript negative zero on a zero-fee fill. The fee function now returns exact zero with a JSON round-trip test. No saved net value changed.

## What would let me test more

### Round 3 requests

The first two requests could put the financial connector to work. Prices of the connector, licensed feeds and third-party archives are **not established**. Leave holes rather than inferring publication from a later version. The proposed recorders are designs only. Estimates are uncompressed bytes for the selected fields, before index overhead and venue snapshots. No new recorder or credential is required by the completed screens.

- **E052, highest new priority.** For the issuers mapped to the 216 `KXEARNINGSMENTION*` series in `R3-metadata.json`, request CIK, symbol, accession, SEC acceptance time in UTC, filing type, exhibit 99 release text, date/time first publicly seen, scheduled and actual call times, slides with timestamps if available, January 1, 2024–December 10, 2026. Start with CVNA, NIO, ROKU, INTU and TJX as a feasibility check. The direct SEC route is subject to the [earlier access findings](first-principles-codex.md). A feed without exhibit text or release times is insufficient. A permitted monitor could check every 15 minutes on release days, retaining changes plus Kalshi bid, ask and depth by named line. At four calls per day, two changes of 25 KB and 20 snapshots of ten lines at 250 bytes per call, about 400,000 bytes/day. At 180 independent opportunities per year budget about 29 weeks for 100.
- **E055.** US exchange-listed S&P 500 membership as of each quarter including exits, SEC 10-Q / 10-K accession and acceptance time, monthly issuer purchase shares and dollars, remaining authorization and prior float, announcement time and earnings date, raw open, high, low, close and volume, opening quote and closing quote if available, ex-dividend dates and splits. Include SPY and sector ETF returns, January 1, 2021–December 10, 2026. Use of today's constituents alone would bias the sample. If the connector cannot supply the tables, preserve time-stamped new filings and two quotes per name on event days. Ten reports × 2 KB plus 500 symbols × two 120-byte quotes ≈140,000 bytes/session, about 29 weeks at the register rate.
- **E053–054.** First editions and corrections of monthly rain and daily rainfall totals, station, issue and receipt times for K's listed stations from January 2021. If needed, check 30 stations four times daily at 200 bytes each, around 24,000 bytes/day. Allow 62 weeks for 100 independent station-months at the register rate. For baseball request starting lineup publication and subsequent changes, pitcher ids and individual batter splits through the prior game, March 2025–October 2026. In season poll every 15 minutes for three hours before scheduled start, 15 games × 12 × 600 bytes ≈108,000 bytes/day. About 7 active weeks at 15 qualifying games/week. Add synchronized book samples. No reliance on terminal lineups.
- **E014, E045, E048–051.** Unrevised PMMS survey inputs, dated EIA retail and AAA originals, daily repo vintages, TSA releases and poll constituent updates with receipt times. Latest revised historical downloads are only proxies. For six sources every six hours at 500 bytes per change, budget 12,000 bytes/day plus books. Allow 100 weeks for 100 weekly releases or about 20 weeks for business days before missing quotes. For Texas, reserve at least a full heating and cooling year, two stations × 24 × 150 bytes and one 1 KB load summary, about 8,200 bytes/day. E035 separately needs outage and curtailment publication times matched by plant to ERCOT and same-day demand vintages. Two hourly updates per tracked zone at 250 bytes for eight zones would be 96,000 bytes/day. The E051 rejection stands.
- **E018, E020, E029, E031–32, E034–36, E039.** The [DOL form](https://oui.doleta.gov/unemploy/claims.asp) in request 2,419 does not date early state publications, and [IBIT](https://www.ishares.com/us/products/333011/ishares-bitcoin-trust-etf) in 2,420 gives an as-of day for shares and basket amount, without when a historical reader first saw them. R2's proposed recorders remain useful. There was no connector inputs folder for E031. Airport series ended in November 2025 (1,319–22). R3 catalog query `/gas in storage|gas inventor|^KX.*STORAGE/i` on ticker plus title found no natural gas inventory series. Natural gas price contracts are different. The explicit House and OIRA event searches (1,313–14 and 2,421) yielded zero individual House bill events, one aggregate month and no resolved KXOPTFEEOIRA events. EIA and Congress access does not restore listing depth, prove a state publication lead, reconstruct intraday outage vintages or provide historical crude cargoes. I used the public EIA series through FRED and no keys. No additional key request. E039 could be revisited if other named rules have enough identifiable regulatory stages.
- **E030, E043–044, E046–047.** Timestamped depth, cancellation latency and queue order to distinguish executable size from a close. For silver, retain the 15-minute target as first displayed, timestamp, actual reference feed identifier, and both simultaneous quotes and depths at :50, including later corrections. At 24 comparisons × 2 lines × 300 bytes, 14,400 bytes/day. At 15 eligible comparisons per weekday, at least ten weeks for 50 active days. E044 needs a verified all-in account schedule and time-aligned gold index records. No access request can reopen E043 on the same dates.

### Round 2 requests

The following sizes and delays are planning arithmetic, exclusive of indexes, metadata, publication gaps and failures. Time estimates budget about 50 earlier and 50 later observations at the stated assumed rates. Quotes must be recorded at the same times with both sides and available size, plus venue and receipt timestamps. Add about 250 bytes per contract snapshot. No recorder started. Confirm permission first for each source. Incremental costs for the histories and connectors below are **not established**.

- **E010, E031.** From the main agent's financial connector, if available with research rights, supply SPX, VIX1D, VIX9D and VIX with 09:45 ET as-of value, input timestamp, release latency and prior close on every session April 28, 2022–December 10, 2026, leaving holes before launch. Also dated SPX ex-dividend points and nearest unadjusted ES contract at 09:45 ET for E031. This would enable a separately declared contemporaneous test. R2 request 2 returned a blanket robots exclusion on query1.finance.yahoo.com. Request 4 did likewise for www.treasurydirect.gov. No data requests to either host.
- **E011.** Treasury nominal coupon announcement snapshots with CUSIP, original tenor, amount, revision time and auction timestamp, plus timestamped 10Y Pyth or ZN one-minute bars October 9–December 10, 2026 from 12:45 to 15:00 ET. For prospective collection capture the auction calendar daily and those fields on auction days, roughly 2,000 bytes/day plus 136 × 100 bytes per auction session. At two auctions/week, 50 weeks. Replacing the missing prior settlement with a futures price needs a new rule and basis check.
- **E012, E017.** Speech schedules and titles, location, published/canceled time and transcript start every 15 minutes for live events, deduplicated changes. For films capture release and embargo times, positive and total reviews, source and receipt time every six hours from embargo to settlement. Assuming five active events and 20 films, budget 5 × 96 × 180 = 86,400 and 20 × 4 × 180 = 14,400 bytes/day before deduplication. At three independent speeches or two film openings per week, about 34 or 50 weeks. E012's historical word-frequency rule is finished.
- **E018, E020–021.** State-level first-released unemployment claims, publication time and each revision, daily by state. Check for an actual pre-release subset first. For shipping, archive each public port's last 14 daily counts and corrections with release time, vessel type and cargo proxy every six hours. At 52 jurisdictions × 160 bytes and 20 ports × 14 × 4 × 180 bytes, about 8,320 and 201,600 bytes/day respectively. One independent week at a time requires about 100 weeks. Crude inventory has only 15 settled events in request 20. No registration or credentials needed for this round's inputs.
- **E019, E024, E029.** If listings resume and terms permit, collect timestamped US and global top 100 ranks, song id, stream counts and airplay releases twice per day, with weekly chart boundary flags. Two regions × three services × 100 × 2 × 120 bytes = 144,000 bytes/day. At one shock per day or week, 15 or 100 weeks. For E029 capture sponsor shares outstanding, BTC holdings and dated creation-unit changes each hour for ten funds, 10 × 24 × 160 = 38,400 bytes/day. At one NAV window per session allow 20 weeks. Actual data licenses unknown.
- **E014, E016, E022, E025.** More distinct settled listings are the first requirement. The non-nested event counts from R2 requests 16, 21, 24 and 26 were zero, zero, two and five respectively. Another feed cannot create repetitions. **E036, E039.** First-seen legislative calendar and regulatory stage changes would need one capture per working day for the named bills and RINs. Budget 100 tracked items × 300 bytes = 30,000 bytes/workday, roughly 87 and 149 weeks at the register rates. A congress.gov key could simplify matching. No key file access or credentials were used.

### Earlier access notes

- **E001, E007.** A timestamped archive of the exact Synoptic index constituents, the historical methodology versions, and IEM or NOAA receipt times would separate atmospheric forecast error from index mismatch and archive delay. No authenticated Synoptic access used. Price not established.
- **E002, E012, E017, E019, E024.** First-seen chart, review and transcript snapshots with rights to use the history. K settlements alone cannot reconstruct what an observer knew midweek. No verified price for a historical feed. Check whether the Spotify series resumes before paying for chart data.
- **E003–006, E008–009.** Historical depth and quote sequence timestamps would let a check walk 100 units after the decision. A recorder on appropriately permitted public books could collect new evidence. No new recorder started. E005–006 also need a versioned fixture schedule. E008 needs first-posted TSA snapshots including holiday slips. E009 needs continuing state-level publication with exact release times or resumed state contracts.
- **E010–011.** Permission and historical option or volatility-index timestamps are needed for E010. The Cboe CDN robots request returned HTTP 403 (request 3). No data requested there. For E011 a licensed Pyth history would allow a direct reference-price check. The [earlier feasibility work](futures-angles.md) found authorization required. A K outcome-based study remains possible.
- **E014–016, E018, E020–023, E025.** Check listing continuity and the ability to date public source vintages before collecting prices. In particular the shipping tests need as-published port counts rather than a revised series. E025 needs issuer action dates, including non-approvals. No specific required paid service or price established.
