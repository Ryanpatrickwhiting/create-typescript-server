# Pre-declared rules: three tests of resting-order strategies (written 2026-12-08, before any outcome data)

Every taker rule tested so far lost to fees and spread. These three tests ask whether the other side of the trade,
the resting order, makes money. The rules below were fixed before any trade tape, settlement or fill was pulled for
them. Anything computed outside these rules is labelled post hoc in the reports.

Common to all three: public unauthenticated endpoints only, `User-Agent: research-readonly/1.0`, at least 1,000 ms
between requests per job, 6 s pause on HTTP 429, no orders, no accounts. The live database is opened read-only.

## Test L: Kalshi's liquidity rewards against what resting orders lose to takers

Kalshi's Liquidity Incentive Program (help page dated 2026-11-04; listing at `/incentive_programs`) pays a fixed
pool per market per period, split by each account's share of the first 1,000 resting contracts on each side
(`target_size_fp` 1000, `discount_factor_bps` 5000: orders below the reference price count 0.5 per tick). A snapshot
counts only when both sides hold 1,000 contracts. An account holding share s of the qualifying depth on both sides
earns s × pool and, to a first approximation, takes share s of the taker flow. So the aggregate question is whether
the pool is larger than what all resting orders together lose to takers.

- **Sample:** programs listed with `status=paid_out`, `incentive_type=liquidity`, whose period ended between
  2026-11-24 00:00 UTC and 2026-12-08 00:00 UTC (or the whole `paid_out` listing if it reaches back less far).
  If more than 2,000 distinct markets, keep the 2,000 with the lowest SHA-1 of the market ticker.
- **Unit:** one market-period. Events (`event_ticker`) are the clusters.
- **Trades:** every public trade in the market with `created_time` inside the period.
- **Maker trading result:** minus the takers' gross result. Each trade is marked at the market's settlement value
  if it has settled when scored, otherwise at the midpoint of the best bid and ask at scoring time (last price if
  either side is empty). No maker fee is charged unless the series' `fee_type` has maker fees, in which case
  0.0175·p·(1−p) per contract.
- **Reward:** `period_reward / 10000` dollars, the full pool (an upper bound: excluded snapshots reduce it, and the
  listing does not say by how much; `paid_out=true` only says a payment run happened).
- **Statistic:** total = reward + maker trading result, summed per event. `retention` = Σ total / Σ reward.
- **Pass:** at least 100 events, retention ≥ 0.5, and t ≥ 2.5 for the mean per-event total.
  **Fail** otherwise. A pass says rewards exceed adverse selection for makers as a group; it does not say a
  newcomer's share, which Test L2 measures.
- **Pre-declared secondary cuts:** by `incentive_description` (`series_lip`, `new_event`); by tercile of contracts
  traded in the period; by series for series with at least 20 events.

### Test L2: what a newcomer's share would be (snapshot, descriptive)

One pass over every active program's order book. For each market: whether both sides hold 1,000 contracts, the
reference price per side (first level where cumulative size reaches 200), each side's total raw score, and the share
a newcomer would hold by adding 250 contracts at the reference price on both sides. Reported as reward dollars per
day and per dollar of collateral (250 × bid price + 250 × (1 − ask price)). No pass rule: it sizes the opportunity
that Test L either supports or does not.

## Test M: rest on one venue, hedge on the other (Kalshi and Polymarket US)

The two US venues quote the same contracts on the same 1-cent grid and never crossed for a taker on both legs.
A resting order pays no spread on its own leg.

- **Sample:** catalog pairs with both a Kalshi and a Polymarket US book in the stored snapshots, not rated
  `materially_different`, from 2026-12-03 18:51:53 UTC (when Polymarket US snapshots began carrying the quote's own
  time) to 2026-12-08 23:59:59 UTC. Out-of-sample re-run on Dec 9–10 afterwards with nothing changed.
- **Strategy A (rest on Kalshi, hedge on Polymarket US):** at each snapshot, for each pair and each side (YES, NO),
  if `edge = hedge bid on Polymarket US for the same side − Kalshi best bid for that side − Polymarket US taker fee
  − Kalshi maker fee (if the series has one) ≥ 0.005`, a hypothetical order joins Kalshi's best bid for
  `min(100, size at the Polymarket US hedge bid)` contracts, behind everything displayed at that price. It stays
  while the condition holds at each later snapshot at the same price; otherwise it is cancelled and loses its place.
- **Fill:** from Kalshi's public tape. Trades at the order's price by takers hitting that side count against the
  queue ahead (displayed size at joining); the order fills only with volume beyond it. A trade through the price
  fills it completely.
- **Hedge:** sell on Polymarket US at the first snapshot whose quote time is at least 2 s after the fill, walking
  the displayed bids, at whatever price is there, even at a loss. Fills with no such snapshot within 120 s are hedged
  at the next one and counted separately.
- **Strategy B:** the mirror (rest on Polymarket US, fill from its public tape, hedge as a taker on Kalshi with fee
  0.07·p·(1−p), rounded up to the cent per order).
- **Fees:** Polymarket US taker 0.0695·p·(1−p) (primary). The 70% rebate that ends 2026-12-31 is a secondary run.
- **Result per fill:** `hedge price − entry price − fees` per contract, both legs held to settlement.
- **Pass:** under the primary fee, A and B together have at least 30 fills on at least 5 pairs and 3 calendar days,
  total net ≥ $20, mean net ≥ 0.3 cents per contract, and a positive net on at least two thirds of the days with
  fills. **Fail** otherwise, including when there are too few fills.

## Test S: who profits from long shots, at scale, on a discovery and a confirmation period

A first look (26 events) had resting orders earning 1.3 cents a contract when takers bought at 1–15 cents.

- **Universe:** Kalshi series with `fee_type` `quadratic` (no maker fee), category not Crypto. Take the 40 series
  with the most settled events closing between 2026-09-01 and 2026-12-05 (counted from listings, before any tape).
- **Events:** per series and period, at most 60 events, those with the lowest SHA-1 of the event ticker.
  **Discovery:** events closing 2026-09-01 to 2026-10-31. **Confirmation:** 2026-11-01 to 2026-12-05.
- **Trades:** each market's public tape, at most 20,000 trades per market (newest first); truncated markets flagged.
- **Cell:** series × band of the price the taker paid for the taker's own side: 1–5, 6–15, 16–35, 36–64, 65–84,
  85–94, 95–99 cents. Maker result per contract = taker's price − (1 if the taker's side won, else 0).
- **Selected in discovery:** a cell with at least 20 events, at least 5,000 contracts, contract-weighted maker mean
  ≥ 1.0 cent, and event-clustered t ≥ 2.0.
- **Pass:** on the confirmation period, pooled over the selected cells, maker mean ≥ 1.0 cent a contract with
  event-clustered t ≥ 2.5, and at least half of the selected cells individually positive. **Fail** otherwise,
  including when no cell is selected.
- **Pre-declared secondary:** all series pooled, bands 1–5 and 6–15, each period; trades of 500 contracts or more
  against smaller ones (large trades reach the orders at the back of the queue).
- A pass shows where resting orders are paid as a group. A newcomer's fills depend on queue position, which the
  tape does not show; the forward recorder in `src/maker/` measures that.

## Test L3: a newcomer's rewards and fills, measured forward (added 2026-12-08, before any book was recorded)

Kalshi's filing of 2026-07-15 with the CFTC, and the amendment filed 2026-10-14, give the scoring procedure exactly:
walk down from the best bid adding every order at each price until the cumulative size reaches the target; the
reference price is the first level where it reaches a fifth of the target; an order scores `0.5^ticks below the
reference × size`; scores are normalized per side. So a newcomer's share can be computed from a recorded book, and
its fills from the public tape. The recorder (`src/lip/recorder.ts`) stores the books; nothing below may change
once it starts.

- **Sample:** at each hourly refresh of the active program listing, the 400 markets with a program running whose
  tickers have the lowest SHA-1. Books every 5 minutes.
- **The hypothetical newcomer:** after each snapshot, 250 contracts rest on each side at that side's reference
  price until the next snapshot, then are re-placed at the new reference price. An order that stays at the same
  price keeps its place in the queue; one that moves goes to the back. A side that already holds 500 contracts of
  net inventory in that market is not quoted. An interval longer than 10 minutes is a gap: no order, no reward.
- **Reward per interval:** `pool per day × (share on the YES side + share on the NO side) / 2 × interval / 1 day`,
  with the shares computed on the recorded book plus the newcomer's orders, and zero unless both sides reach the
  target with them. Payments below $1.00 per market-period are counted as zero, as the program pays nothing below it.
- **Fills:** from Kalshi's public tape inside the interval. Takers hitting the order's side at its price count first
  against the size displayed at that price when the order joined (cancellations ahead are ignored, which is
  conservative); the order fills with the volume beyond that. A trade through the price fills it completely.
- **Result of a fill:** marked at settlement if the market has settled when scored, otherwise at the midpoint of
  the last recorded book. Maker fee 0.0175·p·(1−p) where the series charges one.
- **Unit:** event-day (all sampled markets of one event on one UTC day), clustered by event.
- **Collateral:** time-average of `250 × (YES reference price + NO reference price)` plus the cost of inventory held.
- **Pass:** at least 5 days recorded, at least 100 events, mean result per event-day above zero with event-clustered
  t ≥ 2.5, and total result at least 0.1% per day of average collateral. **Fail** otherwise.
- **Pre-declared cuts:** by the market's 24-hour volume at the first snapshot of the day (0; 1 to 1,000; above
  1,000); by whether either reference price is 85 cents or more.

## Test L replication (added 2026-12-09 about 00:05 UTC, after Test L was scored and before any replication tape was pulled)

Test L narrowly failed its primary rule (retention 0.47 against 0.5, t 2.26 against 2.5, 922 events). A post hoc cut
that uses only information available in advance looked strong: market-days whose previous UTC day had no trade at
all (retention 0.65, t 6.0, 868 events). A second post hoc cut, by time to the listed close, turned out to use a
field that is rewritten when a market closes early; with the unrewritten expected expiration it showed nothing
reliable and is dropped. The replication tests the first cut on markets that Test L did not use.

- **Sample:** the same listing and window as Test L; the markets ranked 2,001 to 4,000 by SHA-1 of the ticker.
- **Scoring:** identical to Test L. Unit for the cut: market-day (UTC), reward prorated by the overlap of each
  program period with the day, trades of that day inside a program period, clustered by event.
- **Rule R1 (the primary statistic again):** at least 100 events, retention ≥ 0.5, t ≥ 2.5.
- **Rule R2 (quiet the day before):** over market-days whose previous UTC day is covered by a program period of
  the same market and had zero contracts traded: at least 100 events, retention ≥ 0.5, t ≥ 2.5.
- Each rule passes or fails on its own. Nothing else from the replication counts as a finding.

### Amendments after the independent review (2026-12-09 about 00:25 UTC; no replication tape scored and no forward book read yet)

The review ([`review-liquidity-rewards.md`](review-liquidity-rewards.md)) found faults in the code, not in the Test L
verdict. The fixes below are fixed here before any of the affected data is scored.

- **Scoring (Test L and the replication):** finalized markets are marked at `settlement_value_dollars` when the
  result is not yes or no; a market with no trade in its periods needs no mark and is kept. Test L is reported both
  as first scored and with this correction.
- **Rule R2:** the previous UTC day must be covered *in full* by the same market's program periods, since the tape
  is only pulled from the first period's start (the first version counted a partly covered day as quiet).
- **Event-disjoint versions (R1d, R2d):** the replication shares events with Test L (same event, different market).
  R1d and R2d apply R1 and R2 to the replication's markets whose event has no market in the Test L sample. They are
  the cleaner test and are reported beside R1 and R2; each passes or fails on its own.
- **Test L3 clarifications:** inventory is net (YES held minus NO held); the YES side is not quoted at +500 or
  more, the NO side at −500 or less. At each snapshot the order is topped back up to 250, the added part behind the
  displayed size. Reward accrues on the size still resting at the end of each interval. A program period pays only
  if the amount actually accrued in the recorded part of it is at least $1.00, rounded down to the cent. Collateral
  is time-weighted, and inventory cost counts from the fill onwards. Only markets on the plain 1-cent grid are
  scored (the recorder stores whole cents). The five-day minimum is measured on recorded coverage. The statistic is
  the mean of event-day results with standard errors clustered by event.

## Test R3: the quiet-day reward rule on an earlier fortnight (added 2026-12-09 00:47 UTC, before any of its data was pulled)

R2 passed on the replication (kept 0.72, t 6.23) and narrowly failed on the events not shared with Test L (0.46,
t 2.42, 192 events). An earlier window has no overlap in time with either sample and settles which it is.

- **Sample:** `paid_out` liquidity programs whose period ended in [2026-11-10, 2026-11-24) UTC; the 2,000 markets
  with the lowest SHA-1 of the ticker among those not in the Test L or replication samples.
- **Scoring:** the code as committed at this point (`scripts/lip/score.ts`, `posthoc.ts`), nothing changed.
- **Rule R3:** market-days whose previous UTC day was covered in full by the same market's program periods and had
  no trades: at least 100 events, share of reward kept ≥ 0.5, event-level t ≥ 2.5.
- **Rule R3d:** the same on markets whose event is in neither earlier sample. Reported beside R3; each passes or
  fails on its own.
- The all-markets line is reported for description only; it has failed twice and is not re-tested.

## Test M2: rest on one US venue, hedge on the other, in sports game markets (added 2026-12-09 00:47 UTC)

Test M earned $17.49 against a $20 bar on 27 macro pairs with little flow, and $9.75 when a fill is capped at the
size of the print. Game markets trade far more on both venues. Rules as Test M except where stated:

- **Pairs:** Kalshi and Polymarket US markets on the same game with the same settlement terms (same teams, same
  date, same treatment of overtime, draws and cancellations, checked from each venue's published rules). A pair
  whose terms cannot be shown to match is left out. The pair list is fixed before recording starts and extended
  only by the same matching code for games listed later.
- **Recording:** both books for every pair at one fixed cadence, read-only, public endpoints.
- **Quote rule, order size, hedge, fees:** as Test M (rest when the other venue's bid locks ≥ 0.5c after fees,
  order min(100, hedge size), hedge at the first snapshot at least 2 s after the fill, both fee scenarios).
- **Fills (changed, and fixed here):** back of the queue from the public tape; a trade through the price fills the
  order only up to the size of that print. The Test M rule (fills completely) is reported as a labelled secondary.
  Strategy B (resting on Polymarket US) is scored only if its tape gives the taker side; otherwise it is left out.
- **Sample:** the first 72 hours of recording after the recorder starts, whatever they show.
- **Pass:** ≥ 30 fills, ≥ 10 games, ≥ 3 UTC days, net ≥ $20, mean ≥ 0.3c per contract, positive on at least two
  thirds of days, and no single game more than half of the net. **Fail** otherwise.

## Test R4: quiet rewarded markets a long way from expiration (added 2026-12-09 01:35 UTC, before any of its data was pulled)

R3 failed: the quiet-day rule kept 0.28. Looking afterwards at where the quiet-day losses sit (exploratory, on all
three samples, so not evidence), they are in markets close to their expected expiration; quiet market-days with
more than 30 days to run kept 0.86 in the Test L sample, 0.76 on the replication's unseen events and 0.85 on R3's
unseen events. The expected expiration field was checked against 74 markets that closed more than ten days before
the date in their ticker: none had it moved to the actual close, so the split does not use hindsight in that way.
A rule found by looking needs data it has not seen:

- **Sample:** `paid_out` liquidity programs whose period ended in [2026-10-27, 2026-11-10) UTC; the 2,000 markets
  with the lowest SHA-1 of the ticker among those in none of the three earlier samples.
- **Scoring:** `scripts/lip/score.ts` and `posthoc.ts` as committed with this text.
- **Rule R4 (primary):** market-days whose previous UTC day was covered in full by the market's program periods and
  had no trades, and whose start is more than 30 days before the market's expected expiration time, restricted to
  events in none of the three earlier samples: at least 100 events, share of reward kept ≥ 0.5, event-level
  t ≥ 2.5. **Fail** otherwise.
- The same line without the event restriction, and the complementary line (quiet, 30 days or less), are reported
  beside it for description.
- **Forward version (added to Test L3 as a secondary, before any forward book is scored):** event-days of markets
  whose 24-hour volume was zero at the day's first snapshot and whose expected expiration, as archived by the
  recorder at that time, was more than 30 days away. Same pass bars as L3.

## Test M2: outcome (2026-12-09)

Codex built the matcher, recorder and scorer. No pair passes the matching rule as written: every candidate has an
exceptional outcome (cancellation, postponement, walkover) that each venue settles at its own fair price, so equal
settlement terms cannot be shown. Test M2 is therefore **not run**. Polymarket US's public book was 14 to 24
seconds old on receipt and its public tape runs hours behind without the taker side, so a two-second hedge could
not have been established from public data in any case. See [`sports-maker-feasibility.md`](sports-maker-feasibility.md).

## Tests L3x and L5: a wider forward sample and a $10,000 portfolio (added 2026-12-09, before any forward book is scored)

The snapshot of 2026-12-08 23:06 UTC implies that the highest-yield quiet, far-dated rewarded markets would pay a
newcomer about $359 a day on $10,000 of resting orders before fills (63 markets), because in those markets few
resting orders score fully. One snapshot's arithmetic is not a result. The forward recorder is widened from 400 to
1,600 markets (lowest SHA-1, so the 400 of Test L3 are among them) to measure it. Nothing recorded so far has been
scored; the pipeline check printed coverage counts only.

- **Test L3** is unchanged and is scored on its 400 markets (`--sample 400`).
- **Test L3x:** the same rules and cuts on the 1,600 markets, from the time the wider recording starts. Reported as
  an extension; same pass bars.
- **Test L5 (portfolio), on the 1,600:** each UTC day, among markets whose 24-hour volume was zero at the day's
  first snapshot and whose archived expected expiration was more than 30 days away, rank by the yield the day's
  first interval implies (pool per day × the newcomer's score ÷ collateral resting) and take markets in that order
  while they fit in $10,000 of collateral. Hold each for the day under the Test L3 rules (250 contracts a side at
  the reference price, fills from the tape, top-ups, the $1 minimum per program period, marks at settlement or the
  last recorded midpoint). **Pass:** at least 5 days of coverage and 5 portfolio days, total result above zero,
  at least four fifths of days positive, and a mean of at least $50 a day (0.5% of $10,000). **Fail** otherwise.
  The implied figure at the start of each day is reported beside what was realized.
- Not modelled, and stated with any result: other participants reacting to the newcomer's orders, changes Kalshi
  makes to pools or eligibility, and the program's scheduled end on January 1, 2027.

## Test G: Gemini Predictions' liquidity rewards, measured forward (added 2026-12-09 about 02:20 UTC, before any book was recorded)

Gemini's survey ([`maker-incentives-survey.md`](maker-incentives-survey.md)) found that Gemini Predictions pays
daily pools to two-sided resting quotes under a filed rule (CFTC filing of 2026-10-26, in force 2026-11-10 to
2027-10-31), publishes each event's pool and its number of qualifying makers, and publishes order books and a
trade tape that gives the taker side. That is enough to follow a hypothetical newcomer as in Test L3.

- **Scoring of rewards:** exactly as the filing and Gemini's public documentation state (one snapshot a minute;
  only two-sided quotes of at least the minimum size with the maker's own spread within the maximum; score
  `size / max(|price − midpoint|, floor)^exponent`; each minute's share of the event's daily pool split by score;
  nothing below the daily minimum payout). Parameters are read from the public configuration endpoint. Where the
  rule is silent or the book cannot show something (which resting orders belong to qualifying two-sided makers),
  the reading that pays the newcomer less is used: every displayed order within the maximum spread counts as a
  competitor.
- **Sample:** every contract of every event the public rewards endpoint lists with a pool, in order of pool size
  (largest first, then ticker), as many as one sweep a minute allows at one request per 1.2 seconds; the list is
  refreshed every five minutes. Books once a minute; gaps over three minutes are gaps.
- **The newcomer:** the minimum size (100 contracts) on each side, joining the best bid and the best offer as
  they stand at each snapshot, without improving them, and only when that makes a spread within the maximum. Held
  to the next snapshot, then re-placed. A side is not quoted while net inventory in that contract is 300 or more
  against it; with one side missing the snapshot scores nothing.
- **Fills:** from the public tape inside the interval; at the order's price behind the size displayed when it
  joined; a trade through the price fills it only up to the size of that print.
- **Result:** fills marked at settlement, or at the last recorded midpoint if unsettled when scored; fees and the
  maker rebate as in Gemini's published schedule, reported with and without the rebate; plus the reward.
- **Unit:** one series on one UTC day.
- **Pass (without the rebate):** at least 5 days recorded, at least 30 series-days, total above zero, mean per
  series-day above zero with t ≥ 2.5, positive on at least two thirds of days, no single series more than half of
  the total, and at least 0.1% a day on average collateral. **Fail** otherwise.
- **Pre-declared cuts:** by series; by event length (an hour or less; longer); by the published number of
  qualifying makers at the start of the interval (0 to 1; 2 to 4; 5 or more).
