# Breadth Survey of Prediction-Market Inefficiencies: Kalshi and Polymarket US (2026-12-03)

Read-only research on public, unauthenticated market data. No orders were placed and no venue API was authenticated.

## Bottom Line

**No taker-side arbitrage or mispricing across the tested breadth universe passes the alert thresholds (net >= $20 per trade AND >= 15% annualized) with statistical or rule-verified confidence.**

Across seven empirical studies covering 12 recurring Kalshi series (580,508 hourly two-sided observations), 3,000 open and 2,400 settled Kalshi combination parlays, 42 live weather buckets against NWS observations, 2,045 cross-event logical implications, 355 matched 3-way soccer games (1,040 legs) against Polymarket US, 16 settled Mentions events, all 17,408 Kalshi series fee schedules, and 115,516 public trades (8.93M contracts) on zero-maker-fee series:

1. **Multi-series calibration (Seed 1):** **0 of 250** series × horizon × price-band cells passed an event-level Wilson 95% lower bound and chronological out-of-sample sign check. Favorite-longshot bias is real in the longshot tail (`0.01–0.10` wins 2.69% at a 4.6¢ ask, net −2.22¢/contract, t = −4.48), but Kalshi's `0.07·p(1−p)` taker fee erases the mirror-image favorite side (`0.95–0.99` wins 97.87% against a 97.88% break-even, net −0.01¢/contract, t = −0.03).
2. **Near-certain carry (Seed 3):** Pooled across 12 recurring series (`0.93–0.99`, 50,148 obs, 874 events), buying the favorite at the ask earned **−0.16¢/contract (−32.5% annualized)**, below T-bills. Extending weather highs back to June 2026 reversed the strongest 60-day outlier (`KXHIGHCHI`: +1.86¢ Oct–Dec vs −1.88¢ Jun–Sep). One newly launched niche warrants continued monitoring: seven alternative-data series (IMF PortWatch weekly shipping and Carbon Arc monthly indices) display 250k–365k contracts at $0.99 (30%–74% annualized if winning) and won 99.32% vs 97.72% break-even (+1.60¢, t = 5.00), but only 9 calendar weeks (shipping) and 1–2 months (Carbon Arc) exist (event Wilson 95% lower bound 90.20% < 97.72% break-even).
3. **Combination / parlay products (Seed 4):** **0 Fréchet bound violations** across 120 live Kalshi MVE combos checked against live single-leg books (0/101 upper bound, closest −6.10¢ gross; 0/20 lower bound, closest −29.90¢ gross) and **0 violations** across 762 pre-listed Super Bowl / NBA Finals exact-matchup combos. Kalshi MVE asks are marked up 1.20× over the leg-probability product while resting bids on truly independent multi-game parlays sit below fair value (0.50×–0.94×).
4. **Decided but still trading (Seed 2):** **0 executable opportunities** after checking live depth, settlement rules, and real-world facts. All 42 live Dec 3 weather buckets across 7 cities were already cleared to one-sided books (`0.99/1.00` or `0.00/0.01`, 0 contracts offered on the winning side). Historically, the 10% of weather days that kept a 0.93–0.99 ask open after 7pm EST won only 84.31% (−13.25¢ net) due to boundary/rounding risk. Apparent Polymarket US "decided" traps failed rule checks (Army–Navy on Dec 12 keeps the FBS rushing TD market live; UFC Dec 31 title contracts resolve NO on stripping/vacation, and Strickland's stalled contract dispute explains his 97.6¢ ask).
5. **Cross-event implications, 3-way soccer, Mentions, and zero-fee series:** **0 net-positive hits** across 2,045 Kalshi cross-event implications, **0 hits** across 1,040 matched 3-way full-time soccer legs against Polymarket US, **−3.00¢** buying NO on Mentions (both YES and NO takers lose ~3.0–3.6¢), and **0 basket arbs** across all 20 open zero-fee (`fee_multiplier = 0`) Kalshi events.
6. **Most promising US-accessible lead (Maker side, not taker):** On five zero-maker-fee (`quadratic`) non-crypto Kalshi series, public trade tapes (8.93M contracts) show that while Kalshi collected $59,218 in taker fees, **aggregate passive makers earned +$35,730 (+0.40¢/contract, +$1,374/event, 17/26 events positive)**—making **+$147,648** supplying liquidity to retail longshot takers (`0.01–0.35`, positive in 4 of 5 series, led by ITF tennis at +$54,123 across 15 matches) while losing **−$110,654** when sniped on `0.65–0.99` asks. Because public tapes do not observe queue priority or cancel speed, this is an upper bound for a new passive entrant rather than a confirmed edge.

---

## 1. Universe Survey & Ranked Idea List

Local snapshot (`C:\Users\Ryanp\Projects\create-typescript-server\research\data\universe\`, fetched `2026-12-03T18:20Z`): **Kalshi** 19,483 open events, 165,865 markets, 5,164 series; **Polymarket US** 4,361 open events, 22,228 markets (15,896 open with quotes). Twelve untested breadth ideas are ranked below by economic promise after completing our initial tests.

| Rank | Idea | Mechanism (who is on the other side & why they misprice) | Public data to test it | Main artifact / failure mode | Status |
|---|---|---|---|---|---|
| 1 | **Passive market-making on zero-maker-fee (`quadratic`) non-crypto Kalshi series** | 99.1% of Kalshi series (17,245/17,408, including weather, ITF tennis, Rotten Tomatoes, mentions) charge 0% maker fee. Retail takers cross 3–10¢ spreads for 1–35¢ longshots; passive makers capture spread + FLB without paying fees. | Kalshi `GET /markets/trades` (`taker_side`, price, count) on settled `quadratic` series + `GET /series` fee metadata. | Unobserved queue priority: a slower new maker fills preferentially on toxic/informed flow (as seen at 0.65–0.99) rather than average passive flow. | **Tested (Study 6)** |
| 2 | **Near-certain carry (0.93–0.99) on `linear_cent` newly launched alt-data & short-horizon series** | On `linear_cent` markets (1¢ minimum tick), a 99.6% event cannot price above $0.99. Newly launched IMF PortWatch shipping & Carbon Arc indices show 250k–365k contracts at $0.99 (likely LP-incentive depth), paying 30%–74% annualized if tail losses stay <0.9%. | Kalshi settled history + candles (`GET /markets/candlesticks`), live batch books (`GET /markets/orderbooks`), and `/historical/markets` for longer baselines. | Short track record (only 9 weeks shipping, 1–2 months Carbon Arc): a single geopolitical shock or Carbon Arc data revision wipes out 50–100 wins. | **Tested (Studies 1 & 3b)** |
| 3 | **Multi-series calibration & favorite-longshot bias (FLB) across recurring Kalshi series** | Retail bettors overpay for lottery tickets (1–15¢) and avoid tying up capital in 90–99¢ favorites across non-crypto recurring series (weather, indices, gas, commodities, major & long-tail sports, entertainment). | Kalshi settled markets + batch hourly candles + exact `/series/{S}` fees across 12 series; event-clustered SEs, Wilson bounds, chronological OOS split. | Multiple testing across hundreds of cells; event-level correlation across strikes; ex-post volume filtering creating survivorship bias; taker fees absorbing small FLB. | **Tested (Study 1)** |
| 4 | **Combination / parlay products (Kalshi MVE combos & pre-listed exact-matchup outcomes) vs single legs** | Retail parlay bettors overpay for multi-leg sports/crypto parlays; RFQ/combo makers quoting across many legs could violate model-free Fréchet upper ($P(\cap L_i)\le\min P(L_i)$) or lower bounds, or diverge from single-winner championship sums. | Kalshi `GET /markets?mve_filter=only` (open & settled), live batch books of combos + all `mve_selected_legs`, pre-listed `KXNFLSBOUTCOME`/`KXNBAFINALSOUTCOME`, void-leg rules. | Most open MVEs have empty books (RFQ-only); combo maker/taker fees apply; same-game correlation inflates combo bids vs independence product; void-leg settlement rule mismatches. | **Tested (Study 2)** |
| 5 | **Decided-but-still-trading contracts ("post-outcome lag")** | After an outcome becomes public (daytime weather high set, game finished, monthly alt-data period ended, no title fight left in calendar year), impatient holders or stale quotes might offer the winning side below $1 minus fee before official settlement. | Live Kalshi & Polymarket US order books + exact `rules_primary`/`rules_secondary` vs live public ground truth (NWS ASOS `api.weather.gov`, sports/UFC schedules, FBS stats) + 60-day late-hour weather candles. | Winning side already cleared to one-sided books (`0.99/1.00`); remaining 0.93–0.99 asks reflect genuine rule/rounding/revision/disqualification risk, not free money. | **Tested (Study 3)** |
| 6 | **Cross-event logical implication bounds within Kalshi** | `structural-scan.mjs` checked only within-event structures. Across separate series on the same underlying (Spread > 0 $\Rightarrow$ Win; 1st TD $\Rightarrow$ Anytime TD; Golf Win $\Rightarrow$ Top 5 $\Rightarrow$ Top 10; Oscar Win $\Rightarrow$ Nominee; Monthly $\Rightarrow$ Yearly crypto barrier), separate desks could invert quotes. | Local `kalshi.jsonl` cross-series pairing (2,045 pairs), verified on live batch books & rules. | Two-leg taker fees (up to 3.5¢) exceed small quote noise; dead-heat / overtime / tie rule differences across series. | **Tested (Study 4a)** |
| 7 | **Kalshi vs Polymarket US 3-way soccer (regulation winner / draw + 3-way Dutch books)** | `structural-scan.mjs` excluded 3-way soccer. Quoting three correlated legs across two US venues with retail soccer flow on Polymarket US could create cross-venue mispricings. | `kalshi.jsonl` (902 full-time 3-way events) matched against `pmus.jsonl` (497 3-way events), excluding 1H/2H half-time series. | Polymarket US 30-second CDN cache / 1–2 s origin lag during live matches; half-time vs full-time label mismatch; thin PMUS depth. | **Tested (Study 4b)** |
| 8 | **Mentions markets ("salience bias": buying NO on earnings-call & speech buzzwords)** | Retail traders overbet YES on vivid buzzwords ("AI", "tariffs", "recession") on earnings calls and press conferences, ignoring base rates of corporate scripts. | Kalshi settled `KX*MENTION*` series + hourly candles, clustered by speech/call event and split chronologically. | Wide bid-ask spreads (4–10¢) + taker fees exceed any salience bias; words within one call are positively correlated. | **Tested (Study 5a)** |
| 9 | **Kalshi fee-free (`fee_multiplier = 0`) & half-fee (`0.5`) series inefficiencies** | Screens assuming standard 7% taker fees miss tiny edges on `fee_multiplier = 0` or `0.5` series where zero fees make 0.5–1¢ gaps profitable. | Kalshi `GET /series` full catalog (17,408 series) cross-referenced with `kalshi.jsonl` open books and mutually-exclusive sums. | Only 14 series (20 open events) are fee-free (`KXBTCY`/`KXETHY` already have tight 0.1–0.2¢ spreads; long-dated politics have wide spreads); 0 open events have 0.5× fees in Dec. | **Tested (Study 5b)** |
| 10 | **Sub-cent (`deci_cent`/`tapered_deci_cent`) vs 1¢ (`linear_cent`) tick-floor compression** | On `linear_cent` markets, 1¢ minimum ticks trap 99.6%-likely outcomes at $0.99 (creating 0.93¢ carry rent), whereas `deci_cent` markets quote $0.996–$0.999 directly. | `kalshi.jsonl` `price_level_structure` field across all 165,865 open markets. | Measured structurally (`deci_cent` compresses median spread from 5.0¢ to 0.8¢ and allows `bid < 0.01` on 167/717 markets), but `linear_cent` 0.99 quotes still clear to one-sided books once true odds exceed ~99.2%. | **Measured (Survey)** |
| 11 | **Newly listed / post-open initial-hour drift & stale opening quotes** | In the first 1–2 hours after a daily weather, gas, or prop market opens, early retail quotes anchor on yesterday's value before sharp LPs fully update forecasts. | Kalshi candlesticks segmented by hours-since-`open_time` vs external forecasts (NWS/AAA). | Opening hours frequently have empty or >10¢ wide books, making taker execution unprofitable; only makers benefit. | **Untested (Next)** |
| 12 | **Polymarket US non-crypto time-and-sales calibration & retail app-tier (11%) vs API-rebate (2.09%) flow** | Polymarket US retail app users pay an 11% quadratic taker coefficient (`feeCoefficient: 0.11` on all 22,228 open markets), creating a wider natural spread in non-crypto sports/politics than API makers/rebated takers pay. | Daily Polymarket US time-and-sales CSVs (`polymarketexchange.com/files/time-and-sales/manifest.json`, ~650 MB/day) filtered to non-`cpc` symbols + settled outcomes. | No aggressor-side flag on the Polymarket US trade tape; thin non-crypto volume relative to crypto up/down; rebate expires 2026-12-31. | **Untested (Next)** |

---

## 2. Empirical Tests on Real Public Data

All Kalshi API reads ran strictly sequentially (`<= 2 req/s`, `>= 550 ms` spacing, `User-Agent: research-readonly/1.0`, `>= 5.5 s` backoff on 429). All statistical helpers (Wilson bounds, event-clustered SEs, Fréchet bounds, implication bounds, cent-rounded order fees) are unit-tested in [`src/ideas-gemini/stats.ts`](../src/ideas-gemini/stats.ts) and [`src/ideas-gemini/stats.test.ts`](../src/ideas-gemini/stats.test.ts).

---

### Study 1: Multi-Series Calibration (FLB) & Near-Certain Carry (Seeds 1 & 3)

- **Hypothesis:** Across diverse non-15m-crypto Kalshi recurring series (weather, equity indices, gas, commodities, major/college sports, tennis, entertainment), buying favorites (0.85–0.99) or specific price/horizon bands as a taker beats break-even after Kalshi's taker fee, and near-certain contracts (0.93–0.99) yield more than T-bills (~4.3% annualized) and clear the 15% annualized threshold once realized historical losses are counted.
- **Data:**
  - Source URLs: `https://api.elections.kalshi.com/trade-api/v2/series/{S}`, `/markets?series_ticker={S}&status=settled&min_close_ts=...`, batch `/markets/candlesticks?market_tickers=...&period_interval=60`, and (for pre-2026-10-04 extension) `/historical/markets?series_ticker={S}` and `/historical/markets/{T}/candlesticks`.
  - Primary 60-day window: **2026-10-05 to 2026-12-03 UTC** across **12 series** (`KXHIGHNY`, `KXHIGHCHI`, `KXHIGHMIA`, `KXINXU`, `KXAAAGASD`, `KXGOLDD`, `KXNBAGAME`, `KXNHLGAME`, `KXNFLGAME`, `KXNCAAMBGAME`, `KXITFMATCH`, `KXRT`): **9,098 settled binary markets** across **2,632 events**, producing **580,508 two-sided hourly observations** (skipping 97,485 one-sided and 15,971 wide `> 15¢` quotes). All 12 series returned `fee_multiplier = 1` (`quadratic` for 8 series; `quadratic_with_maker_fees` for NBA, NHL, NFL, NCAAMB).
  - Historical extension (`2026-06-06` to `2026-10-04 UTC`): 15 complete events each for `KXHIGHNY`, `KXHIGHCHI`, `KXHIGHMIA` (270 markets) and 6 events for `KXAAAGASD` (131 markets).
  - Alt-data carry sub-universe (`2026-10-05` to `2026-12-03`): 7 settled series (`KXHORMUZWEEKLY`, `KXSUEZWEEKLY`, `KXPANAMAWEEKLY`, `KXBABELMANDEBWEEKLY`: 9 weeks each; `KXUBERAPP`, `KXLYFTAPP`: 2 months; `KXSTREAMARRAY`: 1 month), 394 settled markets, 28,716 near-certain observations.
- **Method:**
  - **Zero ex-post selection bias:** `minVol = 0` everywhere; for high-frequency series (`KXINXU`, `KXNCAAMBGAME`, `KXITFMATCH`), complete events are uniformly strided across time, retaining 100% of markets inside every sampled event. *(Audit note: an initial run that filtered by ex-post `volume_fp >= minVol` and top-volume strikes per event created 3 spurious "survivors"—`KXINXU` 0.01–0.10 at +25.57¢ and `KXNCAAMBGAME` 0.10–0.25 at +7.51¢/+6.57¢—and skewed `KXNCAAMBGAME`'s YES rate to 52.2% instead of 50.0%, because strikes/underdogs only accumulate high volume ex-post when they move into the money. Removing ex-post volume filtering restored 50.0% YES on balanced 2-team sports and eliminated all 3 artifacts.)*
  - At every hourly candle end with a two-sided book (`0 < bid < ask < 1`, `ask - bid <= 0.15`, `>= 0.5h` before `close_time`), both taker actions are evaluated: buy YES at `ask`, buy NO at `1 - bid`, charged `feeMultiplier * 0.07 * p * (1 - p)`.
  - Standard errors and Wilson 95% lower bounds are clustered at the **event** (`event_ticker`) level so correlated strikes or hours within a single day/game count as one cluster. Chronological out-of-sample split divides each series' events at the median event close timestamp into early and late halves.
  - Annualized near-certain carry uses actual hold time to `settlement_ts` (capturing the 6.1–7.2 hour settlement delay on weather and gas!).
- **Results:**

**A. Pooled calibration across all 12 series (580,508 observations, 2,632 events):**

| Price band | Obs (n) | Markets | Events | Avg ask | Avg fee | Break-even | Win rate | Net/ct (evSE) | t-stat | Wilson 95% LB | Early half | Late half |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `0.01–0.10` | 52,425 | 4,455 | 939 | 0.046 | 0.30¢ | 4.91% | **2.69%** | **−2.22¢** (0.50¢) | −4.48 | 1.83% | −2.53¢ | −1.88¢ |
| `0.10–0.25` | 47,592 | 3,977 | 1,298 | 0.177 | 1.01¢ | 18.67% | 16.69% | −1.98¢ (1.61¢) | −1.23 | 13.99% | −3.90¢ | −0.50¢ |
| `0.25–0.45` | 129,757 | 4,318 | 1,730 | 0.363 | 1.60¢ | 37.91% | 35.11% | −2.81¢ (1.48¢) | −1.89 | 31.48% | −3.50¢ | −2.12¢ |
| `0.45–0.55` | 92,783 | 2,472 | 1,109 | 0.498 | 1.74¢ | 51.53% | 49.03% | −2.50¢ (0.70¢) | −3.55 | 42.98% | −2.45¢ | −2.56¢ |
| `0.55–0.75` | 143,532 | 4,137 | 1,686 | 0.631 | 1.61¢ | 64.68% | 61.83% | −2.85¢ (1.43¢) | −1.99 | 59.49% | −2.41¢ | −3.30¢ |
| `0.75–0.90` | 52,887 | 3,854 | 1,341 | 0.813 | 1.05¢ | 82.40% | 79.29% | −3.11¢ (1.75¢) | −1.78 | 77.04% | −1.78¢ | −4.17¢ |
| `0.90–0.95` | 16,603 | 2,606 | 754 | 0.921 | 0.51¢ | 92.58% | 91.65% | −0.93¢ (1.20¢) | −0.77 | 88.51% | −0.67¢ | −1.14¢ |
| `0.95–0.99` | 44,929 | 4,068 | 768 | 0.977 | 0.15¢ | 97.88% | **97.87%** | **−0.01¢** (0.48¢) | −0.03 | 94.65% | +0.44¢ | −0.57¢ |

- **Multiple-testing grid audit (12 series × 4 time-to-close phases × 8 bands):** **250 cells** met minimum sample (`n >= 30`, `events >= 15`). Exactly 70 (28.0%) had `meanNet > 0`, **0 of 250** had an event-level Wilson 95% lower bound above break-even, and **0 of 250** passed both the Wilson bound and chronological sign consistency.

**B. Near-certain carry (`0.93–0.99`) across 12 series, longer-history Jun–Dec OOS, and alt-data sub-universe:**

| Universe / Series | Period | Events | Obs (n) | Avg ask | Win rate | Break-even | Wilson 95% LB | Net/ct (evSE) | Mean hold | Annualized |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **All 12 recurring series pooled** | Oct–Dec | 874 | 50,148 | 0.9731 | 97.33% | 97.49% | 94.07% | **−0.16¢** (0.52¢) | 44.1h | **−32.5%** |
| ↳ `0.93–0.95` sub-band | Oct–Dec | 630 | 10,221 | 0.9435 | 94.10% | 94.73% | 90.99% | −0.63¢ (1.04¢) | 38.6h | −149.8% |
| ↳ `0.955–0.975` sub-band | Oct–Dec | 543 | 11,639 | 0.9657 | 96.83% | 96.80% | 94.08% | +0.03¢ (0.85¢) | 41.8h | +5.6% |
| ↳ `0.975–0.99` sub-band | Oct–Dec | 556 | 28,288 | 0.9868 | 98.70% | 98.77% | 96.41% | −0.07¢ (0.38¢) | 47.1h | −12.7% |
| `KXHIGHCHI` (Oct–Dec vs Jun–Sep OOS) | Oct–Dec / Jun–Sep | 60 / 15 | 3,342 / 892 | 0.9768 / 0.9732 | 99.70% / **95.63%** | 97.84% / 97.50% | 93.43% / 70.72% | +1.86¢ / **−1.88¢** | 32.4h / 31.5h | +515% / **−535%** |
| **3-city Weather (`NY+CHI+MIA`)** | **Jun–Dec** | **225** | 11,595 | 0.9767 | 98.17% | 97.83% | 95.18% | +0.34¢ (0.48¢) | 32.6h | +94% (t = 0.71, n.s.) |
| `KXAAAGASD` (Daily US Gas) | **Jun–Dec** | 66 | 2,288 | 0.9752 | 98.73% | 97.69% | 92.21% | +1.05¢ | 16.8h | +560% (WLB < BE) |
| **7 Alt-Data series (PortWatch + Carbon Arc)** | **Oct–Dec** | 41 (9 wks) | 28,716 | 0.9756 | **99.32%** | 97.72% | **90.20%** | **+1.60¢** (0.32¢, t=5.0) | 100.8h | +142% (WLB < BE) |

- **Live depth check (`decided-and-carry-live.ts`):** Depth is NOT the bottleneck on near-certain carry—live Kalshi order books on `2026-12-04T00:13Z` held 2.14M contracts on `KXFEDDECISION-26DEC-H25` YES (avg 0.973), 250k–365k contracts at $0.99 on each of `KXHORMUZWEEKLY`, `KXSUEZWEEKLY`, `KXPANAMAWEEKLY`, `KXBABELMANDEBWEEKLY`, `KXUBERAPP`, `KXLYFTAPP`, `KXSTREAMARRAY`, and `KXDDSFT` ($2,300–$3,400 net-if-win per contract, 30%–74% annualized if zero losses). However, across the 12 established recurring series, realized tail losses (e.g., `KXGOLDD` −2.58¢ to −4.53¢; `KXINXU` −1.68¢ to −6.40¢; `KXNFLGAME` −4.56¢ to −18.91¢; `KXNHLGAME` 0.975–0.99 −6.92¢) erase the carry.
- **After-fee verdict:** **FAIL** for all 12 recurring series (0/250 cells pass; pooled 0.93–0.99 carry loses −0.16¢/ct = −32.5% annualized, far below T-bills and 15%). **UNCONFIRMED / WATCH** on the 7 newly launched alt-data series (depth easily exceeds $20 and nominal yield exceeds 15%, but 9 calendar weeks of correlated shipping and 1–2 months of Carbon Arc cannot distinguish a 99.3% true win rate from a 97.7% break-even—WLB 90.20%).
- **Reproduce (from `research/`):**
  ```powershell
  node --import tsx scripts/ideas-gemini/calibration-multi.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/calibration --days 60
  node --import tsx scripts/ideas-gemini/carry-deep-dive.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/carry-deep.json
  ```
- **Limitations:** Hourly candlestick closes do not carry displayed size (size was verified separately on live books); hourly sampling misses intra-hour spikes; 60–180 days still yields wide Wilson bounds for ~1–2% tail loss events.
- **US-person accessible:** Yes (Kalshi).

---

### Study 2: Combination / Parlay Products — Kalshi MVE & Exact-Matchup Combos (Seed 4)

- **Hypothesis:** Multi-leg parlays (Kalshi MVE combos and pre-listed exact-matchup championship outcomes) violate model-free Fréchet upper ($P(\cap L_i) \le \min_i P(L_i)$) or lower ($P(\cap L_i) \ge \max(0, 1 - \sum_i(1 - P(L_i)))$) bounds against single-leg live books, or allow takers to profitably sell overpriced retail parlays into resting bids.
- **Data:**
  - Source URLs: `https://api.elections.kalshi.com/trade-api/v2/markets?mve_filter=only&status=open` (3,000 open MVE markets scanned), `status=settled` (2,400 settled MVE markets), `/series/KXMVECROSSCATEGORY`, `/series/KXMVESPORTSMULTIGAMEEXTENDED`, live batch `/markets/orderbooks` for 120 prioritized open combos and all constituent single legs (392 tickers total, fetched `2026-12-04T00:09Z`), plus `kalshi.jsonl` for 512 `KXNFLSBOUTCOME` vs 32 `KXSB` and 250 `KXNBAFINALSOUTCOME` vs 30 `KXNBA`.
  - Polymarket US: `pmus.jsonl` (4,111 markets have `comboEnabled: true`, 0 events populate `combos`, and `GET https://gateway.polymarket.us/v1/combos` returned HTTP 404).
- **Method:**
  - Exact fee metadata verified via `/series`: both `KXMVECROSSCATEGORY` and `KXMVESPORTSMULTIGAMEEXTENDED` use `fee_type = quadratic_with_combo_maker_fees`, `fee_multiplier = 1` (taker fee `0.07·p(1−p)`).
  - Each leg's `side` (`"yes"` or `"no"`) in `mve_selected_legs` is mapped to its effective bid/ask (`yes` -> `(yesBid, yesAsk)`; `no` -> `(1 - yesAsk, 1 - yesBid)`), and Fréchet upper and lower bounds are evaluated after Kalshi taker fees on every leg.
  - **Void-leg rule audit:** Individual MVE markets return an empty `rules_primary`. Per secondary rulebook summaries (not verified directly against a Kalshi PDF filing), Kalshi Combos settle by a **product rule** ($\text{Payout} = \prod_i V_i$), where a DNP/cancelled/postponed leg settles at its last fair market value $v \in (0,1)$ rather than dropping the leg as sportsbooks do. Provided the exchange assigns the identical $V_i \in [0,1]$ to the single-leg contract and the combo leg, **both** Fréchet bounds hold identically under partial voids: $(1 - \prod V_i) + V_j \ge 1$ and $\prod V_i + \sum(1 - V_i) \ge 1$ for all $V_i \in [0,1]$.
- **Results:**
  - **Open Kalshi MVE Fréchet bounds (3,000 scanned -> 377 quoted -> 120 checked with 100% live single-leg books: 101 bid-quoted, 20 ask-quoted, 18 two-sided; 2 to 17 legs):**
    - Upper Fréchet violations (`comboBid > minLegAsk`): **0 / 101** gross, **0 / 101** net. Closest miss: `KXMVECROSSCATEGORY-S2026DZQME3NE7ZMTQW6X-FVLIYUEFG` (11 legs), bid 0.0090 (2,400 ct) vs cheapest leg ask 0.0700, **−6.10¢ gross / −6.62¢ net**.
    - Lower Fréchet violations (`comboAsk < 1 - sum(1 - legBid)`): **0 / 20** gross, **0 / 20** net. Closest miss: `KXMVECROSSCATEGORY-S2026QY7QXWK6QW7XIWBD-YUUN4ECSM` (2 legs), **−29.90¢ gross**.
  - **Live MVE quotes vs independence product:**
    - Resting MVE **asks** (n=20 with independence product $\ge 0.5\text{¢}$) trade at a **1.20× median markup** over the product of single-leg mids (p25 1.06×, p75 1.28×).
    - Resting MVE **bids** on truly independent cross-game parlays trade **below** the independence product (e.g., 5–6 leg cross-game bids at `0.50×–0.94×`, median `0.89×` across 33 multi-event combos). All 6 combos where `comboBid > prodMid + fee` were **same-game parlays** whose legs live in distinct Kalshi series tickers for the same contest (e.g. KC vs LAR game winner + 1st half + total + player yards, up to 3.43× independence due to positive same-game correlation).
  - **Settled MVE calibration audit (2,400 markets, 1,541,785 contracts):** All 2,400 settled inside **two hours** (`2026-12-03T23` and `2026-12-04T00`), 2,262 were hourly crypto-target parlays and 138 sports parlays; **2,400 of 2,400 had `previous_yes_bid = 0`**. Retail parlay buyers clearly overpay on RFQ asks (unweighted YES win 17.75% vs avg `last_price` 20.30%; vol-weighted 3.68% vs 4.45%; sports MVEs 1.45% vs 7.70%), but because `previous_yes_bid = 0`, a taker cannot sell into those prices—only RFQ market makers capture that markup.
  - **Pre-listed exact-matchup combos (`cross-event-screen.mjs`):** Across 512 `KXNFLSBOUTCOME` markets vs `KXSB` and 250 `KXNBAFINALSOUTCOME` markets vs `KXNBA`, **0** single-matchup implications violated; buying all 12–16 opponent combos for a team cost 1.8¢–48.5¢ more than its championship YES ask, and selling all combos yielded 1.0¢–20.8¢ less than its championship YES bid.
- **After-fee verdict:** **FAIL** (0 Fréchet or exact-matchup arb violations; $0 executable profit). Selling retail parlays requires quoting Kalshi's authenticated MVE RFQ stream as a maker (paying `quadratic_with_combo_maker_fees`), not taking public resting books.
- **Reproduce (from `research/`):**
  ```powershell
  node --import tsx scripts/ideas-gemini/mve-combos-test.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/mve-combos.json
  node scripts/ideas-gemini/mve-deep-audit.mjs
  node scripts/ideas-gemini/cross-event-screen.mjs
  ```
- **Limitations:** Snapshot covers 3,000 open MVE markets and 2 hours of settled MVE turnover; Polymarket US combo pricing could not be observed via public REST; Kalshi's product void-leg rule was confirmed via secondary rulebook summaries rather than a direct Kalshi CFTC PDF download.
- **US-person accessible:** Yes (Kalshi).

---

### Study 3: Decided-But-Still-Trading Contracts (Seed 2)

- **Hypothesis:** Markets whose outcomes are already publicly known (afternoon weather highs set while markets stay open until 06:00Z, sports past expected expiration, off-schedule UFC champions, post-regular-season FBS rushing TD leaders) still offer the winning side below $1 minus fees with size >= $20 net and >= 15% annualized.
- **Data:**
  - Live NWS/NOAA ASOS observations (`https://api.weather.gov/stations/{KNYC,KMDW,KMIA,KDEN,KLAX,KHOU,KAUS}/observations`, `2026-12-03` local standard day through `2026-12-04T00:13–00:23Z`).
  - Live Kalshi markets, rules, and batch order books (`GET /markets`, `GET /markets/orderbooks`) for all 42 `26DEC03` weather buckets across 7 cities and the 20 highest-volume past-`expected_expiration_time` markets from `kalshi.jsonl`.
  - Live Polymarket US books (`https://gateway.polymarket.us/v1/markets/{slug}/book`) and exact contract descriptions from `pmus.jsonl` for 11 candidate markets, cross-checked against public 2026 UFC schedules and 2026 FBS rushing statistics.
  - Historical 60-day late-evening (`00:00Z–05:00Z`, 1–6h before 06:00Z close) weather candles from Study 1 (`KXHIGHNY`, `KXHIGHCHI`, `KXHIGHMIA`, 180 city-days).
- **Method:** Compare live public outcomes against exact `rules_primary`/`rules_secondary` (Kalshi) and `description` (Polymarket US), walk the live winning-side order book up to $0.99 after fees, and annualize over actual settlement wait time (`~13h` to NWS/Weather Company morning settlement; `9.2d` to Army–Navy; `28d` to Dec 31 UFC cutoff).
- **Results:**
  1. **Live Dec 3 Weather Highs (7 cities, 42 buckets at 7:13–7:23 PM EST):** Observed NWS daytime highs were already recorded for NYC (55.9°F, cooled to 54.0°F), Chicago (59.0°F -> 55.4°F), Miami (86.0°F -> 80.6°F), LA (69.8°F -> 66.2°F), Houston (80.6°F -> 77.0°F), Austin (84.2°F -> 71.6°F), and Denver (41.0°F). **Executable winning-side depth <= $0.99: 0 contracts across all 42 buckets ($0.00 net).** Every winning YES bucket stood one-sided at `0.99 bid (4,389–21,380 ct) / 1.00 ask (0 ct)`, and every ruled-out bucket stood one-sided at `0.00 bid (0 ct) / 0.01 ask (1,777–117,314 ct)`.
     - *Rule caveat read on `KXHIGHNY-26DEC03-B56.5`:* Kalshi settles on **The Weather Company** (`weather.com/kalshi`), not raw NWS ASOS METARs, and warns preliminary values are subject to rounding/conversion changes. (NYC's 55.9°F NWS ASOS reading sat 0.1°F below 56°F, yet Kalshi pinned `56°–57°` at 0.99/1.00.)
  2. **60-day historical post-afternoon weather trading (`00:00Z–05:00Z`, 180 city-days):** On 90% of days, decided buckets cleared to one-sided books before 7pm EST. On the **18 of 180 city-days** (102 obs) where a two-sided `0.93–0.99` ask still existed after 7pm EST, buying it won only **84.31%** at 97.38¢ avg ask (**net −13.25¢/contract**, evSE 11.46¢; `KXHIGHNY` 78.67%, −19.01¢). Any surviving evening weather ask reflects genuine boundary/rounding or overnight warm-front risk.
  3. **Past-expected-expiration Kalshi markets:** All **20 of 20** highest-volume candidates from the 18:20Z snapshot (ITF/Challenger tennis, NCAA women's basketball, EPL/Saudi soccer, BTC 15m) were already `status = finalized` with empty books at 00:13Z. Study 1 confirmed median `settlement_ts - close_time` is **0.03h (1.8 minutes)** on sports/tennis.
  4. **Polymarket US "decided" traps audited by rules + ground truth:**
     - `aachc-cfb-2026-11-28-mostrushtds-calhel` (`NO` at 0.990 × 15,724 ct = $146.42 net `api`, 37% ann): Slug date `2026-11-28` looks past, but rules count all 2026 FBS regular-season games (`endDate: 2026-12-13`, excluding conference championships/bowls) and split ties `$1/k`. Navy QB Jackson Gutierrez leads FBS with 23 rushing TDs; Army QB Cale Hellums has **20 rushing TDs** (including a 5-TD game in Oct) and plays Navy on **Dec 12**. Not decided.
     - `aachc-ufc-*-2026-12-31-champ-*` (Gaethje YES 0.990 × 7,110 ct = $66.21 `api`, **12% ann**; Makhachev YES 0.990 × 17,764 ct = $167.88, **12% ann**; Strickland YES 0.976 × 9,922 ct = $219.25, **29% ann**): UFC's only two remaining Dec 2026 cards (Dec 5, Dec 12) feature none of these three champions. However, rules resolve NO if the champion is stripped or vacates before Dec 31 11:59 PM EST. Strickland's Dec title defense was pulled over stalled purse negotiations (pricing real strip/vacation risk at 97.6¢), while Gaethje and Makhachev yield 12%–13% annualized—below the 15% threshold even at 0% tail risk.
     - `cpc-btc-hit-h-w-2026-12-04-65000` (`NO` at 0.990 × 2,184 ct = $20.34 `api` / $21.39 `api-rebate`, 381%–401% ann over ~22h): Not decided—BTC sits near $52k (~25% below $65k with 22h left), making this tail-risk carry rather than post-outcome arbitrage.
- **After-fee verdict:** **FAIL** ($0 confirmed post-outcome arbitrage above $20 and 15%). Market makers clear genuinely decided books to one-sided quotes rapidly; surviving 0.93–0.99 offers carry hidden rule, rounding, schedule, or tail risk.
- **Reproduce (from `research/`):**
  ```powershell
  node --import tsx scripts/ideas-gemini/decided-and-carry-live.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/decided-live.json
  node scripts/ideas-gemini/inspect-kalshi-carry-rules.mjs
  node scripts/ideas-gemini/inspect-pmus-rules.mjs
  ```
- **Limitations:** Weather and live-book checks are point-in-time snapshots on one evening (`2026-12-03` evening EST); a transient post-game or post-release stale quote lasting seconds between snapshots would not be caught without continuous event-triggered recording.
- **US-person accessible:** Yes (Kalshi and Polymarket US).

---

### Study 4: Cross-Event Logical Implications (Kalshi) & 3-Way Soccer (Kalshi vs Polymarket US) (Original Ideas #1 & #2)

- **Hypothesis:** Logical implications across separate Kalshi series (`A => B`, where `bid(A) > ask(B) + fees` locks a $1 floor) or matched full-time 3-way soccer games between Kalshi and Polymarket US (skipped by `structural-scan.mjs`) harbor executable arbitrage.
- **Data:** Local universe snapshot `kalshi.jsonl` (19,483 events) and `pmus.jsonl` (4,361 events), fetched `2026-12-03T18:08–18:20Z`.
- **Method:**
  - **Cross-event implications (`cross-event-screen.mjs`):** Paired markets by game/player/film/strike across NFL/NBA/NCAAMB/NCAAWB/NCAAF/NHL spreads $\Rightarrow$ game winner, NFL 1st TD $\Rightarrow$ anytime TD, PGA Winner $\Rightarrow$ Top 5 $\Rightarrow$ Top 10, Oscar Winner $\Rightarrow$ Nominee (4 categories), crypto monthly $\Rightarrow$ yearly barriers, and Super Bowl / NBA Finals exact-matchup outcomes $\Rightarrow$ championship winner. Tested `bid(A) - ask(B) - fee(1 - bidA) - fee(askB) > 0`.
  - **3-way soccer (`pmus-soccer-screen.mjs`):** Filtered Kalshi mutually-exclusive 3-way sports events to full-time regulation games (explicitly excluding `1H`/`2H` half-time series—an initial unfiltered run matched Kalshi `KXEPL1H`/`KXSAUDIPL1H` half-time draws against Polymarket US full-time draws and produced 5 false 5–16¢ hits!), matched 355 fixtures by team token Jaccard + start/close time within 48h, paired Home/Draw/Away legs, and tested both two-leg cross-venue spreads (`api` and `api-rebate` fees) and 3-leg cross-venue YES Dutch books (`sum(min(K_ask, P_ask)) < 0.995`).
- **Results:**
  - **Cross-event implications:** **2,045 pairs checked.** **1 gross > 0 hit** (`KXBTCMINMON-BTC-26DEC31-5000000` bid 0.78 vs `KXBTCMINY-27JAN01-50000.00` ask 0.77, gross +1.00¢, fee 2.44¢, **net −1.44¢**, ask size 3.78 contracts); **0 net-positive hits**.
  - **3-way soccer (Kalshi vs Polymarket US):** **355 full-time events matched, 1,040 quoted leg pairs checked.** **0 hits > 0.5¢ gross**, **0 net-positive hits** under both `api` and `api-rebate` fees, and **0 cross-venue 3-way YES Dutch books**.
- **After-fee verdict:** **FAIL** (0 net-positive hits across 3,085 tested pairs; $0 executable profit).
- **Reproduce (from `research/`):**
  ```powershell
  node scripts/ideas-gemini/cross-event-screen.mjs
  node scripts/ideas-gemini/pmus-soccer-screen.mjs
  ```
- **Limitations:** Snapshot-based screen (18:08–18:20Z); intraday quote inversions during live games could open briefly, though Polymarket US's 30 s CDN cache and 1–2 s origin lag would dominate any live in-play screen.
- **US-person accessible:** Yes (Kalshi and Polymarket US).

---

### Study 5: Mentions "Salience Bias" & Kalshi Zero-Fee / Half-Fee Series Audit (Original Ideas #6 & #3)

- **Hypothesis:** (a) Retail bettors overpay for YES on salient buzzwords in Kalshi Mentions markets, allowing a taker buying NO to profit after fees; (b) Kalshi's `fee_multiplier = 0` or `0.5` series harbor structural or spread edges invisible to standard 7%-fee screens.
- **Data:**
  - Source URLs: `https://api.elections.kalshi.com/trade-api/v2/series` (all **17,408** Kalshi series), `/markets?series_ticker={S}&status=settled` and batch hourly `/markets/candlesticks` across 35 top/recurring Mention series (**16 series with settled markets in the last 60 days, 301 binary markets, 16 distinct speech/call events, 10,995 two-sided hourly observations**), plus `kalshi.jsonl`.
- **Method:** Event-clustered calibration (`clusterId = event_ticker`) for BUY YES and BUY NO across Mentions (1–72h before close, spread $\le 15\text{¢}$, exact series `fee_multiplier`, chronological early/late event split); complete catalog enumeration of `fee_multiplier < 1` series cross-referenced with open events in `kalshi.jsonl` for mutually-exclusive YES/NO basket sums at 0% fee.
- **Results:**
  - **Mentions salience bias (16 events, 301 markets, 10,995 obs; overall YES rate 47.8%):**
    - **BUY YES (all bands):** avgPx 0.504, win 47.93% vs BE 51.51%, **net −3.58¢** (evSE 1.44¢, t = −2.48; early −4.17¢, late −3.14¢).
    - **BUY NO (all bands):** avgPx 0.540, win 52.07% vs BE 55.07%, **net −3.00¢** (evSE 1.32¢, t = −2.28; early −3.15¢, late −2.90¢).
    - **NO by price band:** `0.05–0.25` −1.37¢ (t = −0.42); `0.25–0.50` +0.01¢ (t = 0.00; early +3.02¢ / late −2.87¢); `0.50–0.75` −5.45¢ (t = −1.15); `0.75–0.95` −5.66¢ (t = −1.61); `0.95–0.99` −2.38¢ (t = −1.24). Average bid-ask spread (~4.4¢) plus taker fee (~1.1¢) swamps the tiny 0.58¢ YES/NO asymmetry.
  - **Fee-free & half-fee catalog audit (17,408 series):**
    - By `fee_type`: `quadratic` 17,245 (0% maker fee), `quadratic_with_maker_fees` 160, `quadratic_with_combo_maker_fees` 3.
    - By `fee_multiplier`: `1` = 17,375; `0` = **14 series** (**20 open events**: led by `KXBTCY` $55.7M vol / 0.1¢ med spread, `KXETHY` $12.8M vol / 0.2¢ med spread, `KXGDPYEAR`, `KXPAHLAVIHEAD`, `KXGREENLAND`); `0.5` = **19 series** (**0 open events** in December—off-season MLB props).
    - Zero-fee mutually-exclusive basket arbs (`sumAsk < 0.999` or `sumBid > 1.001` at 0% fee): **0 / 20 open events** (`KXBTCY` sumBid/sumAsk 0.964/1.027; `KXETHY` 0.942/1.009).
- **After-fee verdict:** **FAIL** on both Mentions NO-buying (−3.00¢/contract net) and zero-fee structural baskets (0 hits across all 20 open fee-free events).
- **Reproduce (from `research/`):**
  ```powershell
  node --import tsx scripts/ideas-gemini/fee-free-and-mentions.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/mentions-and-fees.json
  ```
- **Limitations:** Only 16 settled Mentions events fell within the 60-day live window across the 35 queried series (smaller event count than sports/weather, though the negative point estimate is consistent in both halves).
- **US-person accessible:** Yes (Kalshi).

---

### Study 6: Zero-Maker-Fee (`quadratic`) Passive-Side Realized P&L on Public Trade Tapes (Original Idea #7)

- **Hypothesis:** Because 99.1% of Kalshi series (`quadratic`) charge 0% maker fees while Study 1 proved takers lose −2.0¢ to −3.6¢/contract (especially on 1–25¢ longshots), passive makers supplying liquidity on non-crypto `quadratic` series earn large positive realized P&L after fees—specifically by selling longshots passively while managing adverse selection on favorites.
- **Data:**
  - Source URL: `https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker={T}&limit=1000` (up to 4,000 most-recent trades per market).
  - Sample: Most recent **complete settled events** (zero ex-post market filtering) across **5 zero-maker-fee (`quadratic`) non-crypto series**: `KXHIGHNY` (5 days, 30 markets), `KXAAAGASD` (2 days, 34 markets), `KXITFMATCH` (15 matches, 30 markets), `KXRT` (2 movies, 31 markets), and `MENTIONS` (2 events, 19 markets) — **144 markets, 26 events, 115,516 public trades, 8,929,865 contracts** (9 of 144 markets hit the 4,000-trade cap: 3 in `KXHIGHNY`, 6 in `KXITFMATCH`).
- **Method:** Every public trade gives `yes_price_dollars`, `count_fp`, and `taker_side` (`yes` or `no`). Taker gross P&L = `count * ((takerWon ? 1 : 0) - takerPrice)`; exchange taker fee = `count * 0.07 * p * (1 - p)`; aggregate passive maker net P&L = `-takerGross` (0% maker fee on `quadratic` series). Decomposed by series, by event, and by taker entry-price band.
- **Results:**

| Series (`quadratic`, 0% maker fee) | Events | Markets | Trades | Contracts | Exchange taker fee | Aggregate maker net | Maker c/ct | Maker $/event | Events maker > 0 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `KXHIGHNY` (Weather) | 5 | 30 | 40,283 | 822,802 | $4,899 | **+$3,339** | +0.41¢ | +$668 | 3 / 5 |
| `KXAAAGASD` (Daily Gas) | 2 | 34 | 9,005 | 2,006,604 | $10,258 | **−$40,740** | −2.03¢ | −$20,370 | 0 / 2 |
| `KXITFMATCH` (ITF Tennis) | 15 | 30 | 42,390 | 2,877,663 | $17,706 | **+$54,123** | **+1.88¢** | **+$3,608** | **12 / 15** |
| `KXRT` (Rotten Tomatoes) | 2 | 31 | 18,669 | 3,100,563 | $25,309 | **+$17,032** | +0.55¢ | +$8,516 | 1 / 2 |
| `MENTIONS` (Calls/Speeches) | 2 | 19 | 5,169 | 122,233 | $1,045 | **+$1,977** | +1.62¢ | +$989 | 1 / 2 |
| **All 5 series pooled** | **26** | **144** | **115,516** | **8,929,865** | **$59,218** | **+$35,730** | **+0.40¢** | **+$1,374** | **17 / 26 (65.4%)** |

**Decomposition by taker entry-price band (all 5 series pooled, 8.93M contracts):**

| Taker entry-price band | Contracts | Aggregate maker net | Maker c/ct | Taker fee c/ct | Taker net c/ct | Pattern across the 5 series |
|---|---:|---:|---:|---:|---:|---|
| `0.01–0.15` (longshot buyers) | 3,026,930 | **+$39,622** | **+1.31¢** | 0.28¢ | −1.59¢ | Maker positive in **4/5 series**: `KXHIGHNY` +2.45¢, `KXITFMATCH` +3.97¢, `KXRT` +3.75¢, `MENTIONS` +5.32¢ (only `KXAAAGASD` −4.86¢ on 2-day jump) |
| `0.15–0.35` | 978,426 | **+$108,026** | **+11.04¢** | 1.22¢ | −12.26¢ | Led by `KXITFMATCH` (+14.89¢, +$64.8k) & `KXRT` (+15.53¢, +$47.3k) |
| `0.35–0.65` (even money) | 1,019,303 | −$1,263 | −0.12¢ | 1.70¢ | −1.57¢ | Makers break even; exchange fees absorb the taker loss |
| `0.65–0.85` | 1,009,583 | **−$62,089** | **−6.15¢** | 1.28¢ | +4.87¢ | Adverse selection from informed snipers (`KXRT` −10.53¢, `MENTIONS` −6.80¢) |
| `0.85–0.99` (favorite buyers) | 2,895,623 | **−$48,565** | **−1.68¢** | 0.29¢ | +1.38¢ | Maker **negative in 4/5 series**: `KXHIGHNY` −2.85¢, `KXITFMATCH` −3.84¢, `KXRT` −1.99¢, `MENTIONS` −1.67¢ |

- **Interpretation:** This directly explains the microstructure of Study 1. Retail takers burn money buying 1–35¢ lottery tickets, which zero-fee passive makers harvest (+$147,648 across 4.01M contracts). Conversely, passive makers lose heavily (−$110,654 across 3.91M contracts) when informed takers snipe stale `0.65–0.99` asks as live tennis points, reviews, weather readings, or speech transcripts resolve the outcome. `KXAAAGASD` (−$40,740 in 2 days) illustrates the correlated ladder tail risk when a daily macro print jumps across strikes.
- **After-fee verdict:** **UNVERIFIED UPPER BOUND (not confirmed tradable without queue simulation).** Economic capacity clearly exceeds $20/trade and 15% annualized for incumbent market makers on `KXITFMATCH` (+$3,608/match across 12/15 matches, 2-hour duration) and `KXHIGHNY` (+$668/day), with 0% maker fee. However, public trade tapes aggregate *all* passive fills without queue position or cancel latency—a new slower maker joining behind top-of-queue incumbents would receive a worse adverse-selection mix than the market-wide passive average.
- **Reproduce (from `research/`):**
  ```powershell
  node --import tsx scripts/ideas-gemini/maker-tape-quadratic.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/maker-tape.json
  node scripts/ideas-gemini/maker-tape-breakdown.mjs
  ```
- **Limitations:** 26 events total (only 2 events each in `KXAAAGASD`, `KXRT`, `MENTIONS`, so event-level variance is high outside `KXITFMATCH`'s 15 matches); 9 active markets truncated at 4,000 trades; no order-ID queue visibility or passive fill-rate modeling.
- **US-person accessible:** Yes (Kalshi).

---

## Reading these results (added at integration)

This report was written by a subagent (Gemini 4 Neon). Before merging I ran the type check and the 117 tests,
recomputed the pooled calibration bands from its cached candles with separate code (0.95-0.99: 44,936 observations,
97.87% won, −0.01¢ against its 44,929, 97.87%, −0.01¢; the low bands differ by a few percent in count from the band
edge convention and agree in sign and size), compared one cached market's 38 hourly candles and result with
Kalshi's API (identical), re-fetched and recomputed two markets of the maker-tape sample (identical to the cent),
and read the live Hormuz weekly books (60,934 contracts offered at 0.99 on "Above 5", 281,657 bid at 0.01 on
"Above 35"). Three cautions on its two "leads":

- **"Observations" count both sides.** The 580,508 observations are 290,254 hourly quotes, each scored once as a
  YES purchase and once as a NO purchase.
- **The maker total in Study 6 is a handful of outcomes, not a rate.** Of the +$35,730, the three best events
  made +$55,519 (one tennis match +$22,339, one film +$18,013, another match +$15,167) and the two gas days lost
  $40,740. Maker profit held to settlement is mostly who won. With 26 events the sign of the total is not
  established. The better-supported fact is in Study 1: takers buying 1-10¢ long shots lose 2.2¢ a contract
  (t = −4.5 over 939 events), of which only 0.3¢ is the fee.
- **The 0.99 "carry" on the shipping series is a tail-risk sale.** "Above 5" transit calls is offered at 0.99
  while the 17 strike trades near 0.55-0.60, so the weekly count is currently low and moving. A 0.99 purchase
  nets 0.93¢ a contract after the fee and loses 99¢ if the count collapses or the source reports differently;
  one loss cancels 106 wins, and nine weeks of history cannot show a loss rate under 0.9%. It is not an alert.

## 3. Cached Data Files Fetched (Outside Repository)

No bulk CSV files were downloaded. All data below consists of paginated public JSON API responses cached in `C:\Users\Ryanp\Projects\research-ideas-data\gemini\` (**17,772,945 bytes / 17.8 MB total**, well under the 2 GB cap):

| File | Primary public source endpoint(s) | Bytes |
|---|---|---:|
| `calibration/KXHIGHNY.json`, `KXHIGHCHI.json`, `KXHIGHMIA.json` | `api.elections.kalshi.com/trade-api/v2/series/*`, `/markets`, `/markets/candlesticks` | 1,301,216 |
| `calibration/KXINXU.json`, `KXAAAGASD.json`, `KXGOLDD.json`, `KXRT.json` | Same Kalshi public endpoints | 4,413,439 |
| `calibration/KXNBAGAME.json`, `KXNHLGAME.json`, `KXNFLGAME.json`, `KXNCAAMBGAME.json`, `KXITFMATCH.json` | Same Kalshi public endpoints | 6,766,229 |
| `mve-combos.json` | Kalshi `/markets?mve_filter=only`, `/markets/orderbooks`, `/series/*` | 2,963,874 |
| `carry-deep.json` | Kalshi `/markets`, `/markets/candlesticks`, `/historical/markets`, `/historical/markets/*/candlesticks` | 1,742,397 |
| `mentions-and-fees.json` | Kalshi `/series` (all 17,408 series), `/markets`, `/markets/candlesticks` | 381,659 |
| `maker-tape.json` | Kalshi `/markets/trades` (144 markets, 115,516 trades) | 131,375 |
| `decided-live.json` | `api.weather.gov/stations/*/observations`, Kalshi `/markets` & `/markets/orderbooks`, `gateway.polymarket.us/v1/markets/*/book` | 72,756 |

---

## 4. What I Could Not Verify

- **Queue priority and realistic passive fill rates for a new maker** on Kalshi `quadratic` series (Study 6). Public trade tapes aggregate all passive fills; only an authenticated live quote/fill test (excluded by read-only rules) or full L3 order-by-order event feed (not publicly exposed) can separate incumbent HFT fills from a new entrant's fills.
- **Direct CFTC filing text of Kalshi's MVE Combo void-leg rule.** Individual MVE contracts returned empty `rules_primary`; the product settlement rule ($\prod V_i$) came from secondary rulebook summaries.
- **Polymarket US combination/parlay quotes and non-crypto trade-tape calibration.** Polymarket US's public REST `/v1/events` did not populate `combos` despite 4,111 `comboEnabled` markets, and `/v1/combos` returned 404. Streaming the 650 MB/day Polymarket US time-and-sales CSV for non-crypto sports/politics calibration (Idea #12) was deferred in favor of deeper Kalshi multi-series, MVE, and maker-tape tests.
- **True tail loss rate on IMF PortWatch shipping and Carbon Arc alternative-data $0.99 markets.** Only 9 calendar weeks (shipping) and 1–2 months (Carbon Arc) have settled since launch; verifying whether the +1.60¢ point estimate survives geopolitical shocks or Carbon Arc data revisions requires at least 6–12 months of history.
- **Kalshi's authenticated real-time WebSocket / RFQ streams and Polymarket US's authenticated non-cached book.** Ground rules restricted all work to unauthenticated public GET endpoints.

---

## 5. What I Would Test Next

1. **Order-book queue & short-horizon markout study on zero-maker-fee `KXITFMATCH` and `KXHIGHNY` (Study 6 follow-up):** Record live Kalshi order-book snapshots every 1–2 seconds alongside public `GET /markets/trades` during live ITF tennis matches and daytime weather hours, focusing exclusively on **posting passive asks on `0.01–0.25` longshots** (never passively offering `0.75–0.99` where Study 6 proved snipers run over makers). Measure 30 s, 5 min, and settlement markouts conditioned on book depth ahead of a hypothetical new resting order.
2. **Track the 7 alternative-data $0.99 carry series forward (`KXHORMUZWEEKLY`, `KXSUEZWEEKLY`, `KXPANAMAWEEKLY`, `KXBABELMANDEBWEEKLY`, `KXUBERAPP`, `KXLYFTAPP`, `KXSTREAMARRAY`) and compare live quotes against public IMF PortWatch daily counts and Carbon Arc prisms:** Verify why a single LP posts 250k–365k contracts at $0.99 (tick-floor rent / LP incentives vs hidden data-revision risk) and collect 25+ additional weeks before sizing any capital.
3. **Stream Polymarket US non-crypto time-and-sales CSVs (`manifest.json`) for 14–30 trade dates:** Test whether Polymarket US's 11% retail app fee tier creates a measurable favorite-longshot or wide-spread maker opportunity in US sports/politics under the 0% maker fee (and compare against Kalshi `KXNBAGAME`/`KXNFLGAME` where Kalshi charges a 1.75% maker fee).
4. **Opening-hour drift test (Idea #11):** Pull 1-minute candles for the first 3 hours after `open_time` on `KXHIGHNY`/`KXHIGHCHI`/`KXAAAGASD` and compare opening prices against prior-day settlement and NOAA MOS / AAA benchmarks to test whether passive limit orders placed at market open earn excess markout.

---

## 6. Verification

- `npm run typecheck` in `research/`: **passed** (0 errors).
- `npm test` in `research/`: **passed** (117/117 tests across 9 suites, including 4 new unit tests in [`src/ideas-gemini/stats.test.ts`](../src/ideas-gemini/stats.test.ts)).
- No existing files in the repository were modified; all new files live in `research/reports/ideas-gemini.md`, `research/scripts/ideas-gemini/`, and `research/src/ideas-gemini/`.

