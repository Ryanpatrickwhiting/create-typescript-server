# Test C Report: Collecting Funding on Coinbase's US Perpetual-Style Futures

**Verdict: PROVISIONAL FAIL** (uncorrected; provisional because `published.jsonl` currently has 2 distinct hourly funding times per coin, below the pre-declared 72-hour minimum required to apply the published-funding correction).

Under the pre-declared deciding rule (daily 168-hour mean signal, 50 bps round-trip costs, `$30,610` fixed cash base, `2025-10-01 00:00 UTC` to `2026-12-09 00:00 UTC`, 62 whole weeks), the strategy earned **−1.03% per year** above the federal funds rate (`t = −2.53`; first half **−0.47%/yr**, second half **−1.59%/yr**; 15 entries). It fails three of the four pass gates (`yearly net ≥ +4.0%`, `t ≥ 2.0`, and `both halves > 0`). Even with zero fee on the spot coin (14 bps round trip), yearly net is **+0.42%/yr** (`t = 1.60`).

All figures below trace directly to `C:\Users\Ryanp\Projects\research-ideas-data\funding-carry\score.json` generated on `2026-12-09` from the completed 442-day dataset (`2025-09-24` through `2026-12-09`). Nothing here is a recommendation to trade.

---

## 1. Pass Rule Check (Deciding Rule: Daily 168h, 50 bps)

| Gate | Pre-declared Bar | Observed (Uncorrected) | Result |
|---|---:|---:|---|
| Yearly net over EFFR on `$30,610` | ≥ +4.00%/yr | **−1.03%/yr** | **FAIL** |
| Weekly t-statistic (62 weeks) | ≥ 2.00 | **−2.53** | **FAIL** |
| First half (`2025-10-01` to `2026-05-06`, 31 wks) | > 0.00%/yr | **−0.47%/yr** | **FAIL** |
| Second half (`2026-05-06` to `2026-12-09`, 31 wks) | > 0.00%/yr | **−1.59%/yr** | **FAIL** |
| Entries across the two coins | ≥ 3 | **15** (8 BTC, 7 ETH) | PASS |

**Why it failed (dollar breakdown across all 434 days on `$30,610` cash base):**
- Gross funding received: **+$912.39** (`+$330.23` BTC, `+$582.17` ETH)
- Pair mark-to-market / basis PnL: **+$39.51** (`+$24.78` BTC, `+$14.73` ETH)
- EFFR opportunity cost while cash was tied up: **−$593.01** (`−$235.08` BTC, `−$357.93` ETH)
- Net before trading costs: **+$358.89** (`+0.99%/yr` on `$30,610`)
- Trading costs at 50 bps (15 round trips): **−$732.57** (`−$391.25` BTC, `−$341.32` ETH)
- **Total net excess dollars:** **−$373.68** (`−1.03%/yr`)

Because Spot and Coinbase Financial Markets futures are not cross-margined, tying up `$15,070` (BTC) and `$15,540` (ETH) per `$10,000` leg (`1.507×` and `1.554×` notional) requires roughly `1.53 × EFFR` (~`5.8%–6.3%/yr` on notional) just to match the federal funds rate before trading costs. Over this 14-month period, funding averaged only ~`5%–8%/yr` in most months outside October 2025, leaving too little carry to pay both the un-cross-margined cash drag and round-trip trading costs.

---

## 2. Primary Rule Across the Three Cost Levels

| Cost Level (Round Trip) | Yearly Net | Weekly Mean | Weekly SD | t-stat | H1 Yearly | H2 Yearly | Total Net ($) | Total Costs ($) | Worst Week (Start) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **50 bps (primary, deciding)** | **−1.03%** | −0.0197% | 0.0613% | **−2.53** | −0.47% | −1.59% | −$373.68 | $732.57 | −0.18% (`2026-09-30`) |
| 14 bps (no coin fee) | +0.42% | +0.0081% | 0.0398% | +1.60 | +0.84% | +0.01% | +$153.77 | $205.12 | −0.07% (`2026-07-08`) |
| 110 bps (Coinbase retail coin) | −3.44% | −0.0660% | 0.1167% | −4.45 | −2.64% | −4.25% | −$1,252.76 | $1,611.65 | −0.38% (`2026-09-30`) |

Diagnostics for the primary 50 bps rule (combined):
- **Entries / round trips:** 15 / 15 (0 delayed entry signals, 0 delayed exit signals)
- **Forced closes:** 1 (ETH on `2026-07-27 06:00 UTC`, future hourly close rose **+25.34%** above its `2026-06-29` entry price)
- **Share of time in a position:** 42.5% average across the two coins (34.1% BTC, 51.0% ETH)
- **Largest future price rise while short:** +25.34% (ETH Trade #5); +5.24% for BTC
- **Worst week:** Week 52 (`2026-09-30` to `2026-10-07`), **−0.18%** (`−$54.17`)

---

## 3. Reported-But-Not-Deciding Results

### 3.1 Each Coin Alone (Primary Daily 168h Rule, 50 bps)

| Coin (Fixed Cash Base) | Yearly Net | t-stat | H1 Yearly | H2 Yearly | Entries | Forced Closes | Time Open | Max Rise | Worst Week (Start) | Net ($) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| BTC (`$15,070`) | −1.52% | −2.88 | −1.25% | −1.78% | 8 | 0 | 34.1% | +5.24% | −0.32% (`2026-09-30`) | −$271.32 |
| ETH (`$15,540`) | −0.55% | −0.99 | +0.29% | −1.40% | 7 | 1 | 51.0% | +25.34% | −0.34% (`2026-05-27`) | −$102.35 |

All 8 BTC trades were net negative at 50 bps (ranging from `−$10.64` to `−$47.70`). For ETH, only the first two trades (`2025-10-01` to `2025-11-15`: `+$40.75`; `2025-11-22` to `2026-02-18`: `+$26.16`) were net positive; the remaining five ETH trades all lost money (`−$16.45` to `−$51.23`), including the forced close on `2026-07-27` (`−$19.85`).

### 3.2 Always-In and Faster 24-Hour Rule Variants

| Variant | Cost | Yearly Net | t-stat | H1 Yearly | H2 Yearly | Entries | Forced Closes | Time Open | Max Rise | Worst Week (Start) | Net ($) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| **Always-in** | **50 bps** | **−0.84%** | −2.89 | −0.09% | −1.59% | 2 | 0 | 100.0% | +14.45% | −0.12% (`2026-12-02`) | −$305.66 |
| Always-in | 14 bps | −0.70% | −2.26 | +0.11% | −1.52% | 2 | 0 | 100.0% | +14.45% | −0.09% (`2026-11-18`) | −$255.98 |
| Always-in | 110 bps | −1.07% | −3.19 | −0.42% | −1.72% | 2 | 0 | 100.0% | +14.45% | −0.19% (`2026-12-02`) | −$388.46 |
| **Faster 24h (hourly)** | **50 bps** | **−8.74%** | −7.56 | −9.01% | −8.47% | 79 | 1 | 54.5% | +27.54% | −0.76% (`2025-11-05`) | −$3,179.12 |
| Faster 24h (hourly) | 14 bps | −0.97% | −2.30 | −0.69% | −1.25% | 79 | 1 | 54.5% | +27.54% | −0.17% (`2025-11-05`) | −$352.18 |
| Faster 24h (hourly) | 110 bps | −21.69% | −8.70 | −22.89% | −20.50% | 79 | 1 | 54.5% | +27.54% | −1.73% (`2025-11-05`) | −$7,890.69 |

Notably, even Always-in at 14 bps loses **−0.70%/yr** (`+$1,124.46` funding + `$17.85` basis PnL − `$19.32` costs − `$1,378.97` EFFR = `−$255.98`): gross funding across the full 14 months never even covered the un-cross-margined EFFR drag on `$30,610`. The faster 24-hour rule triggers 79 round trips (`$3,926.31` in 50 bps fees) and loses badly at every cost level.

### 3.3 Mean Rebuilt Funding by Calendar Month (Annualized = Mean Hourly × 8,760)

| Month | Hours | BTC Ann. Funding | BTC Repeated Hrs | ETH Ann. Funding | ETH Repeated Hrs |
|---|---:|---:|---:|---:|---:|
| *2025-09 (warm-up, Sep 24–30)* | *168* | *+6.93%* | *3* | *+18.50%* | *1* |
| 2025-10 | 744 | +11.52% | 16 | +16.61% | 16 |
| 2025-11 | 720 | +9.45% | 4 | +8.59% | 4 |
| 2025-12 | 744 | +4.40% | 4 | +7.65% | 4 |
| 2026-01 | 744 | +7.30% | 8 | +9.07% | 8 |
| 2026-02 | 672 | +7.51% | 4 | +6.73% | 4 |
| 2026-03 | 744 | +4.14% | 4 | +5.35% | 4 |
| 2026-04 | 720 | +3.62% | 7 | +7.62% | 7 |
| 2026-05 | 744 | +0.61% | 11 | +7.77% | 11 |
| 2026-06 | 720 | +5.83% | 4 | +7.56% | 4 |
| 2026-07 | 744 | +9.00% | 8 | +8.72% | 9 |
| 2026-08 | 744 | +6.70% | 4 | +9.58% | 6 |
| 2026-09 | 720 | +5.85% | 6 | +6.54% | 6 |
| 2026-10 | 744 | +7.68% | 14 | +5.58% | 14 |
| 2026-11 | 720 | +3.04% | 4 | +1.84% | 6 |
| 2026-12 (Dec 1–8) | 192 | +6.48% | 1 | +3.48% | 1 |

---

## 4. Correction Status (Coinbase Published Funding Alignment)

`published.jsonl` contained 12 valid lines (0 error lines) at scoring time, providing **2 distinct hourly funding times** (`2026-12-09T21:00:00Z` and `2026-12-09T22:00:00Z`) for both `BIP-20DEC30-CDE` and `ETP-20DEC30-CDE`. Because `2 < 72`, no correction was applied and the verdict is reported as **provisional**.

Alignment of published funding at `fundingTime = T` against rebuilt funding (`gap = rebuilt − published`):

| Coin | Alignment | Matched Hrs | Mean Gap (bps/hr) | Annualized Gap (%/yr) | Mean Abs Gap (bps/hr) |
|---|---|---:|---:|---:|---:|
| BTC (`BIP`) | **Hour ending at `T` (used for correction)** | **2** | **−0.0084** | **−0.74%** | **0.0084** |
| BTC (`BIP`) | Hour ending at `T − 1h` | 2 | +0.0270 | +2.37% | 0.0270 |
| BTC (`BIP`) | Hour ending at `T + 1h` | 1 | −0.0314 | −2.75% | 0.0314 |
| ETH (`ETP`) | **Hour ending at `T` (used for correction)** | **2** | **−0.0088** | **−0.77%** | **0.0142** |
| ETH (`ETP`) | Hour ending at `T − 1h` | 2 | −0.0400 | −3.51% | 0.0400 |
| ETH (`ETP`) | Hour ending at `T + 1h` | 1 | −0.0130 | −1.14% | 0.0130 |

Aligning published rate at `T` with the rebuilt hour ending at `T` gives the tightest match (`~0.008–0.014 bps/hr`, or ~`−0.75%/yr` on notional—meaning rebuilt funding was slightly *below* published funding in these two hours). Once `published.jsonl` reaches 72 distinct hours (~3 days from `2026-12-09 21:00 UTC`), re-running `score.ts` will automatically apply the correction and emit the final verdict.

---

## 5. Hand-Check of One Entry and One Exit (BTC Trade #1)

Verified independently against the raw `.jsonl.gz` candle files and `effr.json`:

1. **Entry Decision (`2025-10-06 00:00 UTC`, unix `1759708800`):**
   - Trailing 168-hour mean rebuilt funding (`2025-09-29 01:00 UTC` through `2025-10-06 00:00 UTC`): `0.000012001077 / hr`
   - Annualized: `0.000012001077 × 8,760 = 10.5129%/yr`
   - Latest NY Fed EFFR strictly before `2025-10-06`: `4.09%/yr` (effective date `2025-10-03`)
   - Entry bar: `4.09% + 6.00% = 10.09%`. Since `10.5129% ≥ 10.09%`, enter.
   - First minute in `[00:01, 00:30]` with both candles: **`2025-10-06 00:01 UTC`** (`1759708860`):
     - `BTC-USD` open = `$123,507.30` (`[1759708860, 123507.3, 123517.67, 123498.05, 123504.89, 0.96066649]`)
     - `BIP-20DEC30-CDE` open = `$123,645.00` (`[1759708860, 123645, 123650, 123630, 123645, 91]`)
   - Quantity: `$10,000 / $123,507.30 = 0.0809668740 BTC`
   - Entry midpoint value: `0.0809668740 × ($123,507.30 + $123,645.00) / 2 = $10,005.5746`
   - Entry cost (half of 50 bps = 25 bps): `0.0025 × $10,005.5746 = $25.0139`

2. **Exit Decision (`2025-11-02 00:00 UTC`, unix `1762041600`):**
   - Trailing 168-hour mean rebuilt funding (`2025-10-26 01:00 UTC` through `2025-11-02 00:00 UTC`): `0.000004626690 / hr`
   - Annualized: `0.000004626690 × 8,760 = 4.0530%/yr`
   - Latest NY Fed EFFR strictly before `2025-11-02`: `3.86%/yr` (effective date `2025-10-31`)
   - Exit bar: `3.86% + 1.00% = 4.86%`. Since `4.0530% < 4.86%`, exit.
   - First minute in `[00:01, 00:30]` with both candles: **`2025-11-02 00:01 UTC`** (`1762041660`):
     - `BTC-USD` open = `$110,071.00` (`[1762041660, 110071, 110076, 110050.6, 110057.7, 1.01750278]`)
     - `BIP-20DEC30-CDE` open = `$110,125.00` (`[1762041660, 110125, 110130, 110125, 110130, 3]`)
   - Exit midpoint value: `0.0809668740 × ($110,071.00 + $110,125.00) / 2 = $8,914.2909`
   - Exit cost (25 bps): `0.0025 × $8,914.2909 = $22.2857`

3. **Position Arithmetic (held 27.0000 days = 648 hourly funding settlements, `2025-10-06 01:00 UTC` through `2025-11-02 00:00 UTC`):**
   - Long spot PnL: `0.0809668740 × ($110,071.00 − $123,507.30) = −$1,087.8950`
   - Short future PnL: `−0.0809668740 × ($110,125.00 − $123,645.00) = +$1,094.6720`
   - Net pair basis PnL: `−$1,087.8950 + $1,094.6720 = +$6.7769` (basis narrowed from `+$137.70` to `+$54.00`)
   - Funding received across 648 hour-ends: **`+$76.0803`**
   - Round-trip costs: `$25.0139 + $22.2857 = −$47.2997`
   - EFFR charge on `$15,070` cash tied up (ACT/360 across 27 days: 2.9993d @ 4.09%, 8d @ 4.10%, 11d @ 4.11%, 3d @ 4.12%, 1d @ 3.87%, 1.0007d @ 3.86%): **`−$46.2020`**
   - **Net result:** `$76.0803 + $6.7769 − $47.2997 − $46.2020 = −$10.6444` (matches `score.json`: `−10.644448`).

---

## 6. Readings Chosen Where the Pre-Declaration Was Ambiguous

Where Test C's text allowed more than one reading, the choice was fixed before inspecting outcomes:

1. **EFFR day-count basis (`ACT/360` vs. `ACT/365` / `ACT/365.25`):** Used `ACT/360` (`cash × effr × openSeconds / (360 × 86400)`), which is both the NY Fed's standard money-market convention for federal funds and the stricter reading for the strategy. (Using `365.25` instead would reduce EFFR drag by only `$8.52` over 434 days, or `+0.02%/yr`.)
2. **Notional base for entry and exit costs:** Charged half of the round-trip bps on the actual traded pair midpoint value `quantity × (coinPrice + futurePrice) / 2` at entry and again at exit, matching how exchange percentage fees work in practice. (Charging on fixed `$10,000` notional at exit instead would raise total 50 bps costs by `$17.43`, from `$732.57` to `$750.00`, lowering yearly net by `0.05%/yr` to `−1.07%/yr`.)
3. **Forced-close trigger and execution:** Triggered inclusively when `futureHourlyClose ≥ 1.25 × entryFuturePrice` (stricter at equality), executed at the open of the first minute `≥ hourEnd` (starting at `:00` of the new hour) with a candle on both legs, and blocked re-entry until `00:00 UTC` of the next UTC calendar day after exit.
4. **Execution window boundary (`00:01` to `00:30`):** Treated "by 00:30" as inclusive (`00:01` through `00:30`, 30 minutes). In the realized data, all 15 entries and all 14 signal exits filled immediately at `00:01 UTC` (`delayedEntrySignals = 0`, `delayedExitSignals = 0`).
5. **Zero-volume spot candles in 3-minute VWAP buckets:** Excluded candles with `volume ≤ 0` from bucket VWAP (`208` candles in `BTC-USD`, `214` in `ETH-USD`, `0` in both futures).
6. **End-of-period close:** Any position open at `2026-12-09 00:00 UTC` is closed at that timestamp using the final hourly close marks (last candle strictly before `2026-12-09 00:00 UTC`), with exit costs charged in week 62. (For the primary daily 168h rule, both BTC and ETH were already flat on `2026-12-09 00:00 UTC`.)
7. **Faster 24-hour rule exit streak:** Counted 12 consecutive hourly checks where the trailing 24-hour mean annualized funding is below `EFFR + 1 pt`, matching the earlier feasibility report referenced by Test C.

---

## 7. Independent 3-Day Data Cross-Check

Using independent code ([crosscheck.ts](file:///C:/Users/Ryanp/Projects/create-typescript-server/research/src/fundingcarry/crosscheck.ts), not `fetch.ts`), we fetched one-minute candles from `https://api.coinbase.com/api/v3/brokerage/market/products/<id>/candles` for three days spaced across the test period (`2025-10-15`, `2026-04-15`, `2026-10-15`) for `BIP-20DEC30-CDE` and `BTC-USD` (5 chunks/day × 3 days × 2 products = **30 strictly sequential requests**, ≥ 1,250 ms apart, `User-Agent: research-readonly/1.0`) and compared every minute against the `.jsonl.gz` files on disk:

| Product | Date | Fetched Minutes | Disk Minutes | Exact Matches | Missing / Extra / Value Diffs |
|---|---|---:|---:|---:|---:|
| `BIP-20DEC30-CDE` | `2025-10-15` | 1,394 | 1,394 | 1,394 | 0 / 0 / 0 |
| `BIP-20DEC30-CDE` | `2026-04-15` | 1,396 | 1,396 | 1,396 | 0 / 0 / 0 |
| `BIP-20DEC30-CDE` | `2026-10-15` | 1,413 | 1,413 | 1,413 | 0 / 0 / 0 |
| `BTC-USD` | `2025-10-15` | 1,440 | 1,440 | 1,440 | 0 / 0 / 0 |
| `BTC-USD` | `2026-04-15` | 1,440 | 1,440 | 1,440 | 0 / 0 / 0 |
| `BTC-USD` | `2026-10-15` | 1,440 | 1,440 | 1,440 | 0 / 0 / 0 |
| **Total** | | **8,523** | **8,523** | **8,523** | **0 / 0 / 0** |

Zero differences were found across all 8,523 one-minute candles.

---

## 8. Coverage and Request Count

### 8.1 Data Coverage (`2025-09-24` to `2026-12-09`)

| Product | Days Present | Warm-up Days | Test Days | Warm-up Minutes | Test Minutes (of 624,960) | Zero-Vol Candles |
|---|---:|---:|---:|---:|---:|---:|
| `BIP-20DEC30-CDE` | 442 | 7 / 7 | 434 / 434 | 7,111 | 564,445 (90.3%) | 0 |
| `BTC-USD` | 442 | 7 / 7 | 434 / 434 | 10,080 | 624,336 (99.9%) | 208 |
| `ETP-20DEC30-CDE` | 442 | 7 / 7 | 434 / 434 | 8,795 | 511,547 (81.9%) | 0 |
| `ETH-USD` | 442 | 7 / 7 | 434 / 434 | 10,080 | 624,338 (99.9%) | 214 |

- **Repeated funding hours (< 5 valid 3-minute buckets):**
  - BTC: **3 / 168** in warm-up, **99 / 10,416 (0.95%)** in test period (average `19.50` valid buckets/hour).
  - ETH: **1 / 168** in warm-up, **104 / 10,416 (1.00%)** in test period (average `19.01` valid buckets/hour).
- **EFFR coverage:** 318 NY Fed observations from `2025-09-02` (`4.33%`) through `2026-12-08` (`3.89%`).

### 8.2 HTTP Request Count

- **This run (subagent):** **31 HTTP requests** total (cap: 300), all public unauthenticated `GET` with `User-Agent: research-readonly/1.0`:
  - `1` request to `markets.newyorkfed.org` (`scripts/funding-carry/effr.ts`)
  - `30` strictly sequential requests (≥ 1,250 ms spacing) to `api.coinbase.com` (`src/fundingcarry/crosscheck.ts`)
- **Main agent download (separate ledgers):** `4 × 2,210 = 8,840` candle requests (all four ledgers completed with `DONE days 442 skipped 0 requests 2210`).

---

## 9. Limitations

1. **Provisional status until 72 hours of published funding exist:** The exchange's reference index blends multiple venues while the rebuild uses Coinbase's own `BTC-USD` / `ETH-USD`. Only 2 distinct published hours were available at scoring time (`−0.74%/yr` BTC gap, `−0.77%/yr` ETH gap). Even if a `−0.75%/yr` gap persisted over 72 hours (adding roughly `+0.2%/yr` to `+0.5%/yr` to returns), the strategy would still fall well short of `+4.0%/yr`, but the final verdict requires re-running `score.ts` once `published.jsonl` reaches 72 hours.
2. **Fixed margin and fee assumptions:** Overnight short margins (`25.7%` BTC, `30.4%` ETH) and the 50 bps round-trip cost assumption are fixed at `2026-12-09` estimates rather than read from historical account statements or live L2 order books.
3. **Candle open execution vs. L2 book depth:** Entries, exits, and the ETH forced close are filled at 1-minute candle open prices without simulating order-book slippage beyond the fixed 50 bps cost envelope (and fractional contracts are used instead of integer `0.01 BTC` / `0.1 ETH` lots).
4. **No transfer / ACH friction modelled:** Moving cash between a low-fee spot venue and Coinbase Financial Markets to meet margin calls would add idle cash drag not included here (which would make results worse).
5. **Single 14-month regime:** `2025-10-01` to `2026-12-09` includes a strong autumn 2025 start followed by a major 2026 drawdown (BTC from `~$123k` to `~$50k`, ETH from `~$4.1k` to `~$1.5k`); funding carry depends strongly on bull-market leverage demand.

---

## 10. Commands to Reproduce

All commands run from `C:\Users\Ryanp\Projects\create-typescript-server\research`:

```powershell
# 1. Typecheck and run unit tests
npm run typecheck
node --import tsx --test src/fundingcarry/*.test.ts

# 2. Fetch NY Fed EFFR (1 request)
node --import tsx scripts/funding-carry/effr.ts "C:\Users\Ryanp\Projects\research-ideas-data\funding-carry\effr.json"

# 3. Independent 3-day candle cross-check (30 sequential requests)
node --import tsx src/fundingcarry/crosscheck.ts "C:\Users\Ryanp\Projects\research-ideas-data\funding-carry" 2025-10-15 2026-04-15 2026-10-15

# 4. Score Test C (re-run once published.jsonl reaches >= 72 hours per coin for final verdict)
node --import tsx scripts/funding-carry/score.ts "C:\Users\Ryanp\Projects\research-ideas-data\funding-carry"
```

---

## Check by the main agent (2026-12-09)

- `npm run typecheck` clean; the nine new tests pass; the whole suite passes (258 tests). Nothing of the run was
  left running. The four downloads were mine (8,840 requests, 39 MB); the agent made 31 requests.
- **Scored again with my own program**, written from the pre-declared text before the agent's result existed and
  without reading its code (`scripts/funding-carry/check-main.mjs`, my own copy of the funds rate):

  | | agent | mine |
  |---|---:|---:|
  | Deciding rule, a year over the funds rate | −1.03% | −1.07% |
  | t | −2.53 | −2.57 |
  | First half / second half | −0.47% / −1.59% | −0.55% / −1.60% |
  | Entries (bitcoin, ether) | 8, 7 | 8, 7 |
  | Bitcoin alone / ether alone | −1.52% / −0.55% | −1.55% / −0.62% |
  | No fee on the coin (14 bp) | +0.42% | +0.41% |
  | Coinbase retail fee on the coin (110 bp) | −3.44% | −3.55% |
  | Always in | −0.84% | −0.88% |
  | The faster 24-hour rule | −8.74% | −8.90% |

  The same fifteen positions on the same dates, and the same forced close of the ether position on July 27,
  2026. The small gaps come from readings the text left open: I charge costs on a fixed $10,000 where the agent
  charges them on the position's value at the time, and we treat minutes with zero volume slightly differently.
- **The data.** The agent re-downloaded three days for two products with its own code and found all 8,523
  candles identical to the files my fetcher wrote.
- **How much the correction could matter.** The verdict stays provisional until 72 hours of published funding
  exist (about December 12), as the rule says. For the deciding rule to reach +4 points, the rebuilt funding
  would have to understate the true funding by roughly 20 points a year while positions were open. The gaps
  seen so far are under 1 point over two hours, and at most 1.5 points in my single-hour check of three coins.
- **What the numbers say.** Funding averaged about 4% to 8% a year on the position in most months. A position
  ties up about one and a half times its value in cash, so it needs about 6% just to match the funds rate
  before any trading cost. Even held throughout with no fee on the coin, it loses 0.7 points a year.
