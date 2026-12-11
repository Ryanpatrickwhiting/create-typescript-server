# Search for repeatable public information advantages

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

## What would let me test more

- **E001, E007.** A timestamped archive of the exact Synoptic index constituents, the historical methodology versions, and IEM or NOAA receipt times would separate atmospheric forecast error from index mismatch and archive delay. No authenticated Synoptic access used. Price not established.
- **E002, E012, E017, E019, E024.** First-seen chart, review and transcript snapshots with rights to use the history. K settlements alone cannot reconstruct what an observer knew midweek. No verified price for a historical feed. Check whether the Spotify series resumes before paying for chart data.
- **E003–006, E008–009.** Historical depth and quote sequence timestamps would let a check walk 100 units after the decision. A recorder on appropriately permitted public books could collect new evidence. No new recorder started. E005–006 also need a versioned fixture schedule. E008 needs first-posted TSA snapshots including holiday slips. E009 needs continuing state-level publication with exact release times or resumed state contracts.
- **E010–011.** Permission and historical option or volatility-index timestamps are needed for E010. The Cboe CDN robots request returned HTTP 403 (request 3). No data requested there. For E011 a licensed Pyth history would allow a direct reference-price check. The [earlier feasibility work](futures-angles.md) found authorization required. A K outcome-based study remains possible.
- **E014–016, E018, E020–023, E025.** Check listing continuity and the ability to date public source vintages before collecting prices. In particular the shipping tests need as-published port counts rather than a revised series. E025 needs issuer action dates, including non-approvals. No specific required paid service or price established.
