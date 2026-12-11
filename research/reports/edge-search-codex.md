# Search for repeatable public information advantages

**Through round 2, none of 20 historical screens earned a forward test.** The [register](edge-register.md) now has 42 distinct ideas. [Round 2](#round-2--december-11-2026) measured forecast information before costs. None of its eight fitted corrections improved the later midpoint forecast.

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

## What would let me test more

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
