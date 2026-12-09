# Test F: Favourites in Live Esports Map Markets, at Quoted Prices

**Verdict: FAIL.** On the complete pre-declared sample (1,000 events / 2,000 markets; 665 entries across 527 matches), the primary strategy returned **−3.831c per contract** (`t = −3.10`, clustered by match), failing the pre-declared pass rule of at least +1.0c per contract, `t >= 2.5`, and a positive mean in each series separately (`KXCS2MAP`: **−4.404c**, `t = −2.44`; `KXDOTA2MAP`: **−3.261c**, `t = −1.93`).

All rules were pre-declared in [`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md) (section "Test F", committed 2026-12-09 04:33 UTC) and the event sample was frozen on disk before any candlestick history was fetched. Every number in this report is traceable to `C:/Users/Ryanp/Projects/research-ideas-data/esports-fav/score.json`. Nothing in this report is a recommendation to trade.

---

## 1. Pass Rule Check

| Criterion | Pre-declared bar | Realized | Status |
| --- | ---: | ---: | --- |
| Complete sample fetched | 2,000 / 2,000 markets | 2,000 / 2,000 | Met |
| Primary entries | >= 300 | 665 | Met |
| Distinct matches | >= 120 | 527 | Met |
| Mean net result per contract | >= +1.000c | −3.831c | Failed |
| Match-clustered t-statistic | >= 2.50 | −3.10 | Failed |
| `KXCS2MAP` mean net result | > 0.000c | −4.404c | Failed |
| `KXDOTA2MAP` mean net result | > 0.000c | −3.261c | Failed |

---

## 2. Sample Construction

Settled markets closing between `2026-11-01T00:00:00Z` and `2026-12-08T00:00:00Z` were listed via `GET /markets?series_ticker=<series>&status=settled&min_close_ts=1793491200&max_close_ts=1796688000&limit=1000`. All 6,882 listed markets (4,958 in `KXCS2MAP`, 1,924 in `KXDOTA2MAP`) used `price_level_structure = "linear_cent"` (1-cent grid). Events were filtered to those whose markets all closed inside the window, settled `yes` or `no`, and were not in Test S (`C:/Users/Ryanp/Projects/research-ideas-data/maker-scale/sample.json`, 240 events across the two series, 60 per series in the November–December window). Remaining events were ordered by the lowercase hex SHA-1 of `event_ticker`, and the first 500 per series were frozen into `sample.json`.

| Stage | `KXCS2MAP` | `KXDOTA2MAP` | Combined |
| --- | ---: | ---: | ---: |
| Raw settled markets listed in window | 4,958 | 1,924 | 6,882 |
| Raw settled events listed in window | 2,479 | 962 | 3,441 |
| Dropped: outside close window | 0 | 0 | 0 |
| Dropped: non-binary settlement (void/other) | 247 | 82 | 329 |
| Dropped: non-1-cent price grid | 0 | 0 | 0 |
| **Events available (in window, yes/no, 1-cent grid)** | **2,232** | **880** | **3,112** |
| Excluded: present in Test S `sample.json` | 60 | 60 | 120 |
| Dropped: unreadable or disagreeing scheduled start time | 5 | 1 | 6 |
| Eligible events before 500-per-series cap | 2,167 | 819 | 2,986 |
| **Events taken (lowest SHA-1, up to 500/series)** | **500** | **500** | **1,000** |
| **Markets taken** | **1,000** | **1,000** | **2,000** |
| Unique matches in frozen sample | 437 | 359 | 796 |

All 6 start-time drops were genuine local-time disagreements between the event ticker and `rules_primary` (zero unreadable tickers, zero unreadable rules, zero DST mismatches):
- `KXCS2MAP-26NOV211300BTFBAKS-1`, `-2` (ticker 13:00 vs rules 10:00 AM EST)
- `KXCS2MAP-26NOV070700DRAMAJS-1`, `-2` (ticker 07:00 vs rules 4:00 AM EST)
- `KXCS2MAP-26NOV011600NTLAG-4` (ticker 16:00 vs rules 4:25 PM EST)
- `KXDOTA2MAP-26NOV200700ANGCH-4` (ticker 07:00 vs rules 4:00 AM EST)

---

## 3. Primary Result

Rule: dense 1-minute carry-forward series from first candle to the last complete minute at or before `close_time`; signal at minute `t` (starting at or after the match's scheduled start in UTC) when `0.85 <= askClose <= 0.94`, `bidClose > 0`, and `askClose - bidClose <= 0.05`; buy 1 YES contract at `askHigh` of minute `t+1` if `<= 0.96` (else wait for the next signal); first entry per market; hold to settlement; Kalshi quadratic taker fee `0.07 * p * (1 - p)` charged as on a 100-contract order rounded up to the cent; standard error clustered by match.

| Scope | Entries | Matches | Wins | Win rate | Mean entry price | Mean fee | Mean net / contract | Cluster SE | Clustered t | Total net (1 ct/entry) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Combined (Primary)** | **665** | **527** | **579** | **87.07%** | **90.29c** | **0.61c** | **−3.831c** | **1.235c** | **−3.10** | **−$25.48** |
| `KXCS2MAP` | 332 | 276 | 286 | 86.14% | 89.92c | 0.63c | −4.404c | 1.805c | −2.44 | −$14.62 |
| `KXDOTA2MAP` | 333 | 251 | 293 | 87.99% | 90.66c | 0.59c | −3.261c | 1.690c | −1.93 | −$10.86 |

Diagnostics on the 2,000 evaluated markets:
- Markets with an empty minute series: `0`.
- Primary entries where minute `t+1` was a carried-forward (missing) minute: `11` of `665` (1.7%); carried-forward signal minutes: `0`.
- Primary entries taken after at least one earlier signal was skipped for `askHigh(t+1) > 0.96`: `13` of `665`.
- Map events where both team markets produced an entry (a lead reversal during the map): `34` events.
- Matches with positive combined net result: `443` of `527` (84.1%), offset by the ~90c loss per upset.

The observed win rate (87.07%) was below the mean entry price (90.29c) by 3.22c before fees, and the taker fee added another 0.61c of drag, leaving −3.831c per contract. This is slightly worse than the pre-declared fair-market benchmark (−1.5c to −2.5c), largely because entering at `askHigh` of minute `t+1` incurs upward price drift and intraminute quote spikes (+2.25c higher entry price than minute `t`'s closing ask, shown in Cut 2 below).

---

## 4. Reported-but-Not-Deciding Cuts

### Cut (1): Signal band 0.65 to 0.84, entry cap 0.86

| Scope | Entries | Matches | Wins | Win rate | Mean entry | Mean fee | Mean net / contract | Cluster SE | Clustered t |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Combined | 979 | 613 | 700 | 71.50% | 74.25c | 1.32c | −4.071c | 1.061c | −3.84 |
| `KXCS2MAP` | 475 | 310 | 332 | 69.89% | 73.87c | 1.33c | −5.305c | 1.450c | −3.66 |
| `KXDOTA2MAP` | 504 | 303 | 368 | 73.02% | 74.62c | 1.31c | −2.909c | 1.537c | −1.89 |

### Cut (2): Entry at the closing ask of minute `t` itself (zero delay)

| Scope | Entries | Matches | Wins | Win rate | Mean entry | Mean fee | Mean net / contract | Cluster SE | Clustered t |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Combined | 710 | 553 | 620 | 87.32% | 88.04c | 0.74c | −1.449c | 1.174c | −1.23 |
| `KXCS2MAP` | 353 | 290 | 304 | 86.12% | 87.64c | 0.76c | −2.281c | 1.751c | −1.30 |
| `KXDOTA2MAP` | 357 | 263 | 316 | 88.52% | 88.43c | 0.72c | −0.627c | 1.566c | −0.40 |

Even with zero delay — entering at the exact closing ask of minute `t` — the strategy lost −1.449c per contract overall and was negative in both series. Comparing Cut (2) (−1.449c at 88.04c mean entry) against Primary (−3.831c at 90.29c mean entry) shows that the 1-minute delay and `t+1` high-ask execution cost an additional 2.38c per contract, while even the zero-delay quote itself offered no positive edge after fees (and slightly negative gross edge: 87.32% win rate vs 88.04c ask).

### Cut (3): Signals with >= 500 contracts traded in minute `t` and `priceClose > priceOpen`

| Scope | Entries | Matches | Wins | Win rate | Mean entry | Mean fee | Mean net / contract | Cluster SE | Clustered t |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Combined | 169 | 147 | 146 | 86.39% | 91.18c | 0.56c | −5.348c | 2.521c | −2.12 |
| `KXCS2MAP` | 79 | 69 | 65 | 82.28% | 90.71c | 0.59c | −9.018c | 4.053c | −2.22 |
| `KXDOTA2MAP` | 90 | 78 | 81 | 90.00% | 91.59c | 0.54c | −2.127c | 3.100c | −0.69 |

### Cut (4): Primary entries by series, map number, and entry price

**By series:** see Section 3 (`KXCS2MAP`: 332 entries, −4.404c, `t = −2.44`; `KXDOTA2MAP`: 333 entries, −3.261c, `t = −1.93`).

**By map number:**

| Map number | Entries | Matches | Wins | Win rate | Mean entry | Mean fee | Mean net / contract | Cluster SE | Clustered t |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Map 1 | 329 | 312 | 284 | 86.32% | 90.44c | 0.60c | −4.722c | 1.800c | −2.62 |
| Map 2 | 330 | 313 | 290 | 87.88% | 90.12c | 0.62c | −2.867c | 1.693c | −1.69 |
| Map 3 | 4 | 4 | 3 | 75.00% | 91.00c | 0.57c | −16.572c | 26.268c | −0.63 |
| Map 4 | 2 | 2 | 2 | 100.00% | 90.50c | 0.60c | +8.900c | 2.360c | +3.77 |

**By entry price (`askHigh` of minute `t+1`):**

| Entry price band | Entries | Matches | Wins | Win rate | Mean entry | Mean fee | Mean net / contract | Cluster SE | Clustered t |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Below 0.85 | 0 | 0 | 0 | — | — | — | — | — | — |
| 0.85 to 0.89 | 315 | 279 | 266 | 84.44% | 87.52c | 0.77c | −3.848c | 2.012c | −1.91 |
| 0.90 to 0.96 | 350 | 299 | 313 | 89.43% | 92.77c | 0.47c | −3.817c | 1.592c | −2.40 |

### Cut (5): Signals before the scheduled start

| Scope | Entries | Matches | Wins | Win rate | Mean entry | Mean fee | Mean net / contract | Cluster SE | Clustered t |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Combined | 56 | 49 | 49 | 87.50% | 88.71c | 0.70c | −1.912c | 4.940c | −0.39 |
| `KXCS2MAP` | 34 | 29 | 32 | 94.12% | 89.56c | 0.65c | +3.907c | 4.054c | +0.96 |
| `KXDOTA2MAP` | 22 | 20 | 17 | 77.27% | 87.41c | 0.77c | −10.906c | 10.470c | −1.04 |

---

## 5. Hand-Check of Three Primary Entries

### Hand-check 1: `KXCS2MAP-26DEC030630RYVDON-1-DON` (win, active `t+1` bar with `askHigh > askClose`)

- Event / Match: `KXCS2MAP-26DEC030630RYVDON-1` / `KXCS2MAP-26DEC030630RYVDON` (Map 1)
- Scheduled start: `2026-12-03 06:30 EST` = `2026-12-03T11:30:00Z` (`1796297400`)
- Open / Close: `2026-12-02T18:55:00Z` / `2026-12-03T13:15:03Z`; Settlement: `yes` (`1.00`)

| Offset | Minute end (UTC) | Carried? | Bid close | Ask close | Ask high | Spread | Volume | Note |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `t-2` | `2026-12-03T12:44:00Z` | No | 0.73 | 0.77 | 0.77 | 0.04 | 0 | Below 0.85 ask |
| `t-1` | `2026-12-03T12:45:00Z` | No | 0.82 | 0.84 | 0.84 | 0.02 | 1 | Below 0.85 ask |
| **`t`** | **`2026-12-03T12:46:00Z`** | **No** | **0.83** | **0.87** | **0.88** | **0.04** | **1** | **Signal (`0.87` in `[0.85, 0.94]`, spread `0.04 <= 0.05`)** |
| **`t+1`** | **`2026-12-03T12:47:00Z`** | **No** | **0.74** | **0.76** | **0.89** | **0.02** | **0** | **Entry at `askHigh = 0.89 <= 0.96`** |
| `t+2` | `2026-12-03T12:48:00Z` | No | 0.75 | 0.81 | 0.89 | 0.06 | 0 | Post-entry |

Arithmetic:
- Entry price: `$0.89` (highest ask of minute `t+1`, even though ask closed at `$0.76`).
- 100-contract raw fee: `100 * 0.07 * 0.89 * 0.11 = $0.6853`, rounded up to the cent = `$0.69` -> `$0.0069` per contract.
- Net result: `1.00 - 0.89 - 0.0069 = +$0.1031` (`+10.31c`).

### Hand-check 2: `KXDOTA2MAP-26DEC071300SYNAMA-1-SYN` (win, carried-forward `t+1` minute)

- Event / Match: `KXDOTA2MAP-26DEC071300SYNAMA-1` / `KXDOTA2MAP-26DEC071300SYNAMA` (Map 1)
- Scheduled start: `2026-12-07 13:00 EST` = `2026-12-07T18:00:00Z` (`1796666400`)
- Open / Close: `2026-12-04T18:35:00Z` / `2026-12-07T20:39:49Z`; Settlement: `yes` (`1.00`)

| Offset | Minute end (UTC) | Carried? | Bid close | Ask close | Ask high | Spread | Volume | Note |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `t-2` | `2026-12-07T20:12:00Z` | No | 0.77 | 0.79 | 0.79 | 0.02 | 0.10 | Below 0.85 ask |
| `t-1` | `2026-12-07T20:13:00Z` | No | 0.80 | 0.90 | 0.90 | 0.10 | 33.69 | Spread `0.10 > 0.05` (no signal) |
| **`t`** | **`2026-12-07T20:14:00Z`** | **No** | **0.85** | **0.89** | **0.90** | **0.04** | **0.10** | **Signal (`0.89` in `[0.85, 0.94]`, spread `0.04 <= 0.05`)** |
| **`t+1`** | **`2026-12-07T20:15:00Z`** | **Yes** | **0.85** | **0.89** | **0.89** | **0.04** | **0** | **Carried forward from `20:14`; entry at `0.89`** |
| `t+2` | `2026-12-07T20:16:00Z` | No | 0.85 | 0.89 | 0.89 | 0.04 | 0 | Next API candle confirms unchanged quote |

Arithmetic:
- Entry price: `$0.89` (carried ask of minute `t+1`).
- Fee: `ceil(100 * 0.07 * 0.89 * 0.11 * 100) / 10000 = 69 / 10000 = $0.0069` per contract.
- Net result: `1.00 - 0.89 - 0.0069 = +$0.1031` (`+10.31c`).

### Hand-check 3: `KXCS2MAP-26DEC040400MINLILMIX-1-LILMIX` (loss, after 1 signal skipped for `> 0.96` cap)

- Event / Match: `KXCS2MAP-26DEC040400MINLILMIX-1` / `KXCS2MAP-26DEC040400MINLILMIX` (Map 1)
- Scheduled start: `2026-12-04 04:00 EST` = `2026-12-04T09:00:00Z` (`1796374800`)
- Open / Close: `2026-12-02T00:25:00Z` / `2026-12-04T11:05:05Z`; Settlement: `no` (`0.00`)

| Offset | Minute end (UTC) | Carried? | Bid close | Ask close | Ask high | Spread | Volume | Note |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `t-2` | `2026-12-04T10:04:00Z` | No | 0.82 | 0.84 | 0.85 | 0.02 | 0 | Below 0.85 ask |
| `t-1` | `2026-12-04T10:05:00Z` | No | 0.84 | 0.88 | 0.88 | 0.04 | 0 | Earlier signal; skipped because `10:06` had `askHigh = 0.97 > 0.96` |
| **`t`** | **`2026-12-04T10:06:00Z`** | **No** | **0.88** | **0.89** | **0.97** | **0.01** | **20** | **New signal (`0.89` in `[0.85, 0.94]`, spread `0.01 <= 0.05`)** |
| **`t+1`** | **`2026-12-04T10:07:00Z`** | **No** | **0.75** | **0.80** | **0.90** | **0.05** | **480** | **Entry at `askHigh = 0.90 <= 0.96`** |
| `t+2` | `2026-12-04T10:08:00Z` | No | 0.79 | 0.81 | 0.81 | 0.02 | 0 | Post-entry |

Arithmetic:
- Entry price: `$0.90`.
- 100-contract raw fee: `100 * 0.07 * 0.90 * 0.10 = $0.6300` exact -> `$0.63` -> `$0.0063` per contract.
- Net result: `0.00 - 0.90 - 0.0063 = -$0.9063` (`−90.63c`).

---

## 6. Request Count, Storage, and Errors

- **Total HTTP requests:** `2,056` of `6,000` cap (`3` initial schema probe requests + `7` `/markets` listing pages + `2,046` `/candlesticks` requests across 2,000 markets; 46 markets spanned > 4,990 minutes and used 2 overlapped chunks).
- **Errors:** `0` HTTP 429s, `0` HTTP 5xxs, `0` network errors, `0` historical endpoint fallbacks, `0` failed markets.
- **Storage:** `24.51 MiB` total under `C:/Users/Ryanp/Projects/research-ideas-data/esports-fav/` (cap 300 MiB); free space on `C:` remained above the 10.5 GiB floor at every 200-market checkpoint (`12.60 GiB` at completion).

---

## 7. Rule Choices on Ambiguities & Limitations

Where the pre-declared wording allowed more than one reading, we fixed the more conservative or exact reading before fetching any candles:
1. **Minute-bar start vs end timestamp:** Kalshi 1-minute candlesticks report `end_period_ts` (covering `[end_period_ts - 60, end_period_ts]`; verified from `open_time` to first candle). "Minutes at or after the scheduled start" was defined as `end_period_ts - 60 >= scheduledStartUtc` (the entire minute is at or after scheduled start), and Cut (5) ("before the scheduled start") as `end_period_ts - 60 < scheduledStartUtc`.
2. **Close boundary:** Only complete minutes ending at or before `close_time` (`end_period_ts <= floor(close_time / 60) * 60`) were included; no partial minute ending after `close_time` was included or carried forward.
3. **Start-time drop ordering:** Events with disagreeing ticker and `rules_primary` start times (6 events total) were dropped before the SHA-1 cap of 500 per series, using only market metadata.
4. **Cut (3) definition:** Implemented by adding `volume >= 500` and `priceClose > priceOpen` directly to the signal condition ("Signals that also had..."), then taking each market's first valid `t+1` entry.
5. **Known structural limits:** Candlesticks contain no order-book sizes (so fill capacity is unobserved, though immaterial given the negative return), and scheduled match starts often differ from actual map start times (maps 2+ start after map 1 ends, and matches can start late). None of these alters the conclusion: even at zero delay (Cut 2), live favourites in `KXCS2MAP` and `KXDOTA2MAP` did not beat the quoted ask plus fees.

---

## 8. Commands to Reproduce

Run from `C:/Users/Ryanp/Projects/create-typescript-server/research/`:

```powershell
# 1. Typecheck and unit tests
npm run typecheck
node --import tsx --test src/esportsfav/*.test.ts

# 2. Freeze sample list (metadata only) and fetch candlesticks (resumable, read-only)
node --import tsx scripts/esports-fav/fetch.ts --sample-only
node --import tsx scripts/esports-fav/fetch.ts

# 3. Score frozen local data offline (writes score.json)
node --import tsx scripts/esports-fav/score.ts
```

## Check by the main agent (2026-12-09)

- `npm run typecheck` passes and the 14 unit tests in `src/esportsfav/` pass. Nothing of the run was left running.
- I wrote my own implementation of the rule before the result existed and ran it on the saved minute data: 665
  entries in 527 matches, 87.1% wins at a mean entry of 90.29c, −3.831c a contract, t −3.10; by series −4.404c
  and −3.261c. The no-delay cut (710 entries, −1.449c) and the 65 to 84 cent cut (979 entries, −4.071c) also
  match. Identical to the report.
- I re-downloaded the market record and minute history of two sampled markets
  (`KXCS2MAP-26NOV061700RUSMEI-1-RUS`, `KXDOTA2MAP-26DEC060930HULKONCA-1-KONCA`): result, close time, scheduled
  start and every stored minute (308 and 283) agree.
- Reading: the favourite at 85 to 94 cents won 87% of the time, less than its price. Even buying at the quote with
  no delay loses 1.4c. The gain that takers at these prices showed in the Test S tape belonged to the moments they
  chose, not to the price level. The lead from Test S is closed.
