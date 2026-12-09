# FAIL on the available tape — Test M

The primary fee run earned **$17.49 on 3,104.73 contracts**, or **0.563¢ per contract**. It produced 96 modeled fills on 10 pairs over 4 UTC dates, with positive net on 3 dates. It fell $2.51 short of the $20 requirement and met the other five thresholds. The secondary 70% rebate run earned $24.41 on 122 fills and met all six numerical thresholds. Polymarket US did not publish aggressor direction, and the final two hours of its tape were unavailable at scoring. The verdict applies to the fills identifiable with those inputs. [Pre-declaration, Test M](predeclared-2026-12-08-makers.md#test-m-rest-on-one-venue-hedge-on-the-other-kalshi-and-polymarket-us)

| Primary criterion | Required | Observed | Met |
|---|---:|---:|:---:|
| Fills | 30 | 96 | yes |
| Pairs with fills | 5 | 10 | yes |
| UTC dates with fills | 3 | 4 | yes |
| Total net | $20 | $17.49 | no |
| Contract-weighted mean | 0.300¢ | 0.563¢ | yes |
| Positive dates among dates with fills | 2/3 | 3/4 | yes |

## Orders, fills and hedges

The per-strategy and per-pair breakdowns, episode lengths and fill distributions are **post hoc** descriptions. A joined Kalshi and sold on Polymarket US. B joined Polymarket US and sold on Kalshi. Each run applied its fee schedule at entry qualification and again at the executed hedge prices. The primary gross spread earned $25.01 and fees consumed $7.53. The rebate run earned $29.74 gross and incurred $5.34 in effective fees.

| Fee run | Strategy | Placements | Fills | Hedges | Hedges >120 s | Contracts | Net | Mean ¢/contract |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| primary | A | 564 | 84 | 84 | 0 | 2,381.36 | $12.52 | 0.526 |
| primary | B | 1,329 | 12 | 12 | 0 | 723.37 | $4.96 | 0.686 |
| rebate | A | 803 | 110 | 110 | 0 | 3,267.95 | $19.44 | 0.595 |
| rebate | B | 1,329 | 12 | 12 | 0 | 723.37 | $4.96 | 0.686 |

The primary run filled 76 distinct resting orders. There were 41 at-price fills beyond the displayed queue and 55 strict trade-throughs. Each tape print that filled any residual size counts once. 3 primary hedges used multiple price levels. The primary median fill-to-hedge delay was 15.5 s, the 90th percentile was 31.1 s and the maximum was 38.4 s. All observed fills had sufficient displayed hedge depth.

A condition episode begins when a bid price first qualifies and ends at a price change, a failed edge, a gap, or the sample boundary. A completed order can rejoin at the next qualifying snapshot, so one episode may contain several placements. Hours sum separately across pairs and sides and can overlap in clock time.

| Fee run | Strategy | Episodes | P25 s | Median s | P75 s | P90 s | Longest h | Total pair-side h |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| primary | A | 534 | 20.0 | 60.0 | 244.2 | 1,794.4 | 46.86 | 305.38 |
| primary | B | 1,320 | 40.0 | 160.0 | 720.4 | 2,802.2 | 46.85 | 629.50 |
| rebate | A | 761 | 20.0 | 60.0 | 220.0 | 1,239.8 | 46.86 | 379.07 |
| rebate | B | 1,320 | 40.0 | 160.0 | 720.4 | 2,802.2 | 46.85 | 629.50 |

## Pair coverage and results

The sample runs from 2026-12-03 18:51:53 to 2026-12-08 23:59:59 UTC, inclusive. All 27 eligible catalog pairs had both books. There were 304,209 Kalshi and 193,533 Polymarket US market snapshots and 31,033 and 3,061 in-sample public prints respectively on the cached tapes. Snapshot counts include empty ladders, which cannot support a placement on that side. Each result cell gives **placements / fills / net dollars**. Every fill in the table was fully hedged. The rebate applies to US takers, so both runs have the same B results. [Pair catalog](../src/pairs/all.ts) · [Snapshot schema](../src/lib/db.ts)

| Pair | Kalshi rows | US rows | A primary | A rebate | B both fees |
|---|---:|---:|---:|---:|---:|
| `us-fomc-2026-12-cut50` | 11,267 | 7,416 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 |
| `us-fomc-2026-12-cut25` | 11,267 | 7,518 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 |
| `us-fomc-2026-12-nochng` | 11,267 | 7,516 | 17 / 0 / 0.0000 | 17 / 0 / 0.0000 | 24 / 1 / 0.8600 |
| `us-fomc-2026-12-hike25` | 11,267 | 7,522 | 21 / 0 / 0.0000 | 23 / 0 / 0.0000 | 19 / 0 / 0.0000 |
| `us-fomc-2026-12-hike50` | 11,267 | 7,414 | 13 / 2 / -0.5991 | 13 / 2 / -0.2707 | 11 / 0 / 0.0000 |
| `us-cpi-2026-11-mom-gt0pt5` | 11,267 | 6,973 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 |
| `us-cpi-2026-11-yoy-gt4pt3` | 11,267 | 7,493 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 1 / 0 / 0.0000 |
| `us-cpi-2026-11-core-mom-gt0pt6` | 11,267 | 6,735 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 32 / 0 / 0.0000 |
| `us-cpi-2026-11-core-yoy-gt3pt1` | 11,267 | 7,412 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 8 / 0 / 0.0000 |
| `us-cpi-2026-11-mom-gt0pt2` | 11,267 | 7,030 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 4 / 0 / 0.0000 |
| `us-cpi-2026-11-mom-gt0pt3` | 11,267 | 6,999 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 1 / 0 / 0.0000 |
| `us-cpi-2026-11-yoy-gt3pt8` | 11,267 | 7,457 | 20 / 0 / 0.0000 | 20 / 0 / 0.0000 | 14 / 0 / 0.0000 |
| `us-cpi-2026-11-core-yoy-gt2pt8` | 11,267 | 7,441 | 4 / 1 / 0.0006 | 10 / 1 / 0.0019 | 2 / 0 / 0.0000 |
| `us-nfp-2026-11-gt50k` | 11,267 | 6,936 | 2 / 0 / 0.0000 | 8 / 0 / 0.0000 | 39 / 1 / 0.7600 |
| `us-nfp-2026-11-gt100k` | 11,267 | 6,922 | 11 / 0 / 0.0000 | 19 / 0 / 0.0000 | 123 / 0 / 0.0000 |
| `us-nfp-2026-11-gt125k` | 11,267 | 6,882 | 24 / 3 / -0.4722 | 30 / 3 / -0.3937 | 104 / 2 / 0.3900 |
| `us-nfp-2026-11-u3-gt4pt5` | 11,267 | 6,837 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 13 / 0 / 0.0000 |
| `us-nfp-2026-11-u3-gt4pt1` | 11,267 | 7,038 | 45 / 1 / 0.0144 | 74 / 1 / 0.0253 | 77 / 0 / 0.0000 |
| `us-nfp-2026-11-u3-gt4pt2` | 11,267 | 6,996 | 13 / 0 / 0.0000 | 37 / 0 / 0.0000 | 75 / 0 / 0.0000 |
| `us-nfp-2026-11-u3-gt4pt3` | 11,267 | 6,877 | 0 / 0 / 0.0000 | 0 / 0 / 0.0000 | 10 / 0 / 0.0000 |
| `us-crypto-btc-eoy2026-60k-65k` | 11,267 | 7,334 | 60 / 5 / 0.0009 | 131 / 13 / 0.0085 | 207 / 1 / 0.0900 |
| `us-crypto-btc-eoy2026-65k-70k` | 11,267 | 7,314 | 116 / 19 / 1.8198 | 164 / 26 / 3.5947 | 381 / 3 / 1.1235 |
| `us-crypto-btc-eoy2026-70k-75k` | 11,267 | 7,336 | 162 / 51 / 11.4491 | 200 / 62 / 15.9927 | 127 / 4 / 1.7413 |
| `us-pol-cryptoleg-2026` | 11,267 | 6,972 | 2 / 0 / 0.0000 | 2 / 0 / 0.0000 | 5 / 0 / 0.0000 |
| `us-pol-rubio-out-2026` | 11,267 | 6,791 | 30 / 2 / 0.3067 | 31 / 2 / 0.4841 | 15 / 0 / 0.0000 |
| `us-pol-alito-retire-2026` | 11,267 | 7,204 | 5 / 0 / 0.0000 | 5 / 0 / 0.0000 | 6 / 0 / 0.0000 |
| `us-pol-powell-gov-out-2026` | 11,267 | 7,168 | 19 / 0 / 0.0000 | 19 / 0 / 0.0000 | 31 / 0 / 0.0000 |

## Distribution and dates

These percentiles give each fill equal weight. The verdict's mean weights each contract equally. The primary run had 90 profitable, 6 losing and 0 break-even fills. The rebate run had 115, 7 and 0 respectively.

| Fee run | Unit | Minimum | P25 | Median | P75 | Maximum |
|---|---|---:|---:|---:|---:|---:|
| primary | Dollars per fill | -0.3369 | 0.0032 | 0.0277 | 0.3983 | 0.8600 |
| primary | Cents per contract within a fill | -9.2478 | 0.5638 | 0.6638 | 0.7638 | 8.2688 |
| rebate | Dollars per fill | -0.3042 | 0.0019 | 0.0289 | 0.4542 | 0.8600 |
| rebate | Cents per contract within a fill | -8.1410 | 0.6393 | 0.7591 | 0.8519 | 9.4806 |

| UTC date of fill | Primary net $ | Rebate net $ |
|---|---:|---:|
| 2026-12-03 | -0.097361 | 0.062209 |
| 2026-12-04 | 13.067691 | 18.441826 |
| 2026-12-05 | 4.514157 | 5.901636 |
| 2026-12-07 | 0.000649 | 0.001875 |

## Hand-checks against tape and stored books

All times below are UTC. The inspection command independently reads the cached exchange record, the two books at joining and the adjacent hedge snapshots. For every fill in both runs, independent indexed queries also confirmed continuous snapshot coverage from join to fill and the first eligible hedge. The level sizes and cash-flow arithmetic matched the ledger. Kalshi pages were deduplicated by trade ID. The exchange CSV retains each printed row, including distinct executions at the same timestamp. [Kalshi tape for check 1](https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=KXBTCY-27JAN0100-B72500&min_ts=1796408432&max_ts=1796408435&limit=1000) · [QCX trade-date CSV for check 2](https://www.polymarketexchange.com/files/time-and-sales/20261203-time-and-sales.csv)

1. **At-price partial fill on Kalshi.** For the $70k–75k BTC pair on Dec 4, the 18:20:23.255 Kalshi YES bid showed 0.18 at $0.012. The latest US bid showed 420.27 at $0.02. The order joined for 100. A NO taker print of 0.18 at 18:20:33.625319 cleared exactly the queue. Trade `072b4b6c-3cc9-bbaa-32b8-b8babee1fa2e` at 18:20:33.894083 then filled 1.00 at $0.012. The adjacent US snapshots were 18:20:05 and 18:20:45. The latter showed 420.27 at $0.02. With zero maker fee, $0.02 − $0.012 − 0.0695 × 0.02 × 0.98 = **+$0.0066378**.
2. **Polymarket US trade-through on the NO side.** On Dec 3 at 19:05:08, the same BTC pair showed 1,973.02 at the US YES ask of $0.03, a NO bid of $0.97. The Kalshi YES ask was $0.023 for 20.52, sizing the order at 20.52. Its entry edge was 0.5051¢. Across 60 snapshot decisions from the join through the fill, the lowest edge was 0.5051¢ and the longest gap on either book was 45 s. The US CSV at 19:17:11.108289705 printed 177.27 at YES $0.04, or NO $0.96, below the resting NO bid. Two same-time at-price prints totaled only 51.64 against 1,973.02 ahead. Filtered tape row `20261203#1408` therefore filled the remaining 20.52 at $0.97. The Kalshi book at 19:16:53.653 was too early. At 19:17:13.642 it showed 754 at YES ask $0.02, a NO bid of $0.98. The $0.02815344 raw taker fee rounded to $0.03 per order. Net was 20.52 × ($0.98 − $0.97) − $0.03 = **+$0.1752**.
3. **A losing hedge.** On Dec 3 at 23:11:45 the November payrolls >125k pair showed a Kalshi YES bid of $0.42 for 5 and a US bid of $0.45 for 3. The order joined for 3 behind 5. Kalshi trade `072ac69b-e7b1-b985-967c-982237e2f06e` at 23:11:47.481808 printed 0.63 at YES $0.37 with a NO taker. The strict trade-through filled all 3 at $0.42. The next eligible US snapshot, 23:12:15, showed 23 at $0.35. Net was 3 × ($0.35 − $0.42) − $0.02 maker fee − $0.04743375 taker fee = **−$0.27743375**.

## Sensitivity and limitations

- **Fee sensitivity, pre-declared.** The rebate changed total net by $6.92 and the number of fills by 26. It changes which quotes qualify as well as what A pays for an observed hedge. Its scheduled end was Dec 31, 2026. [Venue fee models](../src/venues/fees.ts)
- **Concentration, post hoc.** The largest contributing pair, `us-crypto-btc-eoy2026-70k-75k`, accounted for $13.19 of primary net. Excluding this one pair leaves $4.29. Daily results above preserve small positive amounts that round to zero cents.
- **Polymarket US tape coverage.** The QCX CSV supplies time, symbol, price and quantity. Across live B orders, 301 at-price prints totaling 140,320.69 contracts had unknown aggressor. None advanced a verified queue. Earlier unidentified fills could change entry sizes, re-entry times and subsequent hedges. Their net effect can have either sign. A strict trade-through is sufficient under Test M. The Dec 8 file initially returned HTTP 404 and was retrieved at 23:35 UTC after publication. The Dec 9 trade-date CSV still returned HTTP 404. It covers Dec 8 from 22:00 UTC onward. This left 11.53 aggregate B pair-side hours of qualifying conditions without a tape in the sample. The Dec 6 trade-date file fell entirely inside the long collector gap and was unnecessary. [Exchange time-and-sales manifest](https://www.polymarketexchange.com/files/time-and-sales/manifest.json) · [Exchange tape field definitions](https://docs.polymarket.us/faqs/execution-tape.md)
- **Timing and cancellations.** The replay reevaluates on a timestamp from either venue, using the latest available quote timestamp from each and processing simultaneous snapshots together. Kalshi stores receive times. US snapshots use the CDN cache timestamp, with age or receive-time fallback. The database omits receipt time for a cached US quote, so real-time availability at the inferred join instant is uncertain. Prints tied exactly to a new join receive no credit. Each venue must bracket the time between snapshots by at most 60 s. A longer gap cancels at the preceding observation and excludes its whole interior. The observed outages include approximately Dec 5 17:43–Dec 7 19:27, Dec 8 03:23–15:52, and Dec 8 16:24–16:37 UTC. The hedge still takes the first stored quote at least two seconds after a verified fill, across a gap if necessary. [Collector](../src/collector.ts) · [US timestamp implementation](../src/venues/polymarketUs.ts)
- **Queue and depth.** Orders retain their original size and queue while their resting price remains eligible. At each update the entry test uses the current displayed hedge quantity capped at 100, including fractional contracts. Size reductions from other traders' cancellations do not advance our queue. Hidden orders, non-atomic routing and price changes between observations cannot be recovered. Kalshi off-book block records were excluded (0 encountered). Each hedge walks its own stored snapshot. In a **post hoc depth check**, summed use of the same displayed level exceeded its size in 0 primary groups and 1 rebate groups, by 5.11 contracts in the rebate run. Actual executable liquidity could differ.
- **Contract and fee assumptions.** All covered pairs are cataloged as `equivalent_with_caveats`, with aligned native YES outcomes and no listed unsafe direction. The result assumes both legs settle consistently. Settlement differences, capital costs and actual order acceptance were unmeasured. Kalshi charged maker fees on five series (KXFEDDECISION, KXPAYROLLS, KXU3, KXCPI and KXCPIYOY). Maker fees accumulate across partial fills of one resting order. B uses the stipulated 0.07 taker coefficient rounded up once across walked levels, including KXBTCY, whose public series metadata actually lists a zero multiplier. Stored Kalshi quotes and prints included sub-cent prices, as hand-check 1 shows. The replay preserved the displayed prices. [Kalshi series metadata example](https://api.elections.kalshi.com/trade-api/v2/series/KXBTCY) · [Fee implementation](../src/venues/fees.ts)
- **Unfinished coverage.** The Dec 9–10 holdout is a later sample. No out-of-sample verdict is available. A later fetch can complete the missing Dec 9 US trade-date file and change the in-sample result.

## Reproduction

Run from `C:\Users\Ryanp\Projects\create-typescript-server\research` in PowerShell. With the captured inputs, `score.ts` is offline. `score.json` keeps both fee runs, exact tape timestamps, original and remaining queue, per-level hedge fills, fees and net dollars. A QCX ID after the hash is the one-based row in the filtered daily cache. Filter by `scenario` before summing. Acquisition and the documented source checks used 203 public HTTP requests with a minimum logged start separation of 1,010 ms and 10.10 MB of local data. The scorer opens the live database read-only and uses the composite venue, market and time index. The final score was read as of 2026-12-09T00:00:50.815Z.

```powershell
$d = 'C:\Users\Ryanp\Projects\research-ideas-data\maker-taker'
node --import tsx scripts/maker-taker/score.ts $d
node --import tsx scripts/maker-taker/inspect.ts $d '072b4b6c-3cc9-bbaa-32b8-b8babee1fa2e'
node --import tsx scripts/maker-taker/inspect.ts $d '20261203#1408'
node --import tsx scripts/maker-taker/inspect.ts $d '072ac69b-e7b1-b985-967c-982237e2f06e'
npm run typecheck
node --import tsx --test src/makertaker/*.test.ts
```

To acquire missing public inputs, run the fetch command before scoring. Successful caches are reused. Rerunning it after QCX publishes a missing file adds coverage. Use a separate output directory for the holdout after its data are available.

```powershell
node --import tsx scripts/maker-taker/fetch.ts $d
node --import tsx scripts/maker-taker/score.ts $d
$holdout = Join-Path $d 'dec09-10'
node --import tsx scripts/maker-taker/fetch.ts $holdout --first 2026-12-09T00:00:00Z --last 2026-12-10T23:59:59Z
node --import tsx scripts/maker-taker/score.ts $holdout --first 2026-12-09T00:00:00Z --last 2026-12-10T23:59:59Z
```

The final project typecheck passed. An earlier run found TS5097 in the separate `src/lip/rules.test.ts` file. That error had cleared by the final check. All Test M rules and runner files also passed a strict, file-scoped TypeScript check. The ten Test M tests passed.

## Check by the main agent (2026-12-09)

Written by Codex; checked before merging. The rules in `src/makertaker/rules.ts` match the pre-declaration, the
ledger reproduces from the cached inputs ($17.4851 on 3,104.73 contracts, 96 fills, 10 pairs), every fill's net
equals its hedge proceeds less entry cost and fees, and typecheck and the 10 tests pass.

One weakness is in the pre-declared rule itself, not in the implementation. "A trade through the price fills the
order completely" lets a small print fill a large order: the largest fill in the ledger is a 100-contract order at
1.1 cents filled by a 4-contract print at 1.0 cent. A seller of 4 contracts would have sold 4 to that order, not 100.
**Post hoc**, with each trade-through fill capped at the size of the print that triggered it, the primary run earns
$9.75 on 1,835 contracts and the rebate run $11.52 on 2,005. Both are below the $20 bar, so the verdict does not
change; the realistic figure is roughly half the reported one.

Strategy B's 12 fills (Polymarket US resting, $4.96) all rest on trade-through inference from a tape that does not
give the aggressor, and one of them prints 2 cents away from Kalshi's quote ten seconds later. Treat B as unconfirmed.

What is left is about 0.5 cents a contract on a few hundred contracts a day across 27 pairs, mostly one Bitcoin
year-end range quoted at 1 to 3 cents. It is a real but very small effect on this set of contracts.
