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

## Test F: favourites in live esports map markets, at quoted prices (declared 2026-12-09, committed 04:33 UTC)

**Where it comes from (exploratory).** Test S failed, but in its tape the two esports map series showed the side
priced as the favourite to be the better side to hold in most cells: in `KXCS2MAP`, takers paying 85 to 94 cents
gained 8.5c and 8.1c a contract in the two periods, and in `KXDOTA2MAP` 6.5c in the second. I chose this pattern
after seeing it, and tape averages are weighted to the moments when better-informed traders chose to trade, so
they do not show what someone without a faster feed would get. This test asks that question on events not seen
before, at quoted prices, with a one-minute delay.

**What I have looked at before writing this.** The Test S sample (60 events per series and period). The series
records of `KXCS2MAP` and `KXDOTA2MAP` (fee type quadratic, multiplier 1). The market record and one-minute price
history of two markets that are in the Test S sample (`KXDOTA2MAP-26DEC020930FRO1WIN-1-1WIN`,
`KXCS2MAP-26OCT0410001WING2-1-1WIN`), to learn the format: each minute has the opening, high, low and closing
best bid and best ask; minutes are missing when the quote did not change (true across all 192 gaps in the two).
No price history or result of any event outside the Test S sample.

**Universe.** Series `KXCS2MAP` and `KXDOTA2MAP`. Events whose markets closed from 2026-11-01 00:00 UTC to
2026-12-08 00:00 UTC, settled yes or no, on the 1-cent price grid, and **not** in `sample.json` of Test S. In each
series the events are ordered by the SHA-1 of the event ticker and the first 500 are taken (all, if fewer).
An event is dropped, and counted, if its scheduled start cannot be read from the ticker or disagrees with the
time in the market's rules text.

**Minute series.** For each market, the one-minute price history from open to close. A missing minute carries the
previous minute's closing bid and ask, and that carried ask also counts as its high. Only minutes at or after the
scheduled start of the match (from the event ticker, New York time) are used in the primary test.

**Signal.** A minute `t` in which the closing yes ask is from 0.85 to 0.94, the closing yes bid is above zero and
the closing bid is within 5 cents of the closing ask.

**Entry.** Buy one yes contract at the **highest** yes ask of minute `t+1`, if that is 0.96 or less. If it is
higher, or the market has no minute `t+1` before its close, there is no trade and the market waits for its next
signal. One entry per market, the first. Hold to settlement.

**Cost.** Taker fee of `0.07 × p × (1 − p)` per contract, charged as on an order of 100 contracts and rounded up to
the cent on that order. Result per contract = settlement (1 or 0) − entry price − fee.

**Statistic.** One observation per entry. The t-statistic is clustered by match (the event ticker without its
map number).

**Pass rule.** At least 300 entries in at least 120 matches; mean result at least +1.0c a contract; t at least 2.5;
and a mean above zero in each of the two series separately. If the market is fairly priced the expected result is
about minus half the spread minus the fee, roughly −1.5c to −2.5c.

**Reported but not deciding.** (1) The same rule with the signal band 0.65 to 0.84 and an entry cap of 0.86.
(2) Entry at the closing ask of minute `t` itself, to show how much of any result is quote staleness.
(3) Signals that also had at least 500 contracts traded in minute `t` with the price closing above its open.
(4) By series, by map number, and by entry price (0.85 to 0.89, 0.90 to 0.96). (5) Signals before the scheduled
start.

**Limits known in advance.** Price history has no sizes, so a pass says nothing about how many contracts were
available; that would need recorded books. A pass on November events is a reason for a forward test, not a
result. Nothing here is an instruction to trade.

## Test P: is there a margin in being short Kalshi's combination (parlay) markets? (declared 2026-12-09)

**Where it comes from.** Sportsbooks keep a large margin on parlays. Kalshi's combination markets (tickers starting
`KXMVE`) are priced by members answering requests for a price, and Codex's feasibility study
([`parlay-feasibility.md`](parlay-feasibility.md)) found that rule 5.3(b) lets any member answer, that the public
tape carries these trades, and that the product is very large. The study was barred from looking at any outcome
and reports none.

**What I have looked at before writing this.** Codex's feasibility report and its request ledger: counts of trades,
contracts and premium on three dates, four market records with their settlement values removed, fee types, rule
text. No settlement of any combination, and no trade joined to a result.

**Hypothesis.** The buyer of a combination overpays: summed over traded contracts, the yes price paid exceeds what
the combination pays out, by more than the fee a seller would pay.

**Sample of trades.** Every UTC day from 2026-10-10 to 2026-12-05 (57 days; all after the archive boundary of
October 9). Each day is cut into four six-hour blocks; in each block the 1,080 non-overlapping 20-second windows
are ranked by SHA-256 with the fixed seed `test-p-v1` and the first is taken, so four windows a day. For each
window the public tape is read to the end of its cursor and every `KXMVE` trade inside it is kept. The window
list is written to disk before any request.

**Markets.** For each distinct ticker, the market record. A trade is **in scope** if the market's scheduled
expiration (`expected_expiration_time`; if absent, the latest scheduled time the record gives) is before
2026-12-07 00:00 UTC. This rule is needed because a combination settles early as soon as one leg loses, so
long-dated combinations that are already settled are all losers. An in-scope trade is **scored** if its market is
finalized, using the yes settlement value in dollars (which may be between 0 and 1). In-scope trades that are not
finalized are counted with their premium; if they are more than 2% of in-scope premium the test is
**inconclusive**, not passed.

**Result per contract, for the seller of yes.** `yes price − settlement value − fee`, with the fee at the dearer
taker rate, `0.07 × p × (1 − p)`, unrounded. Premium is `contracts × yes price`. The margin on premium is the sum of
results over the sum of premium.

**Statistic.** The unit is the UTC day. Pooled margin = total result ÷ total premium, with a t-statistic from the
day totals (ratio estimate, days as clusters).

**Pass rule.** At least 45 days with scored trades; pooled net margin at least 2% of premium; t at least 2.5;
net result above zero on at least 60% of days; and net margin above zero in each half (October 10 to November 6,
November 7 to December 5). **Fail** otherwise.

**Reported but not deciding.** (1) At the lower maker fee, `0.035 × p × (1 − p)`, and before fees. (2) By the side
the tape marks as resting and as taking. (3) By collection, by number of legs, and standard against
miss-tolerant combinations. (4) By yes price: under 2c, 2 to 5c, 5 to 15c, 15 to 50c, above 50c. (5) Saturdays
and Sundays against other days. (6) The single largest day and single largest market, and the result without
them.

**Limits known in advance.** The tape shows trades that happened. It does not show the requests a newcomer would
have won, the quotes that lost, or the requests declined, and requesters choose the legs and the moment. A pass
means the sellers as a group kept a margin, not that a new seller would. Four 20-second windows a day is a thin
slice of each day; days are the unit because combinations on one day share the same games. Nothing here is an
instruction to trade.

## Test C: collecting funding on Coinbase's US perpetual-style futures (declared 2026-12-09, before any return was computed)

**Where it comes from.** Gemini's two surveys ([`markets-beyond-gemini.md`](markets-beyond-gemini.md),
[`futures-angles-gemini.md`](futures-angles-gemini.md)). Coinbase Derivatives lists futures on bitcoin and ether
that pay or charge "funding" every hour, set by how far the future trades above or below the coin. When the future
trades above, the holder of a short position is paid. Someone who is short the future and holds the same amount
of the coin has no exposure to the price and collects the funding. Coinbase does not publish past funding rates,
but the rate can be rebuilt from public one-minute prices of the future and the coin.

**What I have looked at before writing this.** Gemini's reports, including 25 hours of rebuilt funding for bitcoin
ending 21:00 UTC December 9. My own rebuild of 30 hours for bitcoin, ether and solana ending at the same time
(nine of those hours fall inside the test period): bitcoin ranged from −6% to +19% a year and averaged about 6%.
Average daily volume by month, and the number of minutes with a trade on six sample days. No return of any
holding rule has been computed by anyone.

**Hypothesis.** A slow rule that is short the future and long the coin only while funding has been high earns at
least 4 points a year more than the federal funds rate on all the cash it ties up, after costs.

**Markets and period.** `BIP-20DEC30-CDE` against `BTC-USD` and `ETP-20DEC30-CDE` against `ETH-USD`, one-minute
candles from Coinbase's public market endpoints. The test period is 2025-10-01 00:00 UTC to 2026-12-09 00:00 UTC:
434 days, 62 whole weeks. It starts in October 2025 because the futures were thin before then. The seven days
before it are used only to warm up the averages. Halves: the first 31 weeks (to 2026-05-06) and the last 31.

**Rebuilt funding.** For each hour, the sixty minutes are grouped into twenty 3-minute buckets. In a bucket, the
price of the future and of the coin is each the volume-weighted average of `(high + low + close) / 3` over the
minutes that have a candle. The bucket's premium is `(future − coin) / coin / 24`, counted only if both have a
candle. The hour's premium is the mean over its buckets; with fewer than five buckets the hour's funding repeats
the previous hour's. Otherwise `funding = 0.75 × premium + 0.25 × previous funding`, starting from zero at the
start of the warm-up. The short side receives `funding × quantity × coin price at the end of the hour` for every
hour-end after its entry and up to its exit.

**Rule (decides the test).** For each coin separately, once a day at 00:00 UTC: take the mean rebuilt funding of
the last 168 hours and multiply by 8,760 to put it on a yearly basis. Compare it with the latest effective federal
funds rate published by the New York Fed for an earlier date. If flat and the funding is at least the funds rate
plus 6 points, enter. If in a position and the funding is below the funds rate plus 1 point, exit. Entry and exit
are at the opening prices of the first minute at or after 00:01 UTC in which both the future and the coin have a
candle; if there is none by 00:30 the action waits a day. Each entry is $10,000 of the coin and the same quantity
of the future short. Anything open at the end of the period is closed there, with costs.

**Costs.** 50 basis points of the position's value for each round trip, covering both legs: 0.18% a side for the
coin at a low-fee US venue, 5 basis points a side for the future, and the spreads. These fee levels are
assumptions, not rates read from an account. The result is also reported at 14 basis points (no fee on the coin)
and at 110 basis points (Coinbase's retail rates for the coin).

**Cash tied up.** For each dollar of position: one dollar for the coin, the exchange's overnight margin for the
short future as read on December 9 (0.257 for bitcoin, 0.304 for ether), and a reserve of 0.25 for margin calls
when the price rises. So $15,070 and $15,540 for the two $10,000 positions. If the future's hourly close rises
25% above its entry price, the reserve is gone: the position is closed in the next minute, costs are charged, and
it may be entered again the next day.

**Statistic.** The unit is the week, 62 of them from October 1, 2025. A week's result is, summed over the two
coins: funding received, plus the change in value of the pair of positions (marked at hourly closes), minus costs
(half charged at entry, half at exit), minus the federal funds rate on the cash tied up for the time it was tied
up. It is divided by $30,610, the cash for both positions, whether or not a position was open. The yearly figure
is the weekly mean times 365.25 / 7; the t-statistic is from the 62 weekly figures.

**Correction for the rebuild.** From tonight I record Coinbase's published funding rate every hour. Once at least
72 hours exist, the mean gap between rebuilt and published funding, per coin, is subtracted from every hour of
rebuilt funding and the test is scored again. The corrected figure decides. If the corrected and uncorrected
results disagree on pass or fail, the verdict is **inconclusive**. Before 72 hours exist the uncorrected result is
reported as provisional.

**Pass rule.** Yearly net result at least +4.0 points over the funds rate on the cash tied up; t at least 2.0;
above zero in each half; and at least three entries across the two coins. **Fail** otherwise.

**Reported but not deciding.** (1) Always in: enter on October 1, 2025 and hold to the end. (2) Gemini's faster
rule: checked hourly, enter when the last 24 hours of funding are at least the funds rate plus 6 points, exit after
12 consecutive hours below the funds rate plus 1 point. (3) Each coin alone. (4) Mean rebuilt funding by calendar
month. (5) Share of time in a position, number of round trips, forced closes, the largest price rise while short,
and the worst week.

**Limits known in advance.** The funding is rebuilt, not published, and the exchange's reference price blends
several venues while the rebuild uses Coinbase's own; a gap of one basis point between them is worth about 3.7
points a year, which is why the correction exists. Margin rates and fees are fixed at today's levels. A pass would
describe a carry with margin-call risk in a period that included a strong market, not an arbitrage, and says
nothing certain about the next year. Nothing here is an instruction to trade.

## Test B: Bitnomial's perpetual futures pay the short side a fixed rate (declared 2026-12-09, before any price comparison)

**Where it comes from.** Gemini's futures study found, and I confirmed from Bitnomial's public funding endpoint
and rule page, that its bitcoin perpetual `BTCUR` paid the same funding in all 288 eight-hour intervals from
September 4 to December 9, 2026: 0.01% an interval, 10.95% a year, from longs to shorts. The rule explains it:
funding is a fixed 0.01% unless the order book sits more than about 4 basis points below or 6 above the index.
The rule page also says positions are settled to the index price at the end of every interval. So someone short
the perpetual and holding the coin is paid 10.95% a year, provided the index moves with the coin.

**What I have looked at before writing this.** The 288 funding rows for `BTCUR` (all 0.0001), the index value in
the first and last row, a trailing volume figure, and the rule text. I have not compared the index with the
price of bitcoin at any time, which is the one thing that decides whether the hedge works.

**Question.** From the first to the last published interval, what did a short position in the perpetual, settled
to the index as the rule says, plus the same value of the coin bought on Coinbase, return?

**Data.** Bitnomial's public funding history for `BTCUR` and `ETHUL` (interval, funding rate, index price), and
Coinbase's one-minute candles for `BTC-USD` and `ETH-USD` already being downloaded for Test C. The coin's price at
an interval boundary is the close of the last minute before it. Whether a row's index belongs to the start or the
end of its interval is settled by which alignment gives the steadier ratio of index to coin; a wrong alignment is
off by whole percents, so this is a matter of reading the file, not of choice.

**Position.** $10,000 of the coin at the first boundary and a short perpetual of the same value, held to the last
boundary. Result = funding received at every interval on the position's value at the index, plus the coin's
gain, minus the perpetual's loss as the index rises, with the perpetual's size fixed at entry.

**Costs and cash, which are assumptions.** Bitnomial has no public order book and I have not read a broker's fee
or margin schedule. Primary case: the perpetual is sold 5 basis points below the index and bought back 5 above;
fees of 8 basis points for the perpetual and 36 for the coin over the round trip; cash tied up of 1.5 times the
position (the coin, 25% margin, 25% reserve). Also reported: no costs at all, and cash of 1.25 and 1.75 times.

**Pass rule.** For each of the two coins: (1) the ratio of index to coin at every boundary stays within 25 basis
points of its first value, (2) the net result, less the federal funds rate on the cash tied up, is at least
+4.0 points a year on that cash, and (3) the result less the funds rate is above zero in at least 10 of the 13
whole weeks. With 14 weeks of one regime this can show that the published numbers add up; it cannot show the
prices were obtainable. A pass is therefore reported as "adds up on published numbers, not shown to be
executable", and the open items (a broker that carries the contract, its fees and margin, the order book) stay
open. **Fail** if any of the three does not hold for either coin.

**Reported but not deciding.** The older contract `BTCUC`, whose funding departed from 0.01% twice; the largest
rise of the index over any 8 hours and any 7 days (what the reserve has to cover); the ratio's drift from first
to last boundary.

**Limits known in advance.** One 14-week period in which the price of bitcoin fell, so the short side was never
squeezed. The exchange can change the fixed rate. Nothing here is an instruction to trade.

## Test N (pilot): do Kalshi and Novig ever cross on the same game? (declared 2026-12-09, committed 22:40 UTC, before any book was recorded)

**Where it comes from.** Gemini's survey ([`markets-beyond-gemini.md`](markets-beyond-gemini.md)) found that
Novig, a US sports exchange, publishes its order books without a key, cached for five seconds. No cross-venue
test in this project has used it. A historical test is not possible (settled results need a key), so this is a
forward recording of one evening.

**What I have looked at before writing this.** The survey's probe of eight games before they started (the two
venues' midpoints agreed to a quarter of a cent, no cross), Novig's fee page, and one page of its market list.
No in-game book on either venue.

**Markets.** Game-winner markets with exactly two outcomes that are open on both venues for games starting
between 2026-12-09 23:00 UTC and 2026-12-10 04:00 UTC in the NBA, the NHL and men's college basketball, plus any
other league where the pairing is certain. Pairs are made from the teams and the start time and written to disk
before any book is read. A pair is dropped if the two venues' rules on overtime or the winner differ.

**Recording.** For at most three hours, sweep the paired markets on both venues in turn, one request at a time,
at least 1.2 seconds apart on each host, keeping every level of depth returned, the market's status (before the
game or live) and Novig's sequence number.

**A lock.** Buying one team on one venue and the other team on the other for less than $1.00 a pair after both
venues' taker fees: Kalshi's `0.07 × p × (1 − p)` rounded up to the cent on the order, Novig's `0.03` before the
game or `0.06` live as the market's own fee field says. Size is the largest for which the next contract still
adds profit, walking both books. When a sweep shows a lock, both books are read again between 6 and 20 seconds
later; **only the prices and sizes at that second reading count**, and Novig's sequence number must have changed
or its book must be unchanged at a fresh read.

**Reading the result.** The unit is the game. This is one evening, so it cannot pass anything; it decides
whether a longer recording is worth asking for. **Signal** if at least three games each show a confirmed lock
worth $5 or more, or any game shows one worth $20 or more (the project's alert level; these settle within a
day, so the yearly-rate condition is met). **No signal** otherwise.

**Reported but not deciding.** Per game, the smallest cost of a pair before and after fees; the share of sweeps
with a cross before fees; before the game against live; locks seen once and gone at the second reading; how often
Novig's book was stale; depth at the best prices.

**Limits known in advance.** A book cached for five seconds cannot prove an order would have filled, and the
people quoting both venues read them faster. Novig settles a cancelled game at fair value while Kalshi has its
own rule, so a "lock" is not free of risk if a game is called off. One evening. Nothing here is an instruction
to trade.

### Test N diagnostic (declared 2026-12-10, committed 02:03 UTC, after the pilot's three hours ended and before the diagnostic's first reading at 02:04 UTC)

The pilot's recorder read one of Kalshi's two tickers for each game (the YES and NO of one team's market). A
team can also be bought through the other team's market, and a spot check of 150 side comparisons at 01:58 to
02:03 UTC found that route cheaper in 23 (by one cent in 18, by two to four cents in 5). The pilot's verdict is
scored on what it recorded; this diagnostic measures what it missed and decides nothing.

**What is recorded.** The paired games from the pilot's `pairs.json` that are still open on Novig, from now
until 04:45 UTC at the latest: Novig's book and both Kalshi tickers each sweep, at least 1.25 seconds apart on
each host, at most 3,000 Novig and 6,000 Kalshi requests. The same lock, fee and confirmation rules as the
pilot, with two changes forced by the second ticker: a team's Kalshi price is the cheaper of the two routes
level by level, and Kalshi's fee is rounded up to the cent on each ticker's order. Novig's fee is 0.03 before
the scheduled start and 0.06 from the scheduled start onward. The games left are the late ones of one evening,
mostly already under way, so the count cannot be compared with the pilot's 58 games.

**Reading.** Reported next to the pilot as a diagnostic: confirmed locks by game with their dollar size, and how
many would have been seen with one ticker. It cannot turn the pilot into a signal; if it shows confirmed locks
at the pilot's signal level, the recommendation is a fresh pilot, declared in advance, that reads both tickers.

## Test K: Kalshi's perpetual futures, hedged, with the interest Kalshi pays on the funds behind them (declared 2026-12-10, before any Kalshi funding rate or mark price was looked at)

**Where it comes from.** Gemini's survey of venue promotions ([`promotions-survey-gemini.md`](promotions-survey-gemini.md))
reported that Kalshi now lists perpetual futures and pays 7% a year on the funds behind open positions. I read
Kalshi's own pages: 150 perpetual markets (stocks, crypto, metals, currencies, energy, indices), about $122 million of
open interest and $3.1 billion traded in 24 hours on December 10. The rules that matter:

- Funding is paid every 8 hours on bitcoin and other crypto (daily on the rest). A positive rate is paid by longs
  to shorts. The rate is the period's average premium of the future over the index, **set to zero when it is under
  0.01% in absolute value**, and capped at 2% per period.
- Cash in the perpetuals account earns 3.50% a year. Funds behind open positions earn 7% on days the account holds
  a position in a qualifying market (bitcoin, ether, solana, HYPE, gold, silver, US Large Cap, Tech 100), provided
  open interest is at least 1.5 times those funds. The 7% covers $100 million of funds across all users (scaled
  down pro rata above that) and ends when $7 million has been paid out.
- Bitnomial's perpetuals pay shorts a fixed 0.01% every 8 hours (Test B), which is exactly Kalshi's zero threshold.

**Who would pay.** Kalshi's promotion budget (the 7%), Bitnomial's longs (the fixed rate), and Kalshi's longs
whenever its future trades above the index. **Prize, before looking:** on $25,000 of cash, 4 points a year over the
funds rate is $1,000 a year; the structures below would need 8 to 10 points to be worth the two-venue margin risk.

**What I have looked at before writing this.** The list of Kalshi's perpetual markets with open interest and
volume; the funding history's shape only (which tickers, how many rows, first and last time: bitcoin, ether, solana
and XRP have about 570 rows from 2026-06-03 20:00 UTC); the help pages on funding, margin, fees and interest; the
risk parameters. Tests B and C and their results (Bitnomial paid 0.01% in every interval and its index follows the
coin to a few basis points; Coinbase's funding ran 4% to 8% a year). **I have not seen any Kalshi funding rate or
mark price**: the probe (`scripts/kalshi-perps/probe.mjs`) prints row counts and times and stores neither.

**Data.** Kalshi's public funding history (`/margin/funding_rates/historical`) for `KXBTCPERP` and `KXETHPERP`:
funding time, rate, mark price. Bitnomial's public funding history for `BTCUR` and `ETHUL` (rate and index),
refreshed to today. Coinbase one-minute candles for `BTC-USD` and `ETH-USD` (the coin's price at a funding time is
the close of the last minute before it). The effective federal funds rate from the New York Fed.

**Two structures, each scored for bitcoin and for ether.** Each is one position of $10,000 notional, entered at the
first funding time of its period and held to the last, with the future's quantity fixed at entry.

- **K1, short Kalshi's future and hold the coin.** Period: Kalshi's first funding time (2026-06-03) to its last
  before scoring. Receives Kalshi's funding when positive and pays it when negative, on quantity times the mark at
  each funding time. Price result: the coin's gain less the future's loss, at the marks in the funding rows and the
  coin's price at the same times. Cash tied up per dollar of position: 1.00 for the coin and 0.667 at Kalshi.
- **K2, long Kalshi's future and short Bitnomial's.** Period: the first Bitnomial interval on or after 2026-09-04
  that both venues cover, to the last. Receives Bitnomial's funding as published, pays Kalshi's when positive (and
  receives it when negative). Price result: the Kalshi mark's change less the Bitnomial index's change, each at its
  own funding times nearest the entry and exit. Cash per dollar: 0.667 at Kalshi and 0.50 at Bitnomial (25% margin
  and 25% reserve, the Test B assumption) = 1.167.

**Interest.** Kalshi's funds (0.667 per dollar of position) are credited 7% a year for every day of the period.
This is **today's published rate applied to past funding**: I could not establish when the 7% began, and it may be
scaled down, so the result is "what the structure would earn on today's terms if funding behaves as it did", not a
realised history. The same result is reported at 5.25% (scaled halfway) and at 3.50% (the standard rate). The coin
and the Bitnomial margin are credited nothing.

**Costs, which are assumptions.** Kalshi's fee tiers are not readable without an account; its documentation's
example rates are 12 basis points for a taker. Primary case: 12 basis points a side at Kalshi plus 3 for the
spread; the coin at 18 basis points a side (Test C); Bitnomial at 5 basis points of slippage a side plus 8 of fees
for the round trip (Test B). So one round trip costs 66 basis points for K1 and 48 for K2, half charged in the
first week and half in the last. Also reported with no costs and with double costs.

**Forced close.** If Kalshi's mark at a funding time is more than 40% above the entry (K1) or more than 40% below
it (K2), the position is closed there, a full round trip is charged, and it is entered again at the next funding
time.

**Statistic.** The unit is the week (seven days from the first funding time; a partial last week is dropped). A
week's result is funding received less funding paid, plus the price result marked at the last funding time of each
week, plus Kalshi's interest, minus costs, minus the federal funds rate on the cash tied up. It is divided by the
cash tied up. The yearly figure is the weekly mean times 365.25 / 7; the t-statistic is from the weekly figures.

**Pass rule, for each structure.** For bitcoin and for ether separately: at least +4.0 points a year over the funds
rate on the cash tied up; t at least 2.0; above zero in each half of the weeks. The structure passes only if both
coins pass. A pass is reported as "adds up on published numbers at today's interest terms, not shown to be
executable": order-book depth, Kalshi's actual fee tier, a broker for Bitnomial with its fees and margin, and the
cost of moving cash between two venues as prices move all stay open. **Fail** otherwise.

**Reported but not deciding.** (1) The share of Kalshi's funding periods with a zero rate, and the mean rate on a
yearly basis, for the two coins. (2) The same two numbers for every perpetual market with at least 30 funding
rows, grouped by asset class: this is a look at where funding is far from zero, and anything it suggests is
exploratory. (3) K1 and K2 at 5.25% and 3.50% interest, and with no interest. (4) K1 entered only while the last
seven days of funding are at least the funds rate plus 6 points and exited below plus 1 (the Test C rule).
(5) The largest move of the Kalshi mark against the position over 8 hours and 7 days, and the largest gap between
the Kalshi mark and the coin, and between the Kalshi mark and Bitnomial's index, at a funding time.

**Limits known in advance.** Six months of history for K1 and three for K2, in which bitcoin fell part of the way.
The 7% is a promotion with a stated end and a capacity that today's open interest could already exceed. Marks at
funding times are not prices at which the position could have been opened. A position on two venues can be
liquidated on one while it gains on the other. Nothing here is an instruction to trade.

## Test K3: short Kalshi's gold perpetual against a gold future (declared 2026-12-10, after Test K's first look at funding, before any gold hedge price was read)

**Where it comes from.** Test K's look across all of Kalshi's perpetuals
([`kalshi-perps-carry.md`](kalshi-perps-carry.md)) showed that longs in the gold perpetual paid shorts 9.84% a
year over 91 days (September 11 to December 10, 2026), and silver's paid 7.83%. Gold's index is the spot price.
Holding gold through a futures contract costs about the interest rate, near 4% a year. Gold and silver both
qualify for Kalshi's 7% on the funds behind a position.

**Who would pay.** Kalshi's gold longs, who are paying more than twice the futures market's cost of holding
gold, and Kalshi's promotion budget. **Prize, before looking:** if the gap holds, roughly 9 points a year over
the funds rate on the cash tied up, about $2,250 a year on $25,000. Gold's open interest is $14.2 million.

**What I have seen.** The mean funding rate, the share of zero periods and the row count for every Kalshi
perpetual, including gold and silver, through December 10. **I have not looked at** any gold or silver futures
price, or at Kalshi's gold or silver marks. Because the funding mean is already known, the period through
December 10 cannot decide anything. It is scored once, as a look, and labelled exploratory.

**Deciding test, forward.** One position of $10,000: short `KXGOLDPERP`, long the April 2027 gold future
(Yahoo symbol `GCJ27.CMX`; CME's micro and one-ounce contracts trade at the same price). Entered at Kalshi's
funding time on **Tuesday, December 15, 2026**, held for ten weeks to the funding time on **Tuesday, February
23, 2027**, quantities fixed at entry. Tuesdays are used because no exchange holiday falls on one in the window.

- **Funding:** Kalshi's published rate each day, on quantity times the mark in the same row. Positive is
  received.
- **Price result:** marked each Tuesday. The future's gain since the previous Tuesday less the perpetual's
  loss, with the future's price taken from Yahoo's public hourly bars: the open of the bar that starts at the
  funding time, or failing that the close of the nearest bar within two hours. If more than one of the eleven
  Tuesdays has no such bar, the test is **not scorable as declared**. It is not repaired afterwards.
- **Cash tied up per dollar of position:** 0.667 at Kalshi and 0.20 at the futures broker (about 8% margin and
  a 12% reserve) = 0.867.
- **Interest:** 7% a year on the Kalshi funds, today's published rate. Also reported at 5.25% and 3.50%. The
  broker cash is credited nothing.
- **Costs, assumptions:** Kalshi 15 basis points a side (12 fee, 3 spread). The future 4 basis points a side.
  One round trip is 38 basis points, half charged in the first week and half in the last. Also reported with
  no costs and double costs.
- **Forced close:** if Kalshi's mark at a funding time is more than 30% above entry, the position is closed
  there, a second round trip is charged, and it is entered again at the next funding time.
- **Statistic:** the ten weekly results (funding, price result, interest, less costs, less the federal funds
  rate on the cash tied up), divided by the cash tied up. Yearly figure is the weekly mean times 365.25 / 7.

**Pass rule.** Gold: at least +4.0 points a year over the funds rate on the cash tied up, t at least 2.0, and
above zero in each half. A pass is "adds up on published numbers at today's interest terms, not shown to be
executable". **Fail** otherwise. Silver (`KXSILVERPERP` against the March 2027 future `SIH27.CMX`, the same
rules) is reported beside it. If gold passes and silver does not, the result is reported as gold only.

**Exploratory look, not deciding.** The same scoring from Tuesday, September 15 to Tuesday, December 8, 2026
(twelve weeks), with the February 2027 gold future (`GCG27.CMX`) and March 2027 silver. Also reported: the
same position hedged with a gold fund (`GLD`) instead of a future, where the cash tied up is 1.667 per dollar
and the fund's fee is charged; and the largest gap between Kalshi's mark and the future at a weekly mark.

**Limits known in advance.** Ten weekly figures is a small sample. Contract sizes are ignored: the micro gold
contract is larger than a $10,000 position, the one-ounce contract is not. Yahoo's bars are delayed public
data, not a price at which the future could have been bought. The 7% is a promotion with a cap and an end.
Whether Kalshi's order book would take a short of any size at the mark is not tested. Nothing here is an
instruction to trade.

## Test W: NOAA's blended forecast against Kalshi's daily high-temperature prices (declared 2026-12-10, before any forecast was compared with a price or an outcome)

**Where it comes from.** Every test of a price gap between venues has failed on fees. The other way to earn
is to price one kind of event better than the people trading it. Kalshi's 24 daily high-temperature series
trade about a million contracts a day, largely retail. NOAA publishes a calibrated probabilistic forecast for
each settlement station (the National Blend of Models "NBP" bulletin: the 10th, 25th, 50th, 75th and 90th
percentiles of the day's maximum). Codex's feasibility study
([`weather-forecast-feasibility.md`](weather-forecast-feasibility.md)) established that the bulletins are
archived with publication times, that the 07:00 UTC run was public by 08:22 UTC on every sampled date, and that
Kalshi serves one-minute bid and ask candles back to September. That study compared no forecast with a price
or an outcome, and neither have I.

**Who would pay.** Traders who price the buckets from consumer forecasts or from yesterday's weather, early in
the morning before the day's observations come in. **Prize, before looking:** if 500 contracts a day could be
bought 3 cents under fair value, about $450 a month. If market makers already quote off this same bulletin,
nothing.

**Sample.** All 24 series, event dates September 1 to December 9, 2026. Dates through September 30 only build
the calibration. Trades are scored for **October 1 to December 9** (70 dates).

**Forecast.** For event date D and each station: the NBP card from the **07:00 UTC run on D**, read from
NOAA's public archive, used only if the stored object's timestamp is before 10:00 UTC. The column is the one
whose valid time is 00:00 UTC on D+1 (the maximum for D). Fields: `TXNP1`, `TXNP5`, `TXNP9`. Median = `TXNP5`.
Spread = (`TXNP9` − `TXNP1`) / 2.563, floored at 1.0 °F. A missing or late card means no trade for that
city-day. There is no fallback source.

**Calibration, walk-forward.** For every earlier station-day with a card and a published high, the
standardized error is z = (high − median) / spread, where the high is the station's Daily Climate Report
maximum from Iowa Environmental Mesonet's archive. For date D the pool is every station's z from September 1
through D−2 (D−1 is left out because its final report may not be public by 10:00 UTC). The pool must hold at
least 500 values. The model's probability for a market is the share of pool values for which
round(median + spread × z), halves rounded up, satisfies the market's strike (`strike_type`, `floor_strike`,
`cap_strike` from Kalshi). Nothing else is fitted.

**Price.** For each market of the event, the last one-minute candle with both a YES bid close and a YES ask
close, ending after 09:00 and at or before **10:00 UTC on D**. No such candle means no trade in that market.

**Trade rule.** One contract a signal, held to settlement. Buy YES at the ask if model probability − ask − fee
is at least 0.03. Buy NO at (1 − bid) if (1 − model probability) − (1 − bid) − fee is at least 0.03. Fee per
contract: Kalshi's taker fee on a 100-contract order, ceil(7 × p × (1 − p) × 100) / 100 dollars, divided by
100. Result per contract: payoff by Kalshi's own `result` for the market, less price, less fee.

**Statistic.** The 70 daily sums of results (a date with no trade counts as zero); t = mean / standard error
of those sums. Mean net result per contract over all trades.

**Pass rule.** All four: at least 300 trades; mean net result at least +2.0 cents a contract; t at least 2.5;
the sum is positive in each half (October 1 to November 4, November 5 to December 9). A pass means "worth a
forward test on recorded order books", because candle closes are not sizes that could be filled. **Fail**
otherwise.

**Reported but not deciding.** (1) The same test at 00:00 UTC on D with the 19:00 UTC run of D−1 (pool
through D−2; candle ending after 23:00 and at or before 00:00). (2) Brier scores of the model and of the
market's mid on the markets with a price, and the slope from regressing (outcome − mid) on (model − mid),
clustered by date. (3) Results by side (YES, NO), by price band (under 0.15, 0.15 to 0.85, over 0.85) and by
city. (4) Thresholds of 0.00, 0.05 and 0.10 in place of 0.03. (5) Only candles ending at exactly 10:00.
(6) The count of city-days where the Climate Report high does not fall in the market Kalshi settled YES.

**Limits known in advance.** A candle's close may be older than the book at 10:00 and says nothing about
size. The forecast's maximum covers 12:00 UTC on D to 06:00 UTC on D+1, while the Climate Report covers the
local-standard-time day; calibration absorbs the average difference only. NOAA changed the blend on November
3. Seventy dates in one autumn. Kalshi settles on a vendor's value that can differ from the Climate Report.

## Test K1b: short Kalshi's bitcoin perpetual against the coin, on fresh data (declared 2026-12-10, after Test K)

In Test K the bitcoin half of structure K1 met its bar (+4.55 points a year, t 3.53) and the ether half did not,
so K1 failed. Looking at bitcoin alone after the fact is a selection. This repeats K1 for bitcoin on data that
does not exist yet.

**Rule.** Exactly Test K's K1 for `KXBTCPERP` against `BTC-USD` (same cash, interest, costs, forced close,
weekly statistic and pass bar: at least +4.0 points a year over the funds rate, t at least 2.0, above zero in
each half), entered at Kalshi's first funding time on or after 2026-12-15 00:00 UTC and held for ten full
weeks. Scored with `scripts/kalshi-perps/score.mjs` unchanged apart from the window. Ether is reported beside
it and does not decide. A pass carries the same label as Test K: adds up on published numbers at today's
interest terms, not shown to be executable.

## Test K4: an index perpetual against its fund's perpetual, both on Kalshi (declared 2026-12-10, before the SPY or QQQ perpetual's funding or marks were read)

**Where it comes from.** Kalshi's 7% is paid on the cash posted behind open positions in eligible perpetuals,
and positions are netted only within the same perpetual. Kalshi lists a US 500 index perpetual
(`KXUS500PERP`) and a perpetual on the fund that tracks the same index (`KXSPYPERP`); both are eligible. A
short in one against a long in the other carries almost no price risk, needs no second venue, and all of its
cash would earn the 7%. By itself that is about 3.3 points a year over the funds rate, under the bar. It
clears the bar only if the funding on the two legs differs in the right direction.

**Who would pay.** Kalshi's promotion budget, and the index perpetual's longs if they pay more funding than
the fund perpetual's longs. **Prize, before looking:** on $25,000 of cash, 4 to 5 points a year is $1,000 to
$1,250.

**What I have seen.** Test K's table by class: the two index perpetuals with 30 or more funding rows had longs
paying 2.5% and 3.4% a year, and the median single-stock perpetual 0.24%. I have **not** seen the SPY or QQQ
perpetual's funding, or any mark for these four markets. The direction below is fixed from the class figures.

**Structure.** Short $10,000 of `KXUS500PERP`, long $10,000 of `KXSPYPERP`, quantities fixed at entry. Both pay
funding daily at 21:00 UTC. Second pair, reported beside it: short `KXUSTECH100PERP`, long `KXQQQPERP`.

- **Funding:** each leg's published rate on its quantity times the mark in the same row. The short receives a
  positive rate; the long pays one.
- **Price result:** marked each Tuesday at the funding time from the marks in the funding rows: the long's
  gain less the short's loss.
- **Cash tied up:** $6,667 a leg, $13,333 for the pair, all of it credited 7% a year (also reported at 5.25%,
  3.50% and nothing).
- **Costs, from Kalshi Prime's published entry-tier rates plus 3 basis points a side for the spread:** index
  leg 3.72 basis points a side, fund leg 15. One round trip of the pair is $37.44, half charged in the first
  week and half in the last. Also reported with no costs and double costs.
- **Forced close:** if the short's mark is more than 40% above entry or the long's more than 40% below, both
  legs are closed, a second round trip is charged, and the pair is entered again at the next funding time.
- **Statistic:** weekly results (funding, price result, interest, less costs, less the federal funds rate on
  $13,333), divided by $13,333; yearly figure is the weekly mean times 365.25 / 7; t from the weekly figures.

**Deciding test, forward.** Entered at the funding time on Tuesday, December 15, 2026 and held ten weeks to
Tuesday, February 23, 2027. **Pass** for the US 500 pair: at least +4.0 points a year over the funds rate, t
at least 2.0, above zero in each half. A pass means "adds up on published numbers at today's interest terms,
not shown to be executable, and dependent on Kalshi not treating the pair as abuse of the program".
**Fail** otherwise. The Tech 100 pair is reported beside it and does not decide.

**Look at the past, not deciding.** The same scoring from Tuesday, November 10 to Tuesday, December 8, 2026
(four weeks, all the history the fund perpetuals have).

**Limits known in advance.** The fund's price drops when it pays a distribution (SPY's falls in the forward
window) and the index may or may not: the price result will carry that difference and I do not know how the
perpetual treats it. Each leg is margined alone, so one can be liquidated while the other gains. The program's
terms let Kalshi withhold payment for conduct "inconsistent with the purpose of the Program", and a pair held
only to collect the payment is closer to that line than a position hedged elsewhere. Four weeks of history.
