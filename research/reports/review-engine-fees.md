# Cold Review: Arbitrage Engine, Fee Models, and Gap-Confirmation Script

Scope reviewed (read-only; no database accessed, no source/script files modified):
1. `research/src/arb/engine.ts`
2. `research/src/venues/fees.ts`
3. `research/scripts/confirm-gaps.ts`

Primary venue documentation fetched directly on 2026-12-03 to verify fee schedules, rounding, and API schemas:
- Polymarket Fees: `https://docs.polymarket.com/trading/fees` (`https://docs.polymarket.com/trading/fees.md`)
- Polymarket Market Details (`feeSchedule`): `https://docs.polymarket.com/market-data/market-details` (`https://docs.polymarket.com/market-data/market-details.md`)
- Polymarket Predictions Changelog: `https://docs.polymarket.com/changelog/predictions` (`https://docs.polymarket.com/changelog/predictions.md`)
- Polymarket Data API v2 OpenAPI (`/v2/trades`): `https://data-api.polymarket.com/v2/openapi.json`
- Kalshi Fee Rounding & Accumulator: `https://docs.kalshi.com/getting_started/fee_rounding` (`https://docs.kalshi.com/getting_started/fee_rounding.md`)
- Kalshi Series Schema (`fee_type`, `fee_multiplier`): `https://docs.kalshi.com/api-reference/market/get-series` (`https://docs.kalshi.com/api-reference/market/get-series.md`)
- Kalshi Event Fee Changes: `https://docs.kalshi.com/api-reference/events/get-event-fee-changes` (`https://docs.kalshi.com/api-reference/events/get-event-fee-changes.md`)
- Kalshi Market Candlesticks Schema: `https://docs.kalshi.com/api-reference/market/get-market-candlesticks` (`https://docs.kalshi.com/api-reference/market/get-market-candlesticks.md`)

All scratch reproduction scripts live under `research/scratch-review/` and use clearly labelled synthetic fixtures.

---

## Findings (ordered most severe first)

### 1. `confirm-gaps.ts` understates Polymarket fees by 5× on pre-2026-11-20 trades (and ignores `feeSchedule`)

- **Location:** `research/scripts/confirm-gaps.ts:26-27`
- **Severity:** `wrong-number`
- **Claim:** Line 27 hardcodes `pFee = (p) => 0.01 * p * (1 - p)` with the comment `"economics markets since 2026-11-20 (conservative for earlier dates)"`, which has the direction backwards: Polymarket enabled Economics taker fees on 2026-03-30 (Fee Structure V2, `https://docs.polymarket.com/changelog/predictions.md`) at rate `0.05`, and *cut* Economics from `0.05` down to `0.01` on 2026-11-20 23:59 UTC. Over a 60-day window ending 2026-12-03, roughly 78% of the window (Oct 4 – Nov 20) actually had a `0.05` rate, so `0.01` understates fees by `0.04 * p * (1 - p)` (up to `1.00¢`/contract at `p = 0.50`) and fabricates net-positive edges; additionally, if run via `--event` on any `0.05` category (e.g. Finance, Tech, Elections, Sports) or non-1 Kalshi `feeMultiplier` series, lines 26–27 ignore both `m.feeSchedule` (already fetched on line 43) and Kalshi's `feeMultiplier`/cent-rounding.
- **Failing scenario:** A synthetic pre-2026-11-20 Economics trade (1,000 contracts) where a Polymarket taker proves a YES bid at `0.528` against a Kalshi YES ask at `0.500` (2.80¢ gross edge). `confirm-gaps.ts` charges `0.01 * 0.528 * 0.472 = 0.2492¢` and counts a `+0.8008¢`/contract (`+$8.01`) edge; under the actual pre-Nov-20 `0.05` rate (`1.2461¢` Polymarket fee), the trade loses `-0.1961¢`/contract (`-$1.96`) and should not be counted.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-confirm-gaps.ts
  ```
  Real output (section `G2`):
  ```text
  === G2: Polymarket fee 0.01 is 5x too low for pre-2026-11-20 Economics trades (actual rate was 0.05) ===
  Pre-Nov-20 trade (Poly bid=0.528, Kalshi ask=0.500, 1000 contracts):
    confirm-gaps.ts (0.01): { edgeCents: 0.8008, counted: true, dollars1000c: 8.01 }
    actual pre-Nov-20 (0.05): { edgeCents: -0.1961, counted: false, dollars1000c: -1.96 }
    fee understatement at p=0.50 (cents/contract): 1
  ```
- **Confidence:** **High** for the direction and magnitude (primary Polymarket changelog confirms Economics fees started 2026-03-30 and changed 2026-11-20 23:59 UTC; multiple secondary fee-table archives report Economics dropped from `0.05` to `0.01`, though `https://docs.polymarket.com/programs/fee-and-rebate-changes-november-2026` now HTTP 308 redirects to `/trading/fees`, so the exact pre-Nov-20 Economics coefficient `0.05` comes from secondary sources rather than the live docs page). Replaying Polymarket's pre-Nov-20 `feeSchedule` snapshot or an archived copy of the Nov-20 announcement page would settle the exact historical coefficient beyond any doubt.

---

### 2. `confirm-gaps.ts` allows unboundedly stale Kalshi quotes in default mode AND in `--strict` mode

- **Location:** `research/scripts/confirm-gaps.ts:20-21, 67-77`
- **Severity:** `wrong-number`
- **Claim:** In default (non-strict) mode, when no Kalshi bar ends within 60s after `t.ts`, `quotes = [before]` applies **no staleness cap** to `t.ts - before.ts`, so hours-old quotes—and, critically on FOMC day, dead pre-close 1:59pm ET Kalshi quotes matched against post-2:00pm ET Polymarket prints—generate massive phantom edges. Even in `--strict` mode, line 75–76 checks only `after && after.ts - t.ts <= 60_000` and **never checks `t.ts - before.ts <= 60_000`** (contradicting lines 20–21: *"so the as-of quote can never be a stale forward-fill"*), while simultaneously dropping exact-minute-boundary trades (`t.ts === before.ts`, zero staleness) whenever the *next* minute has no Kalshi candle.
- **Failing scenario:** Using synthetic Kalshi 1-minute bars and Polymarket prints with the exact loop from lines 67–84:
  - Scenario A (default mode): Kalshi closes at 18:59Z (`ask = 0.50`); 6 minutes later post-FOMC Polymarket prints at `0.99` -> counted as a `+47.24¢`/contract edge.
  - Scenario B (`--strict` mode): `before` is 4 hours stale (`08:00Z`), `after` is at `12:00Z`, trade is at `11:59:40Z` -> `--strict` accepts a `239.67`-minute-old `before` bar and counts `+3.00¢`.
  - Scenario C (`--strict` mode): trade lands at `08:00:00Z` (`before.ts === t.ts`, 0s staleness) with no `08:01Z` candle -> `--strict` drops it (`null`).

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-confirm-gaps.ts
  ```
  Real output (section `G3`):
  ```text
  === G3: Stale Kalshi `before` bar passes in default mode AND in --strict mode; exact-minute trade dropped ===
  Scenario A (default mode, post-FOMC 6min after Kalshi close): [
    {
      ts: 1796843100000,
      beforeAgeMin: 6,
      hasAfter: false,
      edgeCents: 47.2401
    }
  ]
  Scenario B (--strict mode accepts 239.67-min stale `before` bar): [
    {
      ts: 1796126380000,
      beforeAgeMin: 239.66666666666666,
      hasAfter: true,
      edgeCents: 3.0025
    }
  ]
  Scenario C (--strict mode drops exact-timestamp trade, beforeAgeMin=0): [
    {
      ts: 1796112000000,
      beforeAgeMin: 0,
      hasAfter: false,
      edgeCents: null
    }
  ]
  ```
- **Confidence:** **High** (directly visible in lines 67–77; note that `src/arb/convergence.ts:43` already checks both `b.ts - t > 60_000 || t - a.ts > 60_000`).

---

### 3. `confirm-gaps.ts` default `--days` CLI parsing produces `NaN` when `--days` is omitted

- **Location:** `research/scripts/confirm-gaps.ts:18, 24, 55, 57`
- **Severity:** `wrong-number`
- **Claim:** Line 18 parses `--days` as `Number(process.argv[process.argv.indexOf("--days") + 1] || 60)` without checking whether `"--days"` is present in `process.argv`. When `--days` is omitted, `indexOf` returns `-1`, indexing `process.argv[0]` (the Node executable path, a truthy string), so `days` and `since` become `NaN`; SQLite binds `NaN` as `NULL` in `ts >= ?` and `ts BETWEEN ? AND ?`, silently producing an all-zero table (`(last NaN days)`).
- **Failing scenario:** Running with `argv = [node, "scripts/confirm-gaps.ts", "--strict"]` (omitting `--days`, the documented default on line 10) yields `days = NaN` and `since = NaN` instead of `60`.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-confirm-gaps.ts
  ```
  Real output (section `G1`):
  ```text
  === G1: CLI --days parsing bug (confirm-gaps.ts:18) when --days is omitted ===
  Without --days: {
    indexOf: -1,
    indexedVal: 'C:\\Program Files\\nodejs\\node.exe',
    days: NaN,
    since: NaN
  }
  With --days 30: { days: 30 }
  ```
- **Confidence:** **High** (pure JS semantics, verified directly).

---

### 4. `confirm-gaps.ts` ignores `inverted`, `unsafeDirections`, and `materially_different` pairs

- **Location:** `research/scripts/confirm-gaps.ts:29, 72-84`
- **Severity:** `wrong-number`
- **Claim:** Line 29 selects pairs by prefix match on `p.a.marketId` without filtering out `p.resolution === "materially_different"` or `p.unsafeDirections`, and lines 72–84 never inspect `p.b.inverted` (or `p.a.inverted`). On any of the 6 inverted pairs in `research/src/pairs/catalog.ts` (CPI, Core CPI, Unemployment, GDP), `confirm-gaps.ts` compares Kalshi YES against Polymarket YES instead of Polymarket NO, reporting massive fabricated edges on consistent markets.
- **Failing scenario:** Synthetic inverted pair (Kalshi YES `0.79 / 0.80`, consistent Polymarket YES `0.20`, taker BUY YES at `0.20` -> `provesBid = false`). True edge is `-1.28¢`/contract (no arb); `confirm-gaps.ts:82` reports `+57.68¢`/contract.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-confirm-gaps.ts
  ```
  Real output (section `G4`):
  ```text
  === G4: confirm-gaps.ts ignores p.b.inverted, creating ~58c phantom edge on consistent books ===
  Consistent inverted pair (Kalshi YES 0.79/0.80, Poly YES 0.20):
    confirm-gaps.ts reported edge (cents): 57.6787
    true edge (cents): -1.28
  ```
- **Confidence:** **High** (doesn't affect the default `KXFEDDECISION-26DEC` event since Fed buckets aren't inverted or materially different, but immediately breaks `--event` for inverted or barrier series in `PAIRS`).

---

### 5. `engine.ts` evaluates multi-level fees at cumulative VWAP instead of per-fill price (Jensen's inequality bias)

- **Location:** `research/src/arb/engine.ts:147`
- **Severity:** `wrong-number`
- **Claim:** Line 147 computes `feeA.fee(wa.cost / n, n, "taker") + feeB.fee(wb.cost / n, n, "taker")`, passing cumulative VWAP `wa.cost / n` into the fee model instead of accumulating per-level fill fees (`q_i * feeRate * p_i * (1 - p_i)`). Both Kalshi (`https://docs.kalshi.com/getting_started/fee_rounding.md` — per-fill `trade_fee` with a per-order rounding accumulator) and Polymarket (`https://docs.polymarket.com/trading/fees.md` — per-match `C * feeRate * p * (1 - p)`) price fees at each fill's execution price; because $p(1-p)$ is strictly concave, Jensen's inequality guarantees $n \cdot \bar{p}(1-\bar{p}) > \sum q_i p_i(1-p_i)$ for any multi-level fill, overstating quadratic fees by $k \sum q_i (p_i - \bar{p})^2$ and potentially rejecting genuinely profitable deeper levels.
- **Failing scenario:** Synthetic two-level Kalshi YES ask ladder (`100 @ 0.15`, `100 @ 0.488`, standard `0.07` taker fee) vs Polymarket YES bid `200 @ 0.51` (NO ask `0.49`, `0.01` taker fee). Filling Level 2 adds `$2.20` gross against `$1.749` raw Kalshi + `$0.250` Polymarket fee (`+$0.2001` true marginal net profit, total profit `$35.0502` on 200 contracts). Because `engine.ts` recomputes Kalshi's fee at VWAP `0.319` (`$3.05` vs true `$2.65`, a `$0.40` overstatement), it sees a `+$2.15` marginal Kalshi fee, rejects Level 2, and reports only `100` contracts (`$34.8501`).

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-engine.ts
  ```
  Real output (section `E1`):
  ```text
  === E1: VWAP fee evaluation (Jensen's inequality) overstates fees and rejects a profitable 2nd level ===
  Engine output: {
    contracts: 100,
    fees: 1.1499000000000001,
    netProfit: 34.8501,
    levelsA: 1
  }
  True per-level evaluation at 100c vs 200c: {
    trueProfit100: 34.8501,
    trueProfit200: 35.0502,
    trueKalshiFee200: 2.65,
    engineVwapKalshiFeeAt200: 3.05,
    vwapOverstatementDollars: 0.4,
    marginalTrueProfitL2: 0.2001
  }
  ```
- **Confidence:** **High** (mathematically guaranteed by Jensen's inequality; confirmed against Kalshi's per-fill `trade_fee` + accumulator spec in `docs.kalshi.com/getting_started/fee_rounding.md` and Polymarket's match-time formula in `docs.polymarket.com/trading/fees.md`). Note that for quadratic fees this error is conservative (overstates fees, understates profit/size); for a convex fee curve (e.g. `exponent >= 2` in the tails $p < 0.211$ or $p > 0.789$), VWAP would understate fees.

---

### 6. `bucketSetYesArb` chooses venues by pre-fee price, lacks a timestamp-skew check, and returns `NaN`/`Infinity` on empty input

- **Location:** `research/src/arb/engine.ts:214-237`
- **Severity:** `wrong-number`
- **Claim:** Lines 221–222 select the venue for each bucket by minimum raw `top.price` without accounting for venue taker fees (or depth), which can pick a higher-fee venue over a cheaper fee-inclusive venue and flip a profitable bucket-set arb negative. Furthermore, unlike `findArb`, `bucketSetYesArb` never checks snapshot timestamp skew across the books in `buckets` (allowing arbitrarily stale quotes to create phantom bucket-set arbs), and returns `{ contracts: Infinity, netPerContract: NaN }` when `buckets` is empty.
- **Failing scenario:** Synthetic two-outcome bucket set (100 contracts per leg): Outcome 1 has Kalshi ask `0.50` (`+1.75¢` fee = `0.5175`) vs Polymarket ask `0.51` (`+0.25¢` fee = `0.5125`); Outcome 2 has Polymarket ask `0.482` (`+0.25¢` fee = `0.4845`). Choosing Polymarket for both yields `+$0.003004`/contract; `bucketSetYesArb` picks Kalshi for Outcome 1 and reports `-$0.001997`/contract. Passing two books 24 hours apart silently returns a `+20¢`/contract arb; passing `[]` returns `contracts: Infinity, netPerContract: NaN`.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-engine.ts
  ```
  Real output (section `E3`):
  ```text
  === E3: bucketSetYesArb picks by pre-fee price, lacks skew check, and breaks on empty buckets ===
  Engine choice (mixes Kalshi+Poly): {
    chosenVenues: [ 'outcome1:kalshi@0.5', 'outcome2:polymarket@0.482' ],
    sumAsk: 0.982,
    fees: 1.9996800000000001,
    netPerContract: -0.001997
  }
  Optimal choice (Poly+Poly): {
    chosenVenues: [ 'outcome1:polymarket@0.51', 'outcome2:polymarket@0.482' ],
    sumAsk: 0.992,
    fees: 0.49958,
    netPerContract: 0.003004
  }
  24h-skewed books accepted by bucketSetYesArb: {
    sumAsk: 0.8,
    fees: 0,
    contracts: 100,
    netPerContract: 0.19999999999999996,
    choice: [
      { label: 'outcome1', venue: 'kalshi', ask: 0.4 },
      { label: 'outcome2', venue: 'polymarket', ask: 0.4 }
    ]
  }
  Empty buckets []: {
    sumAsk: 0,
    fees: 0,
    contracts: Infinity,
    netPerContract: NaN,
    choice: []
  }
  ```
- **Confidence:** **High** (reproduced directly against `bucketSetYesArb`).

---

### 7. `engine.ts` default whole-level stepping (`step = Infinity`) misses intra-level optima under `ceilCents`

- **Location:** `research/src/arb/engine.ts:122, 138-152`
- **Severity:** `wrong-number`
- **Claim:** `evaluateDirection` defaults to `step = Infinity` (which `src/arb/scan.ts:71, 146` uses without overriding), evaluating cumulative profit only at whole level boundaries. Because `kalshiFeeModel` rounds up to the next cent (`ceilCents`), profit is non-monotonic inside a single price level: whole-level stepping can return `[]` when a smaller fill inside the level is profitable, or understate peak profit by stopping at the previous level boundary.
- **Failing scenario:**
  - Single-level synthetic book: 10 contracts at Kalshi ask `0.50` + Polymarket NO ask `0.482` (`1.8¢` gross vs `1.75¢` raw Kalshi fee, zero Polymarket fee). At `n = 10`, `ceilCents(0.175) = $0.18` wipes out profit (`$0.00`), so default `findArb` returns `[]`; with `step: 1`, `n = 8` achieves `ceilCents(0.140) = $0.14` and `+$0.004` net profit.
  - Two-level synthetic book (`5c @ 0.48`, `5c @ 0.482` vs `10c @ 0.50`): default `findArb` stops at `n = 5` (`$0.010`), missing the `n = 8` optimum (`$0.014`, +40%).

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-engine.ts
  ```
  Real output (section `E2`):
  ```text
  === E2: Default step=Infinity misses intra-level optima under ceilCents ===
  Single-level (10c @ 0.50 + 0.482):
    default (step=Infinity): []
    step=1: [ { contracts: 8, fees: 0.14, netProfit: 0.004 } ]
  Two-level (5c @ 0.48 + 5c @ 0.482 vs 10c @ 0.50):
    default (step=Infinity): [ { contracts: 5, fees: 0.09, netProfit: 0.01 } ]
    step=1: [ { contracts: 8, fees: 0.14, netProfit: 0.014 } ]
  ```
- **Confidence:** **High** (reproduced directly; impact is bounded to `≤ $0.01` per order on thin edges, and always understates rather than overstates profit).

---

### 8. `confirm-gaps.ts` annualization lacks a settlement-horizon floor, producing `Infinity` or negative returns near/after `settlesAt`

- **Location:** `research/scripts/confirm-gaps.ts:92-93`
- **Severity:** `wrong-number`
- **Claim:** Unlike `engine.ts:166` (which returns `null` when `days <= 1/24`), `confirm-gaps.ts` computes `(edge / capital) * (365 / daysLeft)` unconditionally. Because Polymarket continues trading past Kalshi's close and can remain open past `p.settlesAt` until UMA resolution (`fees.ts:48-49`), trades near `settlesAt` yield million-percent or `Infinity` returns (inflating `share10` and `medAnn`), and trades after `settlesAt` produce negative `daysLeft` and large negative annualized returns.
- **Failing scenario:** Synthetic `2¢` net edge (`capital = 0.98`) at 1 minute before, at, and 2 hours after `settlesAt` yields `+1,072,653.1%`, `Infinity`, and `-8,938.8%`.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-confirm-gaps.ts
  ```
  Real output (section `G5`):
  ```text
  === G5: Unbounded daysLeft in annualization (confirm-gaps.ts:92-93) ===
  1 minute before settlesAt -> daysLeft = 0.000694 | annReturn = 1072653.1%
  exact settlesAt -> daysLeft = 0 | annReturn = Infinity
  2 hours AFTER settlesAt (pre-UMA close) -> daysLeft = -0.083333 | annReturn = -8938.8%
  ```
- **Confidence:** **High** (reproduced directly; interacts directly with Finding #2 when default mode evaluates post-FOMC Polymarket prints).

---

### 9. `confirm-gaps.ts` overclaims intra-minute quote safety and lower-bound depth

- **Location:** `research/scripts/confirm-gaps.ts:5-8, 78-88`
- **Severity:** `wrong-number`
- **Claim:** Two methodological artifacts can inflate counted edges and volume beyond what was actually obtainable:
  1. Line 6 claims requiring the edge to hold at both `before` and `after` closes guarantees *"a Kalshi quote change inside the minute can't create it."* Because `kalshi.ts:candleToBar` discards `yes_ask.high` and `yes_bid.low` (storing only `bidClose`/`askClose`), a round-trip intra-minute Kalshi quote move (e.g., ask jumps from `0.50` to `0.55` during the Polymarket print at `:30`, then reverts to `0.50` before `:00`) passes both endpoint closes and is counted as a confirmed edge.
  2. Lines 87–88 accumulate `contracts += t.size` and `dollars += edge * t.size` across every Polymarket print without knowing Kalshi's displayed size at `askClose`/`bidClose`—even when many prints occur within the same 1-minute Kalshi bar—which is an **upper bound** on Kalshi-constrained arb size, contradicting lines 7–8 (*"this is a lower bound on what was takeable at that instant"*). (Line 108 partially caveats the missing Kalshi depth, but does not correct the accumulated `contracts` and `$ net edge` columns.)
- **Failing scenario:**
  - Artifact 1: Kalshi `12:00` close ask = `0.50`, `12:01` close ask = `0.50`, while `12:01` candle had `yes_ask.high = 0.56` when Polymarket printed at `12:00:30` at `0.55`. `confirm-gaps.ts` sees `askClose = 0.50` at both ends and counts a `+3.0¢` edge that never existed at `12:00:30`.
  - Artifact 2: Kalshi displays only `10` contracts at `ask = 0.48`, while 5 Polymarket prints of `1,000` shares each trade at `0.52` inside that minute. `confirm-gaps.ts` credits `5,000` contracts instead of `≤ 10`.
- **Confidence:** **High** on the mechanism (verified from `kalshi.ts:261-278` and Kalshi's `BidAskDistribution` schema in `docs.kalshi.com/api-reference/market/get-market-candlesticks.md`, which exposes `high_dollars`/`low_dollars` that `candleToBar` discards). Assessing how much this shifts historical counts would require inspecting the stored bars/trades or fetching full candle OHLC bid/ask fields.

---

### 10. `engine.ts` floating-point stopping bug (`1 - pa - pb <= 0` without `round6`) absorbs zero-edge levels

- **Location:** `research/src/arb/engine.ts:143, 149`
- **Severity:** `edge-case`
- **Claim:** Line 129 guards the top-of-book check with `round6(1 - pa0 - pb0) <= 0`, but line 143 checks raw `if (1 - pa - pb <= 0) break;`. For 20 of 99 two-decimal complementary price pairs (e.g., `0.43 + 0.57 = 1.00`, `0.18 + 0.82 = 1.00`, `0.70 + 0.30 = 1.00`), IEEE-754 produces `1 - pa - pb > 0` (`~1.11e-16`), causing zero-fee markets (such as Kalshi `feeMultiplier = 0` + Polymarket geopolitics/`feesEnabled = false`) to consume zero-edge deeper levels and even pass `profit > best.profit` via float dust, inflating `contracts` and `cost` while crushing `netReturn` and `annualizedReturn`.
- **Failing scenario:** Synthetic zero-fee books with Level 1 `10c @ (0.40 + 0.50 = 0.90)` (`$1.00` profit, `11.11%` return) and Level 2 `100c @ (0.43 + 0.57 = 1.00)` (`$0.00` true edge). `1 - 0.43 - 0.57 === 1.1102230246251565e-16 > 0` and `netProfit = 1.000000000000007 > 1`, so `engine.ts` reports `contracts: 110`, `cost: 109`, `netReturn: 0.9174%`, `levelsUsed: 2` instead of `contracts: 10`, `cost: 9`, `netReturn: 11.1111%`, `levelsUsed: 1`.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-engine.ts
  ```
  Real output (section `E4`):
  ```text
  === E4: Float-noise stopping bug (1 - 0.43 - 0.57 > 0) absorbs zero-edge level ===
  IEEE-754 check: 1 - 0.43 - 0.57 = 1.1102230246251565e-16
  Engine output (expected contracts=10, cost=9, netReturn=0.111111, levels=1):
  {
    contracts: 110,
    cost: 109,
    netProfit: 1.000000000000007,
    netReturn: 0.009174,
    levelsA: 2,
    levelsB: 2
  }
  ```
- **Confidence:** **High** (reproduced directly; requires zero fees on both legs to pass `profit > best.profit`, though nonzero-fee legs still waste an iteration walking the zero-edge level).

---

### 11. `engine.ts` silently ignores `pair.a.inverted`

- **Location:** `research/src/arb/engine.ts:123, 200`
- **Severity:** `edge-case`
- **Claim:** Although `ContractRef.inverted` is defined on both `pair.a` and `pair.b` (`research/src/types.ts:51, 61-62`), `evaluateDirection` (line 123) and `topOfBookEdges` (line 200) pass only `!!pair.b.inverted` to `sidesFor`, ignoring `pair.a.inverted` (should be `Boolean(pair.a.inverted) !== Boolean(pair.b.inverted)`). Any caller setting `inverted: true` on leg `a` gets completely inverted edge and side calculations.
- **Failing scenario:** Synthetic consistent books (`a.YES = 0.20`, `b.YES = 0.80`) with `a.inverted = true`. Expected `topOfBookEdges <= 0` and `findArb = []`; `engine.ts` reports `yesA_noB = +0.59` and `$59.00` net profit.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-engine.ts
  ```
  Real output (section `E5`):
  ```text
  === E5: pair.a.inverted is ignored by evaluateDirection and topOfBookEdges ===
  Consistent books with a.inverted=true (expected edges <= 0, fills = []):
    topOfBookEdges: { yesA_noB: 0.59, noA_yesB: -0.61 }
    findArb: [
    {
      direction: 'yesA_noB',
      legA: { side: 'YES', levelsUsed: 1 },
      legB: { side: 'NO', levelsUsed: 1 },
      netProfit: 59
    }
  ]
  ```
- **Confidence:** **High** (reproduced directly; `catalog.ts` currently puts `inverted: true` only on `b`, so this only bites external callers or future catalog entries).

---

### 12. `fees.ts` `ceilCents` rounds down sub-microdollar remainders and uses non-direct `$0.01` rounding

- **Location:** `research/src/venues/fees.ts:72-74, 94`
- **Severity:** `edge-case`
- **Claim:** `ceilCents(x)` computes `Math.ceil(Math.round(x * 1e6) / 1e4) / 100`. Because `Math.round(x * 1e6)` rounds nearest rather than up, any raw fee exceeding an exact cent by `< 5e-7` (possible with fractional contracts `0.01` or sub-penny ticks) rounds **down** instead of **up** (e.g., `ceilCents(0.0100004) === 0.01`, `ceilCents(0.0000004) === 0`), whereas Kalshi's documented rule (`https://docs.kalshi.com/getting_started/fee_rounding.md`) always computes `trade_fee = ceil_6dp(model_fee)` first. Additionally, per that same primary doc, direct Kalshi accounts (individual web/app/API accounts) align balances to `$0.0001` rather than `$0.01` (`$0.01` applies only to non-direct/FCM accounts, and aligns `revenue - trade_fee` rather than `trade_fee` alone); `fees.ts:22-25` explicitly notes its `$0.01` rounding is a conservative upper bound (`≤ $0.01`/order high).
- **Failing scenario:** Passing `0.0000004`, `0.0100004`, and `kalshiRawFee(0.0001, 0.05, "taker")` (`3.50e-7`) to `ceilCents` returns `0`, `0.01`, and `0` instead of `0.01`, `0.02`, and `0.01`. For 1 contract @ `$0.10`, `kalshiFeeModel` charges `$0.01` vs `$0.0064` for a direct member (`$0.0001` precision).

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-fees.ts
  ```
  Real output (sections `F1` and `F2`):
  ```text
  === F1: ceilCents rounds DOWN when sub-microdollar excess above exact cent is < 5e-7 ===
  0.0000004 (tiny positive fee) -> raw = 4e-7 | ceilCents = 0 | exactCeilCent = 0.01
  0.0100004 (just above 1c) -> raw = 0.0100004 | ceilCents = 0.01 | exactCeilCent = 0.02
  0.07 * 0.05 * 0.0001 * 0.9999 (fractional C=0.05, P=0.0001) -> raw = 3.499650000000001e-7 | ceilCents = 0 | exactCeilCent = 0.01

  === F2: Kalshi direct-member ($0.0001) vs ceilCents ($0.01) precision ===
  1c @ $0.10: raw = 0.006300000000000001 | kalshiFeeModel = 0.01 | direct ($0.0001 ceil) = 0.0064
  ```
- **Confidence:** **High** (verified directly against `docs.kalshi.com/getting_started/fee_rounding.md` and `repro-fees.ts`; note that on integer contracts with 2-decimal prices, `0.07 * C * P * (1-P)` is a multiple of `7e-6`, so the `< 5e-7` round-down bug cannot trigger on standard integer-contract 1¢-tick fills).

---

### 13. `fees.ts` omits Kalshi `"flat"` fees & event overrides, has unguarded price bounds, and diverges on Polymarket `exponent !== 1`

- **Location:** `research/src/venues/fees.ts:77-95, 113-125`
- **Severity:** `edge-case`
- **Claim:** Four dormant model gaps:
  1. Kalshi's `Get Series` schema (`https://docs.kalshi.com/api-reference/market/get-series.md`) defines a fourth `fee_type`, `"flat"` (Specific Trading Fees Table), which `kalshiFeeModel` silently prices as `quadratic` (`0.07 * C * P * (1 - P)`).
  2. Kalshi supports event-level fee overrides (`GET /events/fee_changes`, `https://docs.kalshi.com/api-reference/events/get-event-fee-changes.md`) layered on top of series fees; `kalshiFeeModel` only takes series-level `feeType`/`feeMultiplier`.
  3. For Polymarket `exponent !== 1`, line 124 computes `C * rate * (p * (1 - p))^exponent`, whereas Polymarket's pre-V2 exponent formula included an extra factor of `p` (`C * p * rate * (p * (1 - p))^exponent`, yielding `1.5625%` of trade value at `p = 0.50, rate = 0.25, exp = 2` per `https://docs.polymarket.com/changelog/predictions.md`, vs `3.125%` from `fees.ts`). Current markets all use `exponent = 1`, where `fees.ts` matches `docs.polymarket.com/trading/fees.md`.
  4. Neither `kalshiFeeModel` nor `polymarketFeeModel` guards `price < 0 || price > 1`, returning **negative** fees on out-of-range prices.
- **Failing scenario:** Demonstrated in `repro-fees.ts` (`F3` and `F4`): `feeType: "flat"` returns `$1.75` for `100 @ 0.50`; `price = 1.05` returns `-$0.36` (Kalshi) and `-$0.0525` (Polymarket); `exponent = 2, rate = 0.25` returns `$1.5625` vs `$0.78125`.

  Command:
  ```powershell
  Set-Location C:\Users\Ryanp\Projects\wt-review\research; npx tsx scratch-review/repro-fees.ts
  ```
  Real output (sections `F3` and `F4`):
  ```text
  === F3: Kalshi 'flat' feeType falls back to quadratic; out-of-bounds price gives negative fee ===
  flat feeType (100 @ 0.50): 1.75 | notes: Kalshi SYNTH-FLAT fee_type=flat fee_multiplier=1: taker = ceil_cent(1×0.07×C×P×(1−P)); no maker fee. Rounded per order of C contracts (Kalshi's per-order accumulator can make realized fees up to $0.01 lower). UNKNOWN fee_type 'flat': modelled as quadratic. fee_multiplier semantics from secondary sources.
  Kalshi out-of-bounds price=1.05 (100c): -0.36
  Polymarket out-of-bounds price=1.05 (100c): -0.0525

  === F4: Polymarket exponent=2 formula vs pre-V2 formula ===
  100 @ $0.50, rate=0.25, exp=2: polymarketFeeModel = 1.5625 | pre-V2 (C*p*r*(p(1-p))^2) = 0.78125
  ```
- **Confidence:** **High** (confirmed against primary Kalshi OpenAPI docs and Polymarket changelog/fees docs; none of these trigger on standard in-range `[0, 1]` prices on active `exponent = 1` / `quadratic*` series without event overrides).

---

## Checked and Found Correct

- **YES/NO orderbook normalization & `buyLadder` (`engine.ts:58-64`, `kalshi.ts:220-229`, `polymarket.ts:206-217`):** Kalshi `no_dollars` bids are correctly inverted via `1 - p` to sorted ascending YES asks; `buyLadder(book, "NO")` correctly maps YES bids to ascending NO asks at `1 - bid` and filters out `size <= 0`.
- **`b.inverted` side pairing (`engine.ts:105-110`):** When `b.inverted` is `true` (`YES_a ⇔ NO_b`), `yesA_noB` buys YES on both A and B and `noA_yesB` buys NO on both A and B, guaranteeing a `$1` payout per contract pair.
- **Core arbitrage arithmetic on single-level fills (`engine.ts:148, 155-173`):** `cost = costA + costB`, `netProfit = n - cost - fees`, `netReturn = netProfit / (cost + fees)`, simple annualization `(netReturn * 365) / days` guarded by `days > 1/24`, `vwapA`/`vwapB`, and `levelsUsed()` (accounting for both partial and exhausted levels) are all mathematically sound.
- **Price passed to `FeeModel` for NO legs (`engine.ts:147`, `confirm-gaps.ts:81-82`):** `engine.ts` passes the actual bought-leg VWAP (`1 - yesBid` for NO legs) to `feeA`/`feeB`. In `confirm-gaps.ts`, `kFee(1 - q.bidClose)` passes the NO price, and `pFee(yesPx)` equals `pFee(1 - yesPx)` by symmetry of $p(1-p)$.
- **Snapshot skew & `unsafeDirections` gating in `findArb` (`engine.ts:185-193`):** Rejects book pairs with `|bookA.ts - bookB.ts| > maxSkewMs` (default 10s) and skips `pair.unsafeDirections` unless `includeUnsafe` is set.
- **Kalshi fee formulas & `fee_type` multipliers (`fees.ts:68-69, 77-84`):** Verified directly against `https://docs.kalshi.com/api-reference/market/get-series.md` (`quadratic`: taker `0.07`, maker `0`; `quadratic_with_maker_fees`: taker `0.07`, maker `0.0175`; `quadratic_with_combo_maker_fees`: taker `0.07`, maker `0.5 * taker` — previously marked `[UNVERIFIED]` in `fees.ts` and now confirmed accurate from Kalshi's OpenAPI spec; `fee_multiplier` scales the formula).
- **Polymarket fee formula at `exponent = 1` (`fees.ts:110, 113-125`):** Verified directly against `https://docs.polymarket.com/trading/fees.md` (`C * feeRate * p * (1 - p)`, makers `0` when `takerOnly = true`, `feesEnabled = false -> 0`, rounded to 5 decimal places with `0.00001 USDC` minimum). Matches Polymarket's published 100-share fee tables across all prices and both active rates (`0.01` and `0.05`).
- **Polymarket trade side inference & sign algebra in `confirm-gaps.ts` (`confirm-gaps.ts:72-74, 80-82, 91`):** Verified against `https://data-api.polymarket.com/v2/openapi.json` (`taker_only` defaults to `true`, so each fill is served once on its taker side; `size` is in shares, `timestamp` is epoch seconds). For non-inverted pairs, `(isYes && SELL) || (!isYes && BUY)` correctly implies a resting YES bid `>= yesPx`, and the opposite implies a resting YES ask `<= yesPx`; `capital = 1 - edge` equals `cost + fees` for the worst of `[before, after]`.
- **UTC timestamp convention (`kalshi.ts:268`, `polymarket.ts:312`, `confirm-gaps.ts:94`):** Kalshi `end_period_ts * 1000` (bar END time, UTC ms) and Polymarket `timestamp * 1000` (UTC ms) are in matching units and time zone (UTC); `hitDays` uses UTC ISO dates consistently.

---

## Things I Could Not Check

- **Kalshi fee-schedule PDF (`https://kalshi.com/docs/kalshi-fee-schedule.pdf`):** Returned HTTP 429 on HEAD check; taker/maker coefficients (`0.07`, `0.0175`, `0.5` combo maker multiplier) and rounding mechanics were instead verified from `docs.kalshi.com/getting_started/fee_rounding.md` and `docs.kalshi.com/api-reference/market/get-series.md`.
- **Exact Polymarket rounding tie-break mode and buy-order fee currency (shares vs USDC):** `https://docs.polymarket.com/trading/fees.md` states *"Fees are rounded to 5 decimal places. The smallest fee charged is 0.00001 USDC. Anything smaller rounds to zero"* without specifying half-up vs floor/ceil (difference `≤ $0.00001`/order) or whether Protocol V2 buy fees are deducted in shares vs USDC (`docs.polymarket.com/changelog/predictions.md` references `entryFeesUsdc` on positions, but `trading/fees.md` does not state buy-side token deduction mechanics). If buy fees on a market are deducted in outcome shares rather than USDC, hedging equal gross contracts leaves a small share shortfall (`C * rate * (1 - p)`) unless the Polymarket leg is scaled up by `1 / (1 - rate * (1 - p))`.
- **Exact historical Polymarket Economics rate before 2026-11-20 from a primary Polymarket page:** `https://docs.polymarket.com/programs/fee-and-rebate-changes-november-2026` HTTP 308 redirects to `/trading/fees`, and `changelog/predictions.md` confirms Economics fees started 2026-03-30 and changed 2026-11-20 23:59 UTC without printing the old numeric table; the prior `0.05` rate was cross-checked across multiple independent secondary sources (and is consistent with the 2026-11-20 change being an 80% fee cut).
- **Live SQLite data & historical impact magnitudes:** Per ground rules, I did not access the SQLite database, did not run `confirm-gaps.ts` or the collector, and did not read anything under `research/reports/` or `research/HANDOFF.md`. Consequently, I could not quantify how many historical trades in the local DB fall before 2026-11-20, hit stale Kalshi bars, or suffer `INSERT OR IGNORE` deduplication on identical-size/price fills within one Polygon transaction (`db.ts:47`).
- **Live Kalshi event-level fee overrides (`GET /events/fee_changes`):** Not queried against the live exchange API.
