# Test N (pilot): Kalshi vs Novig Sports Game-Winner Books (2026-12-09/10)

**Verdict: no signal** (against the pre-declared reading in [`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md#L505-L544): signal requires at least three games each showing a confirmed lock worth `$5.00` or more, or any single game showing a confirmed lock worth `$20.00` or more; **0 candidate locks** and **0 confirmed locks** occurred across 95 complete sweeps of 58 paired games).

*Read-only forward pilot recorded 2026-12-09 22:52 UTC through 2026-12-10 01:52 UTC using public unauthenticated endpoints only. Every number below is traceable to `C:\Users\Ryanp\Projects\research-ideas-data\novig-kalshi\score.json` (scored from `pairs.json`, `sweeps.jsonl.gz`, `candidates.jsonl`, `record-meta.json`, and `request-state.json`). This report is informational and does not recommend any trade.*

---

## 1. Summary of Results

| Metric | Value | Source in `score.json` |
|---|---|---|
| Pre-declared verdict | **no signal** | `verdict` |
| Paired games recorded | **58** (`32` NCAAB, `23` NCAAWB, `3` NHL; `0` NBA in window) | `pairsSummary.pairedCount`, `pairedByLeague` |
| Dropped Novig events in window | **10** (`8` no open Novig MONEY market; `2` ATP no Kalshi match) | `pairsSummary.droppedCount`, `droppedByReason` |
| Complete sweeps | **95** (`5,510` pair snapshots; `5,288` valid; `222` Novig 404 after finish) | `recordingSummary` |
| Sweep duration (all 58 pairs) | min **72.9s**, median **73.2s**, mean **73.4s**, p90 **73.7s**, max **79.0s** | `recordingSummary.sweepDurationMs` |
| Cross-venue book timestamp skew | min **35 ms**, median **90 ms**, mean **152 ms**, p90 **322 ms**, max **4,126 ms** | `recordingSummary.bookSkewMs` |
| Share of sweeps with a gross cross (< $1.00 before fees) | **35 / 95 (36.84%)** | `crossesAndLocksSummary.shareOfSweepsWithGrossCross` |
| Share of valid pair snapshots with a gross cross | **45 / 5,288 (0.85%)** | `crossesAndLocksSummary.shareOfPairSnapshotsWithGrossCross` |
| Candidate locks (< $1.00 after fees at read 1) | **0** (and **0** under scheduled-start-time fee sensitivity) | `crossesAndLocksSummary.candidateLocksLogged`, `statusFeeSensitivity` |
| Confirmed locks (6–20s read 2, fresh Novig book) | **0** (`0` games >= $5; `0` games >= $20) | `predeclaredRule` |
| Locks seen once and gone at read 2 / rejected stale | **0** / **0** | `crossesAndLocksSummary.locksGoneAtRead2`, `locksRejectedStale` |
| Smallest gross pair cost observed | **$0.9950** before start; **$0.9700** after start (`NJIT @ FDU`, +74 min) | `crossesAndLocksSummary.byScheduledStartTime` |
| Smallest after-fee pair cost observed | **$1.0030** before start; **$1.0022** after start | `crossesAndLocksSummary.byScheduledStartTime` |
| Requests / errors / 429s | Novig: **5,659** reqs, **224** errors, **0** 429s; Kalshi: **5,565** reqs, **0** errors, **0** 429s | `recordingSummary.hosts` |

---

## 2. Pairs Found and Dropped (Written Before Any Book Was Read)

`pairs.ts` scanned Novig open events starting in `[2026-12-09T23:00:00Z, 2026-12-10T04:00:00Z]` and matched them against Kalshi open two-outcome game-winner series (`KXNCAAMBGAME`, `KXNCAAWBGAME`, `KXNHLGAME`, `KXATPMATCH`) using team names, game date/start time, outcome count (2 on both venues), and published rules, writing `pairs.json` with `booksReadBeforeWritingPairs: 0`. No NBA games were scheduled inside the 23:00–04:00 UTC window on Dec 9–10.

### Pairs by league

| League | Kalshi Series | Kalshi Fee Type / Mult | Novig Events in Window | Paired | Dropped |
|---|---|---|---:|---:|---:|
| Men's College Basketball (`NCAAB`) | `KXNCAAMBGAME` | `quadratic_with_maker_fees` / `1` | 35 | 32 | 3 |
| Women's College Basketball (`NCAAWB`) | `KXNCAAWBGAME` | `quadratic` / `1` | 28 | 23 | 5 |
| Hockey (`NHL`) | `KXNHLGAME` | `quadratic_with_maker_fees` / `1` | 3 | 3 | 0 |
| Tennis (`ATP`) | `KXATPMATCH` | `quadratic_with_maker_fees` / `1` | 2 | 0 | 2 |
| **Total** | | | **68** | **58** | **10** |

All 58 paired games are two-outcome full-game winner markets (overtime/shootout included on both venues; no draw outcome possible in basketball or NHL). On Novig, every paired market carried `marketType: "MONEY"`, `voids: "FMV"`, and `fee: { preGame: { coefficient: "0.03" }, live: { coefficient: "0.06" } }`. On Kalshi, every paired series had `fee_multiplier: 1` (confirming `0.07 * p * (1 - p)` taker fees) and resolved YES to the official final winner including overtime, with postponed games starting within 48 hours remaining open and cancelled games resolving to a fair price.

### Dropped games (10)

| League | Start (UTC) | Event | Drop Reason |
|---|---|---|---|
| NCAAWB | 23:00 | American University @ Virginia | `no_open_novig_money_market` |
| NCAAWB | 23:30 | Milwaukee @ Michigan State | `no_open_novig_money_market` |
| NCAAWB | 00:00 | SIU Edwardsville @ Oklahoma | `no_open_novig_money_market` |
| NCAAWB | 00:00 | Northern Kentucky @ Indiana | `no_open_novig_money_market` |
| NCAAB | 00:30 | New Hampshire @ Marquette | `no_open_novig_money_market` |
| NCAAB | 01:00 | Arkansas Pine Bluff @ Murray State | `no_open_novig_money_market` |
| NCAAWB | 01:30 | South Carolina State @ Colorado State | `no_open_novig_money_market` |
| NCAAB | 02:00 | Incarnate Word @ Gonzaga | `no_open_novig_money_market` |
| ATP | 04:00 | Max Purcell @ Yaroslav Demin Round of 16 | `no_matching_kalshi_event` |
| ATP | 04:00 | Marat Sharipov @ Filip Peliwo Round of 16 | `no_matching_kalshi_event` |

No pair was dropped for an overtime or winner rule discrepancy.

---

## 3. Sweeps, Timing, Requests, and Errors

- **Recording span:** Sweep 1 started at `2026-12-09T22:52:20Z` (restarted cleanly at `22:56:10Z` after fixing the Novig status-query string); Sweep 95 ended at `2026-12-10T01:52:10Z` (`~3` hours elapsed, stopping cleanly on `kalshi_sweep_budget_exhausted` with 435 Kalshi requests still unused beneath the 6,000 cap).
- **Sweeps:** **95 complete sweeps** (`58 / 58` pairs attempted in every sweep; `5,510` pair snapshots total).
- **Sweep time:** min **72.95 s**, median **73.22 s**, mean **73.42 s**, p90 **73.74 s**, max **78.96 s** (all under 90 seconds; no pairs were dropped). Inter-sweep pacing spaced sweeps ~`112 s` apart on average so the 6,000-request Kalshi budget covered the full three-hour window.
- **Book synchronization skew:** median **90 ms** (mean **152 ms**, p90 **322 ms**, max **4,126 ms**) between Novig and Kalshi book receipts for the same pair, with strictly one HTTP request in flight at a time and `>= 1,250 ms` spacing per host.
- **Requests and errors by host (cumulative across `pairs.ts` and `record.ts`):**
  - `api.novig.com`: **5,659** requests (cap `12,000`), **0** HTTP 429s, **0** HTTP 401/403/451, **224** errors total:
    - `2` HTTP `400 INVALID_QUERY` at `22:52:20Z` and `22:54:13Z` from passing unsupported `CLOSED` in the event-status filter (fixed before sweep 2).
    - `222` HTTP `404 MARKET_NOT_FOUND` on `/book` occurring `110` to `171` minutes after scheduled tipoff (median `147` minutes), as finished games settled and Novig removed them from the active catalog.
  - `api.elections.kalshi.com`: **5,565** requests (cap `6,000`), **0** HTTP 429s, **0** HTTP 401/403/451, **0** errors.
- **Disk and data footprint:** C: free space stayed above `12.0 GiB` at every 30-minute check (`13.54 GiB` start -> `12.07 GiB` end; limit `10.0 GiB`). Data directory size is **9.82 MB** (limit `300 MB`).

---

## 4. Gross Crosses, Candidate Locks, and Confirmed Locks

- **Gross crosses (pair cost `< $1.00` before fees):**
  - **35 of 95 sweeps (`36.84%`)** had at least one pair with gross cost `< $1.00`.
  - **45 of 5,288 valid pair snapshots (`0.85%`)** had a gross cross:
    - **26 of 2,801** valid two-sided snapshots before scheduled start (`0.93%`), every single one at `$0.9950` (a `0.5¢` gross cross from Novig's `0.5¢` tick grid against Kalshi's `1¢` grid).
    - **19 of 2,159** valid two-sided snapshots at or after scheduled start (`0.88%`), mostly `$0.9950`–`$0.9990`, with two wider live crosses on `NJIT @ Fairleigh Dickinson` (`NCAAWB`) at `+70` and `+74` minutes after tipoff (`$0.9750` and `$0.9700`).
- **Candidate locks (pair cost `< $1.00` after both venues' taker fees):** **0**.
- **Confirmed locks:** **0** (`0` games >= `$5.00`, `0` games >= `$20.00`). Because 0 candidate locks occurred, no confirmed-lock arithmetic table has entries; for context, the three closest after-fee snapshots across the entire evening (all non-locks from `crossesAndLocksSummary.closestNetSnapshots`) were:
  1. `NCAAB:KXNCAAMBGAME-26DEC09AMERGW` (American @ George Washington, sweep 57, `+40 min` after start): gross `$1.0010`, net after fees **`$1.002229`** (deep favorite/underdog tail where `p(1-p)` is small).
  2. `NCAAB:KXNCAAMBGAME-26DEC09EMUTOL` (Eastern Michigan @ Toledo, sweep 77, `+78 min` after start): gross `$1.0010`, net after fees **`$1.002235`**.
  3. `NCAAWB:KXNCAAWBGAME-26DEC09NJITFDU` (NJIT @ Fairleigh Dickinson, sweep 75, `+74 min` after start): gross **`$0.9700`** (deepest gross cross of the evening), net after live fees (`0.06` Novig + `0.07` Kalshi) **`$1.002616`** — fees (`3.26¢`) still exceeded the `3.0¢` gross cross.
- **Note on event-status refresh truncation and sensitivity:** During sweeps 2–95, `record.ts` polled `GET /v3/public/catalog/events?league=NCAAB,NCAAWB,NHL&status=OPEN_PREGAME,OPEN_INGAME&limit=200`. Because those three leagues combined exceeded 200 open events (`243` total) and the response did not paginate via `nextCursor`, events outside the returned 200 were marked `NOT_OPEN` (`4,149` snapshots: `1,697` before scheduled start and `2,674` at/after scheduled start), causing `lock.ts` to apply the conservative live fee (`0.06`). Re-scoring all `5,288` snapshots in `score.ts` using scheduled start time (`0.03` before `startsTs`, `0.06` at/after `startsTs`) still produces **0 candidate locks** (`statusFeeSensitivity.locksIfTimeBasedPregame003Live006 = 0`). Even in a counterfactual applying the `0.03` pre-game fee to live games, only the two live `NJIT @ Fairleigh Dickinson` snapshots (`+70` and `+74 min`) would cross `$1.00` (which is invalid in live play where Novig charges `0.06`).

### Phase summary (`score.json`)

| Phase Definition | Valid Book Pairs | Gross Crosses | Share Gross Cross | Smallest Gross Cost | Smallest Net Cost | Candidate Locks |
|---|---:|---:|---:|---:|---:|---:|
| Recorded status: `pregame` (`OPEN_PREGAME`) | 1,137 | 6 | 0.53% | $0.9950 | $1.0030 | 0 |
| Recorded status: `live` (`OPEN_INGAME`) | 1 | 0 | 0.00% | $1.0000 | $1.0323 | 0 |
| Recorded status: `unknown` (`NOT_OPEN`, `0.06` fee) | 3,822 | 39 | 1.02% | $0.9700 | $1.0022 | 0 |
| Scheduled time: **before start** (`0.03` Novig fee) | 2,801 | 26 | 0.93% | $0.9950 | $1.0030 | 0 |
| Scheduled time: **at/after start** (`0.06` Novig fee) | 2,159 | 19 | 0.88% | $0.9700 | $1.0022 | 0 |

*(Valid book pairs counts snapshots where at least one direction had resting asks on both venues; `328` snapshots had one empty side during live blowouts or pre-tip.)*

---

## 5. Per-Game Smallest Pair Cost (Before Fees and After Fees, Pre-Game vs Live)

Values below come from `perGame[].beforeScheduledStart` (`< startsTs`, Novig `0.03` fee) and `perGame[].atOrAfterScheduledStart` (`>= startsTs`, Novig `0.06` fee) in `score.json`. Games starting at `02:00`–`03:00 UTC` had no live snapshots because recording ended at `01:52 UTC`. `GX` is the total count of gross crosses (`< $1.00` before fees) for that game.

| League | Start (UTC) | Game | Pre Obs | Pre Min Gross | Pre Min Net | Live Obs | Live Min Gross | Live Min Net | GX |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| NCAAB | 23:00 | Georgia Southern @ Wofford | 4 | $1.0050 | $1.0267 | 65 | $0.9950 | $1.0076 | 2 |
| NCAAB | 23:00 | West Virginia @ Pittsburgh | 4 | $1.0050 | $1.0292 | 54 | $1.0000 | $1.0054 | 0 |
| NCAAWB | 23:00 | Dartmouth @ UMass Lowell | 3 | $1.0050 | $1.0300 | 64 | $1.0100 | $1.0286 | 0 |
| NCAAWB | 23:00 | Brown @ New Hampshire | 3 | $1.0200 | $1.0446 | 68 | $1.0000 | $1.0098 | 0 |
| NCAAWB | 23:00 | New Haven @ Boston University | 3 | $1.0150 | $1.0376 | 56 | $1.0000 | $1.0160 | 0 |
| NCAAWB | 23:00 | Eastern Michigan @ Duquesne | 3 | $1.0350 | $1.0497 | 64 | $1.0040 | $1.0054 | 0 |
| NCAAWB | 23:00 | Appalachian State @ Virginia Tech | 3 | $1.0030 | $1.0049 | 6 | $1.0040 | $1.0063 | 0 |
| NCAAWB | 23:00 | Fairfield @ Maine | 3 | $1.0100 | $1.0159 | 37 | $1.0090 | $1.0120 | 0 |
| NCAAB | 23:30 | Eastern Illinois @ Kansas City | 19 | $1.0000 | $1.0134 | 62 | $1.0000 | $1.0047 | 0 |
| NCAAB | 23:30 | Michigan @ Rutgers | 19 | $1.0000 | $1.0210 | 72 | $0.9950 | $1.0066 | 2 |
| NCAAB | 23:30 | Rider @ Georgetown | 19 | $1.0050 | $1.0068 | 34 | $1.0050 | $1.0060 | 0 |
| NCAAWB | 23:30 | Austin Peay @ Bellarmine | 19 | $1.0060 | $1.0082 | 69 | $1.0040 | $1.0068 | 0 |
| NHL | 00:00 | Detroit Red Wings @ New Jersey Devils | 35 | $1.0000 | $1.0233 | 60 | $1.0000 | $1.0062 | 0 |
| NCAAB | 00:00 | James Madison @ North Carolina A&T | 35 | $1.0000 | $1.0235 | 54 | $1.0000 | $1.0073 | 0 |
| NCAAB | 00:00 | American University @ George Washington | 35 | $1.0000 | $1.0083 | 36 | $0.9990 | $1.0022 | 1 |
| NCAAB | 00:00 | Western Michigan @ Massachusetts | 35 | $1.0000 | $1.0244 | 60 | $1.0000 | $1.0204 | 0 |
| NCAAB | 00:00 | Kent State @ Central Michigan | 35 | $1.0050 | $1.0284 | 56 | $0.9950 | $1.0066 | 1 |
| NCAAB | 00:00 | Purdue Fort Wayne @ Xavier | 35 | $1.0020 | $1.0030 | 34 | $1.0050 | $1.0060 | 0 |
| NCAAB | 00:00 | Coastal Carolina @ East Carolina | 35 | $1.0050 | $1.0263 | 60 | $1.0000 | $1.0275 | 0 |
| NCAAB | 00:00 | The Citadel @ Georgia Tech | 35 | $1.0050 | $1.0122 | 60 | $0.9990 | $1.0035 | 1 |
| NCAAB | 00:00 | North Dakota @ SIU Edwardsville | 35 | $1.0050 | $1.0292 | 60 | $1.0000 | $1.0088 | 0 |
| NCAAB | 00:00 | Kennesaw State @ Georgia State | 35 | $1.0000 | $1.0250 | 60 | $1.0000 | $1.0282 | 0 |
| NCAAB | 00:00 | St. Bonaventure @ Siena | 35 | $1.0050 | $1.0296 | 60 | $0.9950 | $1.0256 | 1 |
| NCAAB | 00:00 | Eastern Michigan @ Toledo | 35 | $1.0050 | $1.0292 | 54 | $0.9950 | $1.0022 | 1 |
| NCAAB | 00:00 | NJIT @ New Haven | 35 | $0.9950 | $1.0200 | 60 | $0.9950 | $1.0032 | 4 |
| NCAAB | 00:00 | Jacksonville @ South Florida | 35 | $1.0030 | $1.0077 | 60 | $1.0000 | $1.0126 | 0 |
| NCAAWB | 00:00 | Connecticut @ Notre Dame | 35 | $0.9950 | $1.0185 | 60 | $1.0000 | $1.0110 | 4 |
| NCAAWB | 00:00 | Coppin State @ Long Island University | 35 | $1.0000 | $1.0240 | 60 | $1.0050 | $1.0173 | 0 |
| NCAAWB | 00:00 | Jacksonville @ North Carolina State | 0 | — | — | 16 | $1.0070 | $1.0098 | 0 |
| NCAAWB | 00:00 | NJIT @ Fairleigh Dickinson | 35 | $1.0150 | $1.0332 | 56 | $0.9700 | $1.0026 | 2 |
| NCAAWB | 00:00 | Indiana State @ Eastern Illinois | 35 | $1.0100 | $1.0320 | 52 | $0.9950 | $1.0124 | 1 |
| NHL | 00:30 | Toronto Maple Leafs @ Dallas Stars | 51 | $0.9950 | $1.0190 | 44 | $0.9950 | $1.0259 | 2 |
| NCAAB | 00:30 | UT Martin @ North Alabama | 51 | $1.0050 | $1.0277 | 44 | $1.0000 | $1.0185 | 0 |
| NCAAB | 00:30 | UT Arlington @ Stephen F. Austin | 51 | $0.9950 | $1.0138 | 44 | $1.0000 | $1.0154 | 3 |
| NCAAB | 00:30 | Campbell @ Davidson | 51 | $1.0050 | $1.0164 | 44 | $0.9950 | $1.0148 | 1 |
| NCAAWB | 00:30 | Louisiana @ McNeese | 51 | $1.0000 | $1.0250 | 44 | $0.9950 | $1.0232 | 1 |
| NCAAWB | 00:30 | SMU @ Tulsa | 51 | $1.0050 | $1.0298 | 44 | $0.9950 | $1.0150 | 1 |
| NCAAB | 01:00 | Queens University @ Baylor | 67 | $1.0020 | $1.0039 | 28 | $1.0000 | $1.0057 | 0 |
| NCAAB | 01:00 | Southeast Missouri State @ Southern Illinois | 67 | $1.0050 | $1.0179 | 28 | $1.0000 | $1.0116 | 0 |
| NCAAWB | 01:00 | Utah State @ Utah Valley | 67 | $1.0050 | $1.0190 | 28 | $1.0000 | $1.0219 | 0 |
| NCAAWB | 01:00 | Southeastern Louisiana @ Tulane | 67 | $1.0090 | $1.0107 | 28 | $1.0050 | $1.0120 | 0 |
| NCAAWB | 01:00 | Nevada @ Denver | 67 | $1.0000 | $1.0250 | 28 | $1.0000 | $1.0324 | 0 |
| NCAAWB | 01:00 | Iowa State @ Iowa | 67 | $1.0000 | $1.0056 | 28 | $0.9990 | $1.0107 | 1 |
| NCAAWB | 01:00 | Northern Iowa @ Minnesota | 67 | $1.0090 | $1.0107 | 22 | $1.0000 | $1.0098 | 0 |
| NCAAB | 01:30 | Michigan State @ Maryland | 83 | $1.0000 | $1.0228 | 12 | $0.9950 | $1.0244 | 1 |
| NCAAB | 01:30 | Robert Morris @ Duquesne | 83 | $1.0050 | $1.0192 | 12 | $1.0000 | $1.0204 | 0 |
| NCAAWB | 01:30 | Kansas City @ Air Force | 83 | $1.0050 | $1.0240 | 12 | $1.0150 | $1.0415 | 0 |
| NCAAB | 02:00 | California Baptist @ Utah | 95 | $1.0000 | $1.0099 | 0 | — | — | 0 |
| NCAAB | 02:00 | Cal State Northridge @ Fresno State | 95 | $1.0050 | $1.0297 | 0 | — | — | 0 |
| NCAAB | 02:00 | Northeastern @ Boston College | 95 | $1.0050 | $1.0122 | 0 | — | — | 0 |
| NCAAWB | 02:00 | Pepperdine @ California Baptist | 95 | $1.0050 | $1.0280 | 0 | — | — | 0 |
| NCAAWB | 02:00 | Idaho @ Long Beach State | 95 | $1.0030 | $1.0051 | 0 | — | — | 0 |
| NCAAWB | 02:00 | Louisville @ Kentucky | 95 | $0.9950 | $1.0178 | 0 | — | — | 11 |
| NHL | 02:30 | San Jose Sharks @ Los Angeles Kings | 95 | $0.9950 | $1.0177 | 0 | — | — | 4 |
| NCAAB | 02:30 | Prairie View A&M @ Pepperdine | 95 | $1.0040 | $1.0087 | 0 | — | — | 0 |
| NCAAB | 03:00 | Loyola Marymount @ Nevada | 95 | $1.0050 | $1.0141 | 0 | — | — | 0 |
| NCAAB | 03:00 | Utah State @ BYU | 95 | $1.0000 | $1.0221 | 0 | — | — | 0 |
| NCAAB | 03:00 | New Mexico State @ Saint Mary's | 95 | $1.0050 | $1.0105 | 0 | — | — | 0 |

---

## 6. Novig Book Staleness

- **Cache headers:** Every valid Novig `/book` response (`5,288 / 5,288`, `100%`) returned `cache-control: public, max-age=5, stale-while-revalidate=5`, `x-cache: Miss from cloudfront`, and no `Age` header (`ageHeaderPresent: 0`). Because each pair was polled roughly once every `112 s` (well past the 10-second `max-age + stale-while-revalidate` window), CloudFront fetched fresh from origin on every sweep.
- **Sequence-number progression across consecutive sweeps (`5,230` consecutive comparisons):**
  - Strictly advanced (`seq2 > seq1`): **5,229 / 5,230 (`99.98%`)**.
  - Unchanged (`seq2 === seq1`): **1 / 5,230 (`0.02%`)**, occurring `> 10 s` apart (`seqUnchangedPast10s: 1`, `seqUnchangedWithin10s: 0`).
  - Regressed (`seq2 < seq1`): **0 / 5,230 (`0.00%`)**.
- **Confirmation re-reads:** Because `0` candidate locks fired, `0` confirmation re-reads were needed (`0` rejected for staleness).

---

## 7. Depth at the Best Prices

Displayed contract size at the best executable ask price (both outcomes pooled; Novig `qty / 100`, Kalshi `orderbook_fp` contracts), from `depthAtBestPrices` in `score.json`:

| Slice | Venue | Observations | Min | Median | Mean | P90 | Max |
|---|---|---:|---:|---:|---:|---:|---:|
| **All snapshots** | Novig | 10,207 | 0.01 | 810.18 | 3,781.12 | 10,276.81 | 346,833.00 |
| **All snapshots** | Kalshi | 10,093 | 0.01 | 5,069.46 | 25,769.63 | 58,327.87 | 1,481,601.08 |
| Before scheduled start | Novig | 5,616 | 0.28 | 1,711.51 | 4,159.05 | 10,370.64 | 119,510.72 |
| Before scheduled start | Kalshi | 5,637 | 0.01 | 10,520.29 | 27,044.47 | 59,703.40 | 600,354.94 |
| At/after scheduled start (live) | Novig | 4,591 | 0.01 | 500.00 | 3,318.81 | 9,606.65 | 346,833.00 |
| At/after scheduled start (live) | Kalshi | 4,456 | 0.01 | 1,961.50 | 24,156.92 | 47,574.03 | 1,481,601.08 |
| **NHL** (3 games) | Novig | 570 | 0.28 | 7,472.43 | 11,878.60 | 27,242.55 | 119,510.72 |
| **NHL** (3 games) | Kalshi | 556 | 0.39 | 44,512.89 | 88,798.11 | 286,552.07 | 600,354.94 |
| **NCAAB** (32 games) | Novig | 5,815 | 0.01 | 3,091.65 | 4,982.69 | 11,071.24 | 346,833.00 |
| **NCAAB** (32 games) | Kalshi | 5,697 | 0.01 | 13,590.39 | 34,428.19 | 65,283.90 | 1,481,601.08 |
| **NCAAWB** (23 games) | Novig | 3,822 | 0.01 | 197.76 | 745.35 | 2,000.00 | 13,344.50 |
| **NCAAWB** (23 games) | Kalshi | 3,840 | 0.01 | 265.28 | 3,797.86 | 6,800.00 | 66,304.93 |

Depth shrinks substantially once games start (Novig median drops from `1,712` to `500` contracts; Kalshi median drops from `10,520` to `1,962` contracts), and `NCAAWB` is roughly an order of magnitude thinner than `NCAAB` and `NHL`, yet both venues remained aligned inside taker fees across all three leagues.

---

## 8. Conservative Readings Chosen Where the Pre-Declared Text Was Ambiguous

In line with the rule to take the reading worse for the idea wherever the specification left room for interpretation:

1. **Single Kalshi ticker per two-outcome game:** Kalshi lists two complementary tickers per game (one YES for Team 0, one YES for Team 1). We read one ticker (`km0`, where YES = Novig outcome 0 and NO = Novig outcome 1) rather than cherry-picking the better ask across both Kalshi tickers. This also halved Kalshi requests per sweep so all 58 games fit within the 6,000-request cap.
2. **Whole contracts per price level:** Both venues display fractional contract sizes (`qty / 100` on Novig; `orderbook_fp` decimals on Kalshi). We floored each level's available size to whole integer contracts (`Math.floor(qty)`), discarding sub-1-contract dust rather than carrying fractional remainders across levels.
3. **Kalshi multi-level cent rounding:** When walking multiple price levels on Kalshi, we applied Kalshi's `ceil` to the nearest cent per filled Kalshi price level (`sum_i ceil(0.07 * p_i * (1 - p_i) * q_i * 100) / 100`). This is identical to whole-order rounding on single-level fills and at most `$0.01` per additional price level more conservative on multi-level fills.
4. **Unknown or missing Novig event status:** Whenever Novig's status was not explicitly `OPEN_PREGAME`, `novigFeeCoefficient` applied the higher live coefficient (`0.06`). (The sensitivity check confirmed `0` candidate locks even when pre-start snapshots are scored at `0.03`.)
5. **Same-direction confirmation and strict freshness:** `evaluateConfirmation` required the lock at `read2` (`6–20 s` later) to remain profitable in the same direction as `read1`, using exclusively `read2`'s prices, sizes, and status; an unchanged `seq` counted as fresh only when no cache header indicated `STALE`/`HIT` without proof of post-`read1` origin time and either `x-cache` proved an origin fetch (`Miss from cloudfront`) or the delay exceeded the `max-age + stale-while-revalidate` cache window (`10 s`, with the recorder targeting `12 s`).

---

## 9. Limitations

- **One evening, no NBA games:** Dec 9–10 23:00–04:00 UTC contained `NCAAB`, `NCAAWB`, and `NHL` only (no NBA games in the window, and no tennis matches listed on Kalshi).
- **112-second average sweep cadence:** With 58 pairs and a 6,000-request Kalshi cap over 3 hours, each game was sampled once every `~112 s`. Sub-minute transient live crosses (e.g., immediately after a turnover, goal, or 3-pointer) could appear and vanish between sweeps — though even if they did, a 5-second public edge cache and the pre-declared 6–20 second confirmation requirement already bar sub-second latency races.
- **Event-status pagination truncation during recording:** As noted in Section 4, `fetchNovigStatuses` queried three leagues together with `limit=200` and missed events beyond the first 200, tagging `4,149` snapshots as `NOT_OPEN` (`0.06` fee). Sensitivity scoring against `startsTs` confirmed `0` candidate locks under `0.03` pre-game / `0.06` live fees, so the verdict is unaffected, though any future run should query event statuses per league or paginate cleanly.
- **Cancellation basis risk:** As noted in the pre-declared limits, Novig settles cancelled games at fair market value (`voids: FMV`) while Kalshi applies its own 48-hour postponement / fair-price rule; a nominal lock would not be risk-free if a game were cancelled.
- **Public REST cache:** Novig's public `/book` endpoint advertises `max-age=5, stale-while-revalidate=5`; displayed levels are not guaranteed fillable against faster WebSocket participants.

---

## 10. Commands to Reproduce

Run from `research/`:

```powershell
# 1. Typecheck and run unit tests for pure fee/walk/confirmation logic
npm run typecheck
node --import tsx --test src/novig/*.test.ts

# 2. Discover and write pairs.json (reads catalog/rules only, zero books)
npx tsx scripts/novig-kalshi/pairs.ts

# 3. Record bounded foreground sweeps (at most 3h and no later than 2026-12-10 03:30 UTC)
npx tsx scripts/novig-kalshi/record.ts

# 4. Score recorded files offline and write score.json
npx tsx scripts/novig-kalshi/score.ts
```

---

## Check by the main agent (2026-12-10)

**What I verified.** `npm run typecheck` is clean; the 13 tests in `src/novig` and the full suite (271 tests)
pass; no process of the agent's was left running. `pairs.json` was written at 22:51:01 UTC and the first book
was read at 22:52:21 UTC. I re-scored the raw sweeps with my own script, written without the agent's module
(output in `research-ideas-data/novig-kalshi/check-main-output.txt`):

| | Agent | Mine |
|---|---|---|
| Valid pair snapshots | 5,288 | 5,288 |
| Before / after scheduled start | 2,801 / 2,159 | 2,801 / 2,159 |
| Crosses before fees, before / after start | 26 / 19 | 26 / 19 |
| Sweeps with a cross before fees | 35 of 95 | 35 of 95 |
| Locks after fees (0.03 before start, 0.06 after) | 0 | 0 |
| Smallest cost after fees, before start | $1.0030 | $1.0030 |
| Smallest cost after fees, after start | $1.0022 | $1.0013 |

The last row differs because mine is per contract before Kalshi's rounding up to the cent and the agent's is
after it; both are above $1.00. The team orientation is right in all 58 pairs (the median gap between Novig's
and Kalshi's mid price for the same team is at most 0.75 cents in every pair), and Novig's order lists are
bids (the two best bids never sum above $1.00 in 4,919 books).

**What the pilot did not measure.** The recorder read one of Kalshi's two tickers per game. The report calls
that the conservative reading; it is also a blind spot, because a team can be bought through the other team's
market and the two books are not kept identical. In a spot check of 150 side comparisons at 01:58 to 02:03 UTC
the other ticker was cheaper in 23: by one cent in 18 and by two to four cents in 5, in two cases with more
than 10,000 contracts at that price. The smallest costs above came within 0.1 to 0.3 cents of $1.00, so a
cent on Kalshi's side could have turned some of them into locks. Other limits: no NBA game fell in the window;
the three hours ended at 01:52 UTC, so the eleven games starting at 02:00 UTC or later were never seen live;
each game was read about once every 112 seconds.

**Verdict.** As recorded and by the rule: **no signal**. Because half of Kalshi's prices were not read, this is
weaker than it looks, and I do not count it as evidence that the two venues never cross. A diagnostic that
reads both tickers on the games still open was declared at 02:03 UTC in the pre-declared file and is reported
below when it ends.

### Both-ticker diagnostic (02:04 to 04:15 UTC, December 10; decides nothing)

Recorded with `scripts/novig-kalshi/diagnostic-both-tickers.mjs`, summarised with `diagnostic-summary.mjs`
(output in `research-ideas-data/novig-kalshi/diagnostic/summary.txt`). It stopped at 04:15 UTC, half an hour
before the declared end, when it reached the declared cap of 3,000 Novig requests (5,896 Kalshi requests, no
refusals).

| | |
|---|---|
| Games still open on Novig | 37 (5 of them seen before their scheduled start) |
| Sweeps / readings | 185 / 2,940 (183 before start, 2,757 after) |
| Directions where the second ticker had the cheaper best Kalshi price | 504 of 4,261 (12%) |
| Locks at a first reading | 8, in 5 games, all after the start (1 of them visible with one ticker) |
| Still there at the second reading, 8 seconds later | **0** |
| Smallest cost after fees before start, both tickers / one ticker | $1.0038 / $1.0086 |

The eight first readings showed between $0.07 and $77.86 (four of them above $15). In every one the price
was in the middle of a jump: eight seconds later all three books had moved to the new level and the pair cost
more than $1.00 again. Seven of the eight needed the second ticker, which this script reads 1.25 seconds
after the first, so part of what they show is my own reading order during a jump and not two prices that
stood side by side. Novig's public book can also be up to five seconds old.

**Reading.** With both tickers read, the late games of the same evening still showed no lock that lasted eight
seconds. The second ticker does improve the price about one time in eight, but not by enough to cross fees
while the game is quiet, and during a jump the crossing is gone before a public reader could confirm it.
Capturing it would mean being faster than the people quoting both venues, which is not a contest this project
can win. The evidence before games start is thin (5 games, 183 readings), so the pre-game question is not
fully closed, but nothing here argues for a longer recording.
