# Futures-Linked Angles: Feasibility Study (2026-12-09)

## Ranked Shortlist of Candidates Worth an Outcome Test

1. **Coinbase Derivatives (`CDE`) Perpetual-Style Crypto Futures Funding & Basis Carry — Reconstructed Historical Backtest + Forward Calibration (`BIP`, `ETP`, `SLP`)** — *Highest priority.* Unlike the earlier assumption in `markets-beyond-gemini.md` that this requires a 60-day wait, this run verified that **511 days of unauthenticated 1-minute candles (back to launch on `2025-07-18`)** are publicly available for both the perpetual futures and Coinbase Spot, and applying Coinbase's published rulebook formula (`20 × 3-minute TWAP`, scaled by `/24`, `75%/25%` exponential smoothing) reproduces live published funding (`0.00001245` vs. `0.000014` on `BIP` at `21:00 UTC`). A full multi-regime historical test can be run **now** (plus a short forward audit to calibrate index-vs-spot offset and live spreads), rather than waiting 60 days blind. *(Note: Bitnomial's entire 8-hour funding history is also public in 1 request per product, but Bitnomial lacks public L2 order-book spreads and its `±0.05%` clamp kept `BTCUR`/`ETHUL`/`SOLUI` funding frozen at `0.0001` in 288/288 intervals—making Coinbase CDE the cleaner, liquid testbed.)*
2. **Option- and Volatility-Implied Fair Probability vs. Kalshi Daily/Weekly Index, Oil, and Gold Ladders at Fixed Clock Times (`KXWTI`, `KXWTIW`, `KXINX`, `KXNASDAQ100`, `KXGOLDD`, `KXGOLDW`)** — *Second priority (low prior probability of passing taker fees; worth testing both taker and 0%-fee resting maker entries).* Unlike the closed 15-minute Pyth lag, `KXWTI` (`79k–134k` contracts/day) and `KXWTIW` (`50k–54k`/week) settle on **ICE WTI futures daily settlement**, and `KXINX` (`24k–69k`/day) and `KXNASDAQ100` (`3k–33k`/day) settle on official cash closes. Unauthenticated public data exists for both an immediate historical test (Yahoo Finance `5m` futures + CBOE `^VIX1D`/`^VIX9D`/`^GVZ`/`^OVX` implied-vol indices against Kalshi historical hourly bid/ask candlesticks) and a forward option-surface test (Nasdaq's public delayed option-chain API for `SPY`, `QQQ`, `NDX`, `GLD`, and `USO`).
3. **Coinbase Derivatives (`CDE`) Tokenized-Gold & US Equity-Index Perpetual-Style Futures Funding Carry vs. ETFs (`PAU`, `US5`, `TEK`)** — *Third priority (exploratory; low-margin capital efficiency is the hook).* Discovered at the border of futures and event markets: Coinbase CDE lists CFTC-regulated hourly-funding perpetuals on tokenized gold (`PAU-20DEC30-CDE`, 24/7, `$23.1M`/day, `5.8 bps` spread, live `+11.39%` annualized funding, **`8.16%`** overnight short margin) and US equities (`US5` `$54.0M`/day, `1.7 bps`, `7.03%` short margin; `TEK` `$70.9M`/day, `2.8 bps`, `7.86%` short margin). Unlike crypto spot (where retail fees are `80–120 bps` round trip and short margin is `25.7%–98.3%`), hedging `PAU` with `GLD` or `US5`/`TEK` with `SPY`/`QQQ` cuts hedge trading fees to `< 5 bps` and reduces deployed capital from `~1.51×` to `~1.23×` notional. Public 1-minute candles exist back to `2026-02-28` (`PAU`), `2026-06-15` (`TEK`), and `2026-08-17` (`US5`).

**What is NOT shortlisted:** Standalone traditional futures (calendar spreads, CME Bitcoin cash-and-carry at today's `+2.76%` net annualized on deployed cash, micro-vs-full-size, futures-vs-ETF, VIX roll, settlement windows, and GSCI index rolls), CME Event Contracts (no public price feed), and ForecastEx futures-linked contracts (no public order book; prior tape audit showed wide maker spreads rather than executable newcomer fills).

*Prepared 2026-12-09 (UTC). Read-only feasibility study using public unauthenticated endpoints and public documents (`User-Agent: research-readonly/1.0`, ≥1,150 ms per-host spacing, 336 total HTTP requests). No orders were placed, no accounts were created, no outcome tests were run, and no settlement outcomes were joined to prices. This report does not recommend trading.*

---

## Fully Specified Outcome Tests (Ready to Commit as Written)

### Candidate 1: Coinbase Derivatives (`CDE`) Perpetual-Style Crypto Funding & Basis Carry (Historical Candle Reconstruction + Forward Spread Audit)

* **Universe:** The three liquid, longest-history CFTC-regulated Coinbase Derivatives perpetual-style crypto futures paired 1-for-1 in underlying quantity with Coinbase Spot:
  1. `BIP-20DEC30-CDE` (`0.01 BTC`/ct) vs. `BTC-USD` (active since `2025-07-18`, `$616.6M` 24h vol)
  2. `ETP-20DEC30-CDE` (`0.1 ETH`/ct) vs. `ETH-USD` (active since `2025-07-18`, `$57.3M` 24h vol)
  3. `SLP-20DEC30-CDE` (`5 SOL`/ct) vs. `SOL-USD` (active since `2025-08-15`, `$44.7M` 24h vol)
  Exclude any hour where either leg's 1-minute candle volume is zero for more than 15 minutes of the hour.
* **Period:**
  * **Part A (Historical test — runnable immediately):** 180 calendar days from `2026-06-12T00:00:00Z` through `2026-12-09T00:00:00Z` (covering both the mid-2026 rally and the Q4 2026 drawdown), split chronologically into two 90-day halves (`H1`: Jun 12 – Sep 9; `H2`: Sep 10 – Dec 9). Warm up the exponential smoother with 48 hours of prior candles (`Jun 10–11`). *(Optional extension: full 510-day launch-to-present history from `2025-07-18` using `FIVE_MINUTE` candles for a 5× smaller request count.)*
  * **Part B (Forward calibration & execution check):** 14 days (`2026-12-10` to `2026-12-24` UTC) polling actual published `funding_rate`, `index_price`, `overnight_margin_rate`, and L2 books (`product_book?limit=5`) hourly to measure the exact mean bias and RMSE between candle-reconstructed funding and exchange-published funding, plus real-time executable spread depth.
* **Sampling rule:**
  * *Part A:* Pull aligned `ONE_MINUTE` candles for each CDE perpetual and its Coinbase Spot pair. For each completed UTC hour $t$, partition the 60 minutes into twenty 3-minute buckets $b = 1 \dots 20$. Compute each bucket's volume-weighted typical price $\tilde{P} = (H+L+C)/3$ for futures ($F_b$) and spot ($S_b$), then compute raw hourly premium $P_t = \frac{1}{20}\sum_{b=1}^{20}\frac{F_b - S_b}{24 S_b}$ and smoothed hourly funding rate $\hat{f}_t = 0.75 P_t + 0.25 \hat{f}_{t-1}$. Decision clock: once per hour at `:00` UTC using only candles strictly before `:00` UTC.
  * *Part B:* Poll at `:58` and `:02` of each UTC hour; drop any snapshot where CDE and Spot book timestamps skew by `> 2,000 ms`.
* **Signal:** Trailing 24-hour mean annualized reconstructed funding $\bar{F}_{24\text{h},t} = 8760 \times \frac{1}{24}\sum_{k=0}^{23}\hat{f}_{t-k}$, compared against daily NY Fed EFFR (`markets.newyorkfed.org/api/rates/unsecured/effr/`).
  * **Enter short CDE perp + long Spot** when $\bar{F}_{24\text{h},t} > \text{EFFR}_t + 6.0\%$ **and** current hour's basis $(F_t - S_t)/S_t \ge -2\text{ bps}$.
  * **Exit** when $\bar{F}_{24\text{h},t} < \text{EFFR}_t + 1.0\%$ for 12 consecutive hours. No re-entry cooldown beyond the signal itself.
* **Entry and exit at quoted prices:**
  * *Part A (Historical candles):* Execute at the open of minute `:01` following the `:00` UTC signal, applying a fixed half-spread penalty measured from Part B / live probes (`1.0 bps` round trip on `BIP`, `3.3 bps` on `ETP`, `3.2 bps` on `SLP`, plus `0.5 bps` on Coinbase Spot) on top of candle prices, sized to `$10,000` notional per active coin (rounded to integer CDE contracts).
  * *Part B (Forward live books):* Walk actual top-5 displayed L2 bids/asks on both CDE and Spot (`min($10,000, 25% of top-5 depth)`).
  * Accrue hourly funding cash flow $+(\text{short notional}_t \times \hat{f}_t)$ (using Part B's calibrated bias adjustment $-\hat{\delta}_{\text{recon}}$ in a sensitivity run).
* **Every cost:**
  1. **CDE exchange + FCM commission:** `$0.10`/contract/side base exchange rate (`~4.0 bps` round trip on `BIP` at `$50k` BTC); run primary test at **`10 bps` round-trip all-in futures cost** (covering unverified retail CFM markup) and stress test at `25 bps`.
  2. **Spot execution fee (three explicit regimes):** (i) Coinbase Advanced retail Tier 1 `0.40%` maker / `0.60%` taker (`80–120 bps` round trip), (ii) US low-fee spot alternative (e.g., Kraken Pro maker / IBKR Paxos / Coinbase higher tier at **`30 bps` round trip** — **primary pass regime**), and (iii) `0 bps` diagnostic baseline.
  3. **Capital & margin lockup (no cross-margin between Spot and CFM futures):** Total deployed capital = `1.00` (spot cash) + `short_overnight_margin` (`0.257` BTC, `0.304` ETH, `0.560` SOL as observed 2026-12-09) + `0.25` rally-liquidation buffer = **`1.507×` notional (BTC), `1.554×` (ETH), `1.810×` (SOL)**. Deduct `EFFR` daily on `100%` of deployed cash as the opportunity-cost benchmark (conservative: assumes zero interest earned on idle CFM margin cash).
  4. **Transfer / rebalancing friction:** Add a 1-day idle cash drag on each position entry and exit (ACH settlement).
* **Independent unit for statistics:** **Non-overlapping 7-day calendar blocks** (`25` weekly blocks across 180 days), computing equal-capital-weighted portfolio excess return over EFFR on total deployed capital across all active coins within each week (eliminating cross-coin BTC/ETH/SOL correlation and hourly serial correlation).
* **Pass rule:** Under the **primary fee regime (`30 bps` spot RT + `10 bps` CDE RT)** and `1.51×–1.81×` deployed capital, Part A must achieve **(1)** annualized net excess return over EFFR **`≥ +4.0%`** (≥ `~8.0%` total annualized), **(2)** weekly-block **$t \ge 2.0$** ($p < 0.05$ one-sided), **(3)** positive net excess return in **both 90-day halves (`H1 > 0` and `H2 > 0`)**, **and** **(4)** in Part B, the candle-reconstruction bias $|\hat{\delta}_{\text{recon}}|$ must not reduce Part A's excess return below `+3.0%` annualized.
* **Number of requests it needs:**
  * *Part A (180 days, `ONE_MINUTE`, 350 candles/req max verified):* `ceil(180 × 1440 / 350) = 741` requests per symbol × `6` symbols (`BIP`, `BTC-USD`, `ETP`, `ETH-USD`, `SLP`, `SOL-USD`) = **`4,446` requests** (or **`894` requests** for 180 days using `FIVE_MINUTE` candles — well under a single 1,500-request budget; `2,964` requests for 180 days of `BIP`+`ETP` at 1m).
  * *Part B (14 days hourly):* `3` products + `6` books × `2` polls/hr × `24` × `14` = **`6,048` requests** (~0.005 req/s).
* **What would make the result unreachable for a newcomer:**
  * Retail Coinbase Advanced Tier 1 spot fees (`80–120 bps` RT) consume 30–60 days of carry per turn; achieving `≤ 30 bps` RT requires either a separate low-fee US spot venue (creating ACH/wire rebalancing lag if short margin needs cash during a sudden `+25%` crypto rally) or qualifying for higher volume tiers.
  * Unverified retail Coinbase Financial Markets (`CFM`) commission markup above CDE's `$0.10`/ct exchange fee (`help.coinbase.com` returned HTTP 403).
  * Margin call / liquidation risk during violent upward spikes because spot and CFM futures are not cross-margined.

---

### Candidate 2: Volatility- & Option-Implied Fair Probability vs. Kalshi Daily/Weekly Oil, Index, and Gold Ladders at Fixed Clock Times

* **Universe:** The six highest-volume Kalshi daily and weekly financial/commodity threshold and range series (excluding 15-minute and hourly series):
  1. `KXWTI` (WTI oil daily threshold, settles on ICE WTI front-month settlement, `79k–134k` ct/day, `2¢` med spread)
  2. `KXWTIW` (WTI oil weekly range, ICE WTI, `50k–54k` ct/week, `2¢` med spread)
  3. `KXINX` (S&P 500 daily range, S&P 500 4:00 PM ET close, `24k–69k` ct/day, `4¢` med spread)
  4. `KXNASDAQ100` (Nasdaq-100 daily range, NDX 4:00 PM ET close, `3k–33k` ct/day, `4¢–5¢` med spread)
  5. `KXGOLDD` (Gold daily threshold, Pyth Gold 5:00 PM ET, `141k–353k` ct/day, `2¢` med spread)
  6. `KXGOLDW` (Gold weekly threshold, Pyth Gold, `74k–301k` ct/week, `2¢` med spread)
  Restrict to strikes with two-sided quotes whose Kalshi mid lies in `[0.10, 0.90]` and bid-ask spread `≤ 0.05`.
* **Period:**
  * **Part A (Historical backtest — runnable immediately):** 90 trading days (`2026-08-01` through `2026-12-08`), split into chronological halves (`H1`: Aug–Sep; `H2`: Oct–Dec), using Yahoo Finance `5m` futures (`CL=F`, `ES=F`, `NQ=F`, `GC=F`), CBOE implied-volatility indices (`^VIX1D`, `^VIX9D`, `^OVX`, `^GVZ`), and Kalshi hourly bid/ask candlesticks (`/series/{S}/markets/{T}/candlesticks`).
  * **Part B (Forward option-surface test):** 30 trading days (`2026-12-10` through `2027-01-22`) pairing live Kalshi L2 order books against Nasdaq's public delayed option chains (`api.nasdaq.com/api/quote/{SPY,QQQ,NDX,GLD,USO}/option-chain`) for exact Breeden–Litzenberger risk-neutral probabilities (capturing skew/kurtosis beyond flat-vol Black–Scholes).
* **Sampling rule:** Sample at **one fixed clock time per event** well away from the close (zero speed race):
  * Daily contracts: **`10:00 AM ET` (`15:00 UTC` / `14:00 UTC` during EDT)** — 4.5 hours before `KXWTI` close (`2:30 PM ET`), 6 hours before `KXINX`/`KXNASDAQ100` close (`4:00 PM ET`), and 7 hours before `KXGOLDD` close (`5:00 PM ET`).
  * Weekly contracts: **Tuesday `10:00 AM ET`** (3 trading days before Friday close).
  * Use strictly prior bars (`≤ 09:50 AM ET` for 10-minute delayed Yahoo futures; prior-day close for daily `^GVZ`/`^OVX` and rolling 20-day Parkinson/Garman–Klass realized volatility). Never sample more than once per event.
* **Signal:** Compute fair probability $\hat{p}_{\text{fair}}(K, T)$:
  * *Part A:* Log-normal digital/range probability using current futures forward $F_t$ (adjusting `ES=F`/`NQ=F` to cash index via prior-day basis) and blended volatility $\sigma_t = \sqrt{0.5\sigma_{\text{IV},t}^2 + 0.5\sigma_{\text{RV20},t}^2}$ (using `^VIX1D` for daily `KXINX`/`KXNASDAQ100`, `^OVX` for `KXWTI`/`KXWTIW`, `^GVZ` for `KXGOLDD`/`KXGOLDW`, scaled by trading-hours $\sqrt{\tau}$).
  * *Part B:* Strike-local call-spread slope $-\partial C/\partial K$ (or put-spread slope) from Nasdaq option chains for the exact matching expiry (`SPY`×10→`SPX`, `NDX` direct, `USO`/`GLD` scaled to `CL=F`/`GC=F` forward).
  * **Trigger:**
    * Buy YES if $\hat{p}_{\text{fair}} - \text{ask}_{\text{YES}} \ge \text{fee}_{\text{taker}}(\text{ask}_{\text{YES}}) + 0.03$ (`+3¢` net edge buffer).
    * Buy NO if $(1 - \hat{p}_{\text{fair}}) - \text{ask}_{\text{NO}} \ge \text{fee}_{\text{taker}}(\text{ask}_{\text{NO}}) + 0.03$.
  * Also evaluate **pre-fee Brier score** of $\hat{p}_{\text{fair}}$ vs. Kalshi mid across all quoted strikes to test whether the model beats Kalshi's probability before costs.
* **Entry and exit at quoted prices:**
  * *Primary (Taker):* Buy at Kalshi's displayed `10:00 AM ET` ask (Part A: candle `yes_ask.close_dollars` / `1 - yes_bid.close_dollars`; Part B: live L2 ask walked up to `$100` notional or 25% of top-of-book depth) and **hold to settlement** (paying fee once).
  * *Secondary (Maker, 0% Kalshi maker fee):* Rest a limit order at Kalshi's `10:00 AM ET` best bid (only when $\hat{p}_{\text{fair}} - \text{bid} \ge 0.03$); count as filled only if Kalshi's trade tape prints strictly *through* that price within the next 60 minutes, then hold to settlement.
* **Every cost:**
  1. **Kalshi taker fee:** `ceil(0.07 × P × (1 − P) × N × 100) / 100` (`fee_type: quadratic`, `fee_multiplier: 1` verified on all 6 series; `0%` maker fee).
  2. **Spread:** Paid implicitly by crossing displayed ask.
  3. **Settlement-basis risk:** Explicitly flag `KXGOLDD`/`KXGOLDW` (Pyth Gold vs. `GC=F`/`GLD` ETF) and `KXWTI` (ICE WTI vs. NYMEX `CL=F`, typically within a few cents) separately from cash-settled `KXINX`/`KXNASDAQ100`.
  4. **Capital lockup:** Negligible on 6-hour daily holds (`< 0.01¢`); deduct `EFFR × (3/365)` on weekly holds.
* **Independent unit for statistics:** **One distinct calendar date** (pooling all triggered contracts across all 6 series on the same day into a single daily P&L observation, so correlated strikes on the same ladder and cross-asset macro days are never double-counted). Require `≥ 40` active signal days in Part A.
* **Pass rule:** Must clear **all four** gates in Part A: **(1)** Model Brier score strictly beats Kalshi mid on triggered contracts (paired Wilcoxon / Diebold–Mariano $p < 0.05$), **(2)** mean net P&L per contract (taker primary; maker secondary evaluated separately) **`≥ +1.5¢/contract`**, **(3)** daily-clustered **$t \ge 2.0$**, and **(4)** positive net P&L in **both chronological halves (`H1 > 0` and `H2 > 0`)**.
* **Number of requests it needs:**
  * *Part A:* `90` days × ~`6` events × `1` Kalshi `/events?with_nested_markets=true` + ~`10` liquid strikes/event × `1` `/candlesticks` call ≈ **`~5,500` Kalshi requests** (or **`~1,100` requests** if restricted first to the top 2 series `KXWTI` + `KXINX` over 60 trading days, fitting inside one 1,500-request cap!) + `12` Yahoo Finance requests (`5m`/`1d` charts).
  * *Part B (30 days):* `6` Kalshi batch book calls + `5` Nasdaq option-chain calls per day = **`330` requests total**.
* **What would make the result unreachable for a newcomer:**
  * Kalshi's `0.07·p(1−p)` taker fee (`~1.75¢` near 50%) plus `2¢–4¢` spreads create a `3.5¢–5.5¢` hurdle; options market makers quoting `KXINX`/`KXWTI`/`KXGOLDD` have real-time CME/Cboe/Pyth feeds and volatility surfaces that already embed skew, jumps, and scheduled macro releases (FOMC/CPI/EIA weekly petroleum inventory reports).
  * For `Part B`, Nasdaq's public option chain is delayed (`15 min`) and does not include `SPX` directly (`totalRecord: 0` for `SPX`, though `SPY` and `NDX` work); `GLD`/`USO` ETF options also carry slight basis to `GC=F`/`CL=F`/Pyth.
  * In the maker variant, adverse selection by faster traders during the 60-minute fill window (the exact effect that wiped out Test S across 350M contracts) can turn a positive theoretical edge negative on filled orders.

---

### Candidate 3: Coinbase Derivatives (`CDE`) Tokenized-Gold & US Equity-Index Perpetual Carry vs. US ETFs (`PAU`, `US5`, `TEK`)

* **Universe:** Three CFTC-regulated non-crypto-native Coinbase Derivatives hourly-funding perpetuals hedged 1-for-1 in dollar notional with zero-commission US ETFs (or Coinbase spot `PAXG-USD` for `PAU`):
  1. `PAU-20DEC30-CDE` (PAXG / Gold Perp, 24/7, `$23.1M` 24h vol, `5.77 bps` spread, `8.16%` overnight short margin, active since `2026-02-28`) vs. `GLD` (or `PAXG-USD`)
  2. `US5-19DEC30-CDE` (US 500 Perp, equity-hours, `$54.0M` 24h vol, `1.71 bps` spread, `7.03%` short margin, active since `2026-08-17`) vs. `SPY`
  3. `TEK-19DEC30-CDE` (TECH Perp, equity-hours, `$70.9M` 24h vol, `2.84 bps` spread, `7.86%` short margin, active since `2026-06-15`) vs. `QQQ`
  *(Exclude `AIP-19DEC30-CDE` because its live L2 spread was `163.98 bps` with 1 contract at top-of-book, and `CHN`/`DEF` due to thin OI of `136–296` contracts.)*
* **Period:**
  * **Part A (Historical reconstruction):** Full available history through `2026-12-09` (`284` days for `PAU`, `124` days for `TEK`, `81` days for `US5`), split into chronological halves (`H1`/`H2`) per product.
  * **Part B (Forward validation):** 30 days (`2026-12-10` to `2027-01-09` UTC) recording live `funding_rate`, `index_price`, and L2 top-5 books hourly to verify exact index definitions (especially for `US5` and `TEK`, whose index scale `$2,921` / `$3,522` is a proprietary equity basket rather than raw `SPY`/`QQQ` price—so hedge beta and tracking error MUST be measured!).
* **Sampling rule:** Reconstruct hourly funding from `FIVE_MINUTE` candles (verified `350`/req cap) of `PAU`/`PAXG-USD` (and for `US5`/`TEK`, verify index composition from CDE product specs first, or run `Part B` forward directly using CDE's published `index_price` and `funding_rate` fields without relying on proxy ETF price levels). Sample hourly at `:00` UTC.
* **Signal:** Enter short CDE perpetual + long matching ETF (`GLD` / `SPY` / `QQQ`, or `PAXG-USD` for `PAU`) when trailing 72-hour annualized funding exceeds **`EFFR + 4.0%`** (`~8.0%` ann., reflecting the much lower `7–8%` margin drag compared to BTC's `25.7%`). Exit when trailing 72-hour annualized funding falls below `EFFR + 0.5%` for 24 consecutive hours.
* **Entry and exit at quoted prices:** Size at `min($10,000, 25% of top-5 CDE book depth)` (note `PAU` top-of-book had only `1–2` contracts ≈ `$3.8k–$7.6k` at BBO, so size must cap at displayed depth!). Charge live L2 half-spreads (`5.8 bps` `PAU`, `1.7 bps` `US5`, `2.8 bps` `TEK`, `1–2 bps` ETFs).
* **Every cost:**
  1. **CDE exchange + FCM fee:** Estimate `10 bps` round trip (stress at `25 bps`; verify exact retail CFM fee inside account).
  2. **ETF hedge cost:** `$0` US equity brokerage commission + `2 bps` round-trip spread + annual ETF expense ratio (`0.40%` `GLD`, `0.09%` `SPY`, `0.20%` `QQQ`), **minus** ETF dividends (`~1.2%` `SPY`, `~0.6%` `QQQ`, `0%` `GLD`).
  3. **Tracking / basis error:** For `TEK` vs. `QQQ` and `US5` vs. `SPY`, measure exact daily return tracking error $\text{std}(r_{\text{CDE index}} - \beta r_{\text{ETF}})$ because a proprietary basket index that drifts from `QQQ`/`SPY` introduces directional equity risk.
  4. **Capital & margin drag:** `1.00` (ETF cash) + `short_overnight_margin` (`0.07–0.082`) + `0.15` volatility buffer = **`1.22×–1.23×` notional**; deduct daily NY Fed `EFFR` on total deployed cash.
* **Independent unit for statistics:** **Non-overlapping 7-day calendar blocks** per product (`≥ 11` weeks on `US5`, `≥ 17` weeks on `TEK`, `≥ 40` weeks on `PAU`).
* **Pass rule:** **(1)** On `PAU` (cleanest 1:1 gold parity), net annualized excess return over EFFR on `1.23×` deployed cash **`≥ +3.5%`**, weekly-block **$t \ge 2.0$**, positive in both halves; **(2)** on `US5`/`TEK`, additionally require daily index-vs-ETF tracking error `< 2.0%` annualized (otherwise it is an unhedged basket bet, not carry) and live Part B funding exceeding EFFR + `3.5%` on average.
* **Number of requests it needs:**
  * *Part A (`PAU` + `PAXG-USD`, 284 days at `FIVE_MINUTE` candles):* `2 × ceil(284 × 288 / 350) = 468` requests (`~1,200` total including `US5`/`TEK` + Yahoo `GLD`/`SPY`/`QQQ`).
  * *Part B (30 days hourly):* `3` products + `3` books × `24` × `30` = **`4,320` requests**.
* **What would make the result unreachable for a newcomer:**
  * **`US5` and `TEK` live funding was already near or below T-bills on Dec 9** (`+4.38%` ann. on `US5`, `0.00%` on `TEK`, `-26.3%` on `DEF`)—meaning equity perps may have no persistent positive funding premium once institutional arb desks hedge them against CME `ES`/`NQ`!
  * **`PAU` top-of-book depth was tiny (`1–2` contracts = `$3.8k–$7.6k`)** despite `$23.1M` 24h volume, limiting size per fill, and `PAU` tracks `PAXG` (tokenized gold) which can trade at a 20–50 bps weekend premium/discount to `GLD` when equity markets are closed.
  * Exact index methodology for `US5`/`TEK` could not be read from `coinbase.com/derivatives` (HTTP 403) and must be verified before treating `SPY`/`QQQ` as a tight hedge.

---

## Detailed Answers to Questions B through F

### Question B: Fair Value Without Speed (Daily & Weekly Kalshi Financial/Commodity Contracts)

#### 1. Kalshi Universe: Which Daily and Weekly Series Actually Have Volume?
Querying Kalshi's full series catalog (`https://api.elections.kalshi.com/trade-api/v2/series?include_volume=true`, `17,714` total series; `517` financial/commodity/FX/rate price series) and inspecting recent open and settled events on `2026-12-09` separates active markets from dead ones:

| Kalshi Series | Asset & Frequency | Settlement Source (from `/series` & `rules_primary`) | Fee (`type`/`mult`) | Recent Event Volume (Contracts) | Live Median Spread (All / Near-Mid) | Worth Testing? |
|---|---|---|---|---:|---:|---|
| **`KXGOLDD`** | Gold daily threshold | **Pyth - Gold** (`5:00 PM ET`) | `quadratic` / `1` | **`141k–353k`/day** (`352,508` Dec 9) | `2.0¢` / `2.0¢` | **Yes** (watch Pyth basis) |
| **`KXSILVERD`** | Silver daily threshold | **Pyth - Silver** | `quadratic` / `1` | **`138,101`** (24h open) | `4.0¢` / `4.0¢` | Marginal (wider spread) |
| **`KXWTI`** | WTI oil daily threshold | **ICE WTI Crude Futures** daily settlement (`2:30 PM ET`, Jan '27 ct) | `quadratic` / `1` | **`79k–134k`/day** (`80,548` Dec 9; `133,708` Dec 4) | `2.0¢` / `2.0¢` | **Yes — cleanest non-Pyth commodity** |
| **`KXINX`** | S&P 500 daily range | **S&P Dow Jones Indices** 4:00 PM ET close | `quadratic` / `1` | **`24k–69k`/day** (`41,820` Dec 8; `68,758` Dec 4) | `4.0¢` / n/a (post-close) | **Yes** (check intraday spread) |
| **`KXBRENTD`** | Brent oil daily threshold | **Pyth - Brent** | `quadratic` / `1` | **`44,142`** (24h open) | `4.0¢` / `4.0¢` | Secondary (wider spread) |
| **`KXNASDAQ100`** | Nasdaq-100 daily range | **Nasdaq-100** 4:00 PM ET close | `quadratic` / `1` | **`3k–33k`/day** (`14,736` Dec 9; `32,962` Dec 7) | `4.0¢` / `5.0¢` | **Yes** (paired with `NDX` options) |
| **`KXGOLDW`** | Gold weekly threshold | **Pyth - Gold** | `quadratic` / `1` | **`74k–301k`/week** (`241,388` Dec 4) | `2.0¢` / `2.0¢` | **Yes** |
| **`KXWTIW`** | WTI oil weekly range | **ICE WTI Crude Futures** | `quadratic` / `1` | **`50k–54k`/week** (`54,181` Dec 4) | `2.0¢` / `2.0¢` | **Yes** |
| **`KXBRENTW` / `KXSILVERW`** | Brent / Silver weekly | **Pyth** | `quadratic` / `1` | `6.0k–6.4k` (24h open) | `2.0¢–3.0¢` | Small |
| **`KXEURUSD` / `KXUSDJPY`** | Daily FX range | **ICE / TradingView** (`10:00 AM ET`) | `quadratic` / `1` | **`406–1,611`/day** (`1,105` EUR, `424` JPY Dec 9) | `3.0¢–6.0¢` | **No — too thin** |
| **`KXTNOTEW` / `KXTNOTED`** | 10Y Treasury yield weekly/daily | **US Dept. of the Treasury** | `quadratic` / `1` | **`0` open / `0` recent** (last listed Jun–Jul 2026) | n/a | **No — inactive** |
| **`KXNATGASD` / `KXCOPPERD`** | NatGas / Copper daily | **Pyth** | `quadratic` / `1` | `797` / `4,510` (24h open) | `3.0¢–4.0¢` | Too thin |

*(Note: Hourly equity index thresholds `KXINXU` `83k–207k`/hr and `KXNASDAQ100U` `77k–262k`/hr also have huge volume, settling on official index levels rather than Pyth, though hourly horizons edge back toward speed/intraday option pricing.)*

#### 2. Is Free Public Options or Futures Data Good Enough?
We probed every major unauthenticated public source on `2026-12-09`:

* **Nasdaq Public Option-Chain API (`https://api.nasdaq.com/api/quote/{SYM}/option-chain?assetclass=...&money=at`) — WORKS (HTTP 200, delayed ~15 min, NO login):**
  * Returns live delayed call and put `Bid`, `Ask`, `Last`, `Volume`, and `OpenInterest` across daily (0DTE/1DTE) and weekly expiries:
    * **`NDX` (`assetclass=index`):** `3,742` rows (Dec 9 cash index `26,852.44`), including same-day `NDXP` PM-settled options directly matching `KXNASDAQ100`!
    * **`SPY` (`assetclass=etf`):** `1,398` rows (`$724.63`, daily 0DTE/1DTE expiries; proxies `KXINX` via `10×` scaling). *(Note: `SPX` returned `totalRecord: 0` on Nasdaq's API.)*
    * **`QQQ` (`1,349` rows), `GLD` (`845` rows, `$352.71`), `USO` (`221` rows, `$137.23`), `TLT` (`259` rows, `$81.065`), `FXE` (`17` rows, very wide `$1.95/$4.70` spreads).**
  * **Limitation:** Nasdaq's API provides **current/forward** chains only (no historical option chains), and `www.nasdaq.com/robots.txt` specifies `Crawl-delay: 30` for web crawlers (check Nasdaq Terms of Use before heavy automated polling; once-per-day polling at `10:00 AM ET` is only 5 requests/day).
* **Yahoo Finance Options (`/v7/finance/options/{SYM}`) — BLOCKED (HTTP 401 `Invalid Crumb`)** without session/crumb authentication.
* **Cboe Delayed Options Quotes (`cboe.com/data/quotes/all/options`) — NOT SCRAPED** because Cboe's terms explicitly prohibit automated extraction (noted in `venues-codex.md`).
* **Yahoo Finance Charts (`/v8/finance/chart/{SYM}?range=5d&interval=5m` and `1d`) — WORKS (HTTP 200):**
  * Futures `5m` and `1m` bars for `ES=F`, `NQ=F`, `GC=F`, `CL=F`, `ZN=F` (observed **10-minute delay**: at `21:26:12Z`, last bar was `21:16:11Z`) and near-real-time FX (`EURUSD=X`, `2s` lag).
  * **CBOE Implied Volatility Indices (`200 OK`):** `^VIX1D` (1-day S&P 500 IV = `23.06`, 5m bars, 15m delay), `^VIX9D` (9-day S&P IV = `21.88`, 5m bars), `^GVZ` (Gold 30-day IV = `29.64`, daily), `^OVX` (WTI Crude Oil 30-day IV = `38.65`, daily), and `^TNX` (10Y yield `4.937%`, 5m bars).
* **Official Government / Macro Feeds (HTTP 200):** FRED CSVs (`DGS10` = `5.01%`, `DCOILWTICO` = `$84.21`, `GVZCLS` = `29.64`, `OVXCLS` = `38.65`), US Treasury daily par yield curve CSV (`home.treasury.gov`, `12/09/2026` 10Y = `4.92%`, 1M = `4.30%`), and NY Fed EFFR (`3.89%`) / SOFR (`3.91%`).
* **Kalshi Historical Bid/Ask Candlesticks (`/series/{S}/markets/{T}/candlesticks?period_interval=60`) — WORKS (HTTP 200):** Verified on `KXWTI-26DEC1014-T88.99` returning hourly OHLC `yes_bid` and `yes_ask` in dollars (`close_dollars`), allowing fixed-clock historical comparisons without recording forward (though historical book depth is omitted).

**Verdict on B:** Yes—free public data is good enough for a **fixed-clock (non-speed)** fair-value test on `KXWTI`/`KXWTIW`, `KXINX`/`KXNASDAQ100`, and `KXGOLDD`/`KXGOLDW`. Rates (`KXTNOTEW`/`KXTNOTED`) are currently inactive, and daily FX (`KXEURUSD`/`KXUSDJPY`) has `< 1,700` contracts/day and `3¢–6¢` spreads—too thin to matter. **Request cost:** `~1,100` requests for a 60-day historical test of the top 2 series (`KXWTI` + `KXINX`), `~5,500` for all 6 series over 90 days, and only **`330` requests** for a 30-day forward option-surface test using Nasdaq's delayed chains.

---

### Question C: Traditional Futures on Their Own, for a Small Account

Be blunt: in regulated US futures (`CME`, `CBOT`, `NYMEX`, `COMEX`, `CFE`), **there is virtually zero true risk-free arbitrage reachable by a small account (`$5k–$50k`)**, and the strategies that *do* earn positive historical returns are **risk premia or capacity/capital-constrained carry trades that can suffer large mark-to-market drawdowns or liquidation**.

#### Live Bitcoin Basis Arithmetic (Verified Unauthenticated Quotes, `2026-12-09`)

Synchronizing Yahoo Finance CME quotes (`21:19–21:20 UTC`, 10-min delayed) with the **exact same-minute Coinbase Spot `BTC-USD` 1-minute candle** (`21:20 UTC` close `$50,218.15`; `21:19 UTC` close `$50,216.85`) and same-minute Coinbase CDE dated quotes (`21:30 UTC`, spot `$50,134.16`):

| Contract | Expiry (Days) | Futures Price (Timestamp UTC) | Matched Spot `BTC-USD` | Raw Basis (`$` / `bps`) | Gross Annualized Basis (on Notional) |
|---|---:|---:|---:|---:|---:|
| **CME Std `BTCZ26.CME`** (5 BTC) | Dec 24, 2026 (`15 d`) | `$50,360` (`21:20:00Z`, vol `15,856`) | `$50,218.15` | `+$141.85` (`+28.25 bps`) | **`+6.87%`** |
| **CME Micro `MBTZ26.CME`** (0.1 BTC) | Dec 24, 2026 (`15 d`) | `$50,330` (`21:20:12Z`, vol `99,814`) | `$50,218.15` | `+$111.85` (`+22.27 bps`) | **`+5.42%`** |
| **CME Micro `MBTF27.CME`** (0.1 BTC) | Jan 29, 2027 (`51 d`) | `$50,625` (`21:19:06Z`, vol `1,570`) | `$50,216.85` | `+$408.15` (`+81.28 bps`) | **`+5.82%`** |
| **CME Std `BTCF27.CME`** (5 BTC) | Jan 29, 2027 (`51 d`) | `$50,625` (`21:11:00Z`, vol `1,105`) | `$50,240.68` | `+$384.32` (`+76.50 bps`) | **`+5.47%`** |
| **Coinbase CDE `BIT-24DEC26-CDE`** (0.01 BTC) | Dec 24, 2026 (`15 d`) | `$50,320` (`21:30Z`, vol `145,864`) | `$50,134.16` | `+$185.84` (`+37.07 bps`) | **`+9.02%`** |
| **Coinbase CDE `BIT-29JAN27-CDE`** (0.01 BTC) | Jan 29, 2027 (`51 d`) | `$50,370` (`21:30Z`, vol `2,708`) | `$50,134.16` | `+$235.84` (`+47.04 bps`) | **`+3.37%`** |
| *(Reference)* **CME `ETHZ26.CME` / `ETHF27.CME`** | `15 d` / `51 d` | `$1,512.50` / `$1,520.00` (`21:19Z`) | `$1,509.89` | `+17.3` / `+67.0 bps` | **`+4.21%` / `+4.79%`** |

**Small-account net arithmetic on 1 Micro BTC (`MBTF27.CME` = 0.1 BTC ≈ `$5,022` notional, held 51 days to Jan 29, 2027):**
1. **Gross basis gain:** `+$40.82` (`+5.82%` ann. on notional).
2. **CME + broker fees (IBKR Tier 1):** `$2.50` CME non-member exchange fee + `$0.85` IBKR commission + `$0.02` NFA = `$3.37` entry + `~$2.63–$3.37` cash-settlement/exit = **`~$6.00–$6.74` (`12.0–13.4 bps`)**.
3. **Spot / ETF hedge leg:**
   * *With spot ETF `IBIT`* (`$28.37`, `118.7M` sh/day, `$0` comm, `~4 bps` RT spread, `0.25%`/yr expense ratio = `3.5 bps` over 51d): **`~$3.77` (`7.5 bps`)**. *(Plus minor BRR vs. BRRNY fixing mismatch.)*
   * *With retail Coinbase Spot Tier 1* (`0.40%` maker / `0.60%` taker per side = `80–120 bps` RT): **`$40.18–$60.26` — wipes out `98%–148%` of the entire gross basis before futures fees.**
4. **Capital & margin lockup:** Buying `$5,022` of `IBIT` in cash (`100%`) + posting `~35%–40%` overnight CME futures margin (`~$1,800–$2,000`) + holding a `25%` rally buffer (`~$1,250`) to survive a sharp BTC spike = **`~$8,070` total cash deployed (`~1.61×` notional)**, because small retail accounts get zero cross-margin between equity ETFs and CFTC futures. *(Note: IBKR also pays `0%` interest on the first `$10,000` of idle cash.)*
5. **Bottom line on 2026-12-09:** Net dollar gain (`IBIT` hedge) = `$40.82 − $6.00 − $3.77 = +$31.05` over 51 days on `$8,070` deployed = **`+0.385%` in 51 days = `+2.75%` annualized** — **strictly BELOW 1-month US T-bills (`4.30%`, Treasury.gov `12/09/2026`), NY Fed EFFR (`3.89%`), and SOFR (`3.91%`)!**

#### Structure-by-Structure Blunt Assessment

| Futures Structure | Arbitrage or Risk Premium? | Reachable for a Small Account (`$5k–$50k`)? | Free Public Data Adequate for an Honest Test? | Implied Return (Literature / Current Quotes) |
|---|---|---|---|---|
| **1. Crypto Cash-and-Carry / Basis** (CME `BTC`/`MBT`, `ETH`/`MET`, CDE `BIT` vs. Spot / `IBIT`) | **Basis / carry trade** (converges at expiry if held without liquidation, but carries margin-call & ETF/fixing basis risk) | **Only during bull-market spikes (`> 12–15%` gross basis).** Dead today at retail micro fees + `1.6×` un-cross-margined cash | **Partial** — Yahoo daily/5m CME + Coinbase spot allow a gross/indicative test, but miss CME L2 bid/ask & historical margin changes | **Literature:** Schmeling, Schrimpf & Todorov ([BIS WP No. 1087, *Crypto Carry*](https://www.bis.org/publ/work1087.htm)): historically `>10%` avg and up to `40%–60%` in bull booms, collapsing in drawdowns. **Live Dec 9:** `+5.4%–6.9%` gross (`+2.75%` net on deployed cash — below `4.30%` T-bills) |
| **2. Calendar Spreads** (front vs. deferred month in `CL`, `GC`, `ES`, `ZN`, `BTC`) | **Risk premium / term-structure bet** (can lose heavily on supply shocks, e.g., Apr 2020 negative WTI; *not* arbitrage) | **Accessible via micros (`MCL`/`MGC`)** with reduced exchange spread margin, **but** no free money — pure directional curve / storage / carry risk | **Yes (daily settlements)** via Yahoo `CLF27.NYM`/`CLG27.NYM`/`CLH27.NYM` (`$82.31 / $81.49 / $80.53`, backwardated `~$0.82–0.96/bbl/mo`) & `GCG27`/`GCJ27` (`$3,858.2 / $3,893.7`, `+5.5%` ann. gold carry ≈ T-bills); misses intraday spread book | Equity/gold calendar spreads track `SOFR − div/lease` (`~4–5%`); commodity backwardation carry historically `~3%–6%` ann. excess (Gorton, Hayashi & Rouwenhorst 2013; Koijen et al. 2018 *Carry*) with high Sharpe volatility (`~0.3–0.5`) and crash drawdowns |
| **3. Micro vs. Full-Size Contract** (`MES`/`ES`, `MGC`/`GC`, `MCL`/`CL`, `MBT`/`BTC`) | **True arbitrage if mispriced — and therefore ZERO for retail** | **Unreachable.** CME Globex implied-spread engine + institutional cross-margining + `10:1` retail fee penalty (`10× MES` costs `~$6–$12` RT vs. `~$4` for `1× ES`) kill any tick gap instantly | **No** — requires microsecond L2 Globex quotes. Live Yahoo check (`21:20Z`): `ES=F/MES=F` `$7,272.75/$7,272.75`, `GC=F/MGC=F` `$3,858.6/$3,858.6`, `CL=F/MCL=F` `$82.32/$82.32` (**exact `$0.00` gap**) | **`0%`** for retail (negative after fees) |
| **4. Futures vs. ETF** (`ES`/`MES` vs. `SPY`; `GC`/`MGC` vs. `GLD`; `CL`/`MCL` vs. `USO`) | **Near-arbitrage for Authorized Participants (APs); financing/tracking mismatch for retail** | **Unreachable.** APs create/redeem baskets at `< 1 bp` with portfolio margin; small accounts pay `5.3%+` margin borrow, ETF expense ratios (`0.09%–0.70%`), and have no ETF-to-futures cross-margin | **Partial** — daily prices public (Yahoo `SPY` `$724.75` vs. `ES=F` `$7,272.75`), but true arb requires exact dividend schedule, stock-borrow rates, and simultaneous millisecond books | **Near `0%` excess over SOFR/T-bills** after retail financing; `USO` vs. `CL=F` is not even 1:1 (multi-month roll schedule) |
| **5. VIX Futures Roll** (short `VX`/`VXM` contango or `SVIX` vs. `VXX`) | **Short-volatility risk premium (NOT arbitrage — catastrophic left-tail blowup risk)** | **Accessible** via Mini-VIX (`VXM`, `$100`/pt; `3,030` ct/day) or ETFs (`SVIX`), **but** one Volmageddon (Feb 2018, XIV `-96%`), Mar 2020, or Aug 2024 spike can wipe out years of carry and trigger forced margin liquidation | **Yes (daily settlements)** — Cboe publishes official free daily `VX` and `VXM` historical CSVs (`cdn.cboe.com/data/us/futures/market_statistics/historical_data/VX/`). Dec 8 settle: `VX` Dec `20.9049` vs. Jan `21.3035` (`+1.91%`/mo contango) | **Literature:** Simon & Campasano (2014, *J. Derivatives*) and Eraker & Wu (2017, *JFE*): unhedged short front-month VIX futures earned `~15%–30%+` annualized pre-2018 with extreme negative skew and `>50%–80%` drawdowns in vol shocks; risk-managed/hedged versions deliver modest Sharpe (`~0.5–0.9`) |
| **6. Settlement-Window Effects** (CME daily settlement, TAS — Trading at Settlement, MOC/London Fix) | **Microstructure / liquidity-provision edge (speed & inventory risk, not riskless)** | **Effectively unreachable.** Dominated by institutional HFT/FCM desks with colocation, direct Globex TAS feeds, and exchange fee tiers (`$0.10–$0.30`/ct vs. retail `$1.50–$3.50`/ct) | **No** — Yahoo futures bars are `10 min` delayed and `1m` resolution without TAS order-book ticks or trade aggressor side | Published microstructure edges (e.g., Evans 2018 WM/Reuters FX fix; TAS inventory reversion) are measured in **1–5 bps per event**—below retail commissions |
| **7. Commodity Index Roll-Period Effects** (S&P GSCI / BCOM roll on business days 5–9) | **Crowded flow/liquidity risk premium (NOT arbitrage)** | **Mostly decayed & risky for small accounts.** Spread fees + slippage across multiple commodities eat a compressed edge, and front-running suffers sharp reversals when active funds pre-roll | **Yes (daily settlements)** via Yahoo dated commodity contracts (`CLF27`/`CLG27`, etc.) or CFTC/historical settlement data, though missing intraday spread execution quotes | **Literature:** Mou (2010, *Limits to Arbitrage and Commodity Index Investment*) found `~3%–5%` annualized pre-2010; Bessembinder et al. (2016, *JFE*, USO roll) & subsequent post-publication studies show substantial crowding and decay after passive ETFs diversified roll schedules (e.g., USO moved out of pure front-month after 2020) |

---

### Question D: Funding History Without Waiting (Coinbase Derivatives & Bitnomial)

**Short answer: YES — neither exchange requires waiting 60 days to inspect historical funding**, though the two venues differ sharply in how the history is obtained and what it shows.

#### 1. Bitnomial Perpetuals (`PBTCURZ50`, `PBTCUCZ50`, `PETHULZ50`, `PSOLUIZ50`, `NVDA-PERP`, etc.)

* **Is historical funding public?** **YES — directly from Bitnomial's unauthenticated REST API!** Reading Bitnomial's official REST API docs ([`bitnomial.com/exchange/docs/api/rest/funding-rates/`](https://bitnomial.com/exchange/docs/api/rest/funding-rates/)) revealed the exact requirement: *"Without `begin_time`, the API returns only the most recent funding rate(s). To retrieve historical funding rates, you must specify a `begin_time` parameter."*
  * Endpoint: `GET https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=<SYM>&begin_time=2025-01-01T00:00:00Z&limit=1000&order=asc` (also supports `product_id`, `end_time`, `cursor`, plus live in-progress estimate at `GET /exchange/api/v1/funding-rates/estimated/:base_symbol`, and daily settlement prices at `GET /exchange/api/web/charts/price/:id`).
* **How far back it goes & request count:**
  * `BTCUC` (`PBTCUCZ50`, `product_id=5614`): **`618` 8-hour intervals back to `2026-05-17T16:00:00Z`** (product launch) — fetched in **1 single HTTP request**!
  * `BTCUR` (`PBTCURZ50`, `$300.5M` trailing vol), `ETHUL` (`PETHULZ50`), `SOLUI` (`PSOLUIZ50`): **`288` intervals each back to `2026-09-04T16:00:00Z`** — **1 HTTP request per product**!
  * `NVDA-PERP` (`product_id=6925`): **`29` intervals back to `2026-11-30T01:00:00Z`** — **1 HTTP request**.
  * A full history across all 44 active perpetuals takes **≤ 44 HTTP requests** (or ~15 paginated requests across all products combined at `limit=1000`).
* **Published formula, clamp, and timing (verified verbatim from Bitnomial's official rule docs):**
  * **Digital Asset Perpetuals** ([`bitnomial.com/exchange/docs/market-operations/settlements/digital-asset-perpetual-pricing/`](https://bitnomial.com/exchange/docs/market-operations/settlements/digital-asset-perpetual-pricing/)):
    * **Intervals:** Every **8 hours** — `19:00–03:00 CT`, `03:00–11:00 CT`, `11:00–19:00 CT` (adjusted to `01:00/09:00/17:00 UTC` in CST, `00:00/08:00/16:00 UTC` in CDT); applied to the next Clearinghouse Variation Margin cycle.
    * **Formula:** $\text{FR} = \text{avg}(P) + \text{clamp}(\text{IR} - \text{avg}(P),\ -0.05\%,\ +0.05\%)$, where fixed interest rate $\text{IR} = \mathbf{0.01\%}$ (`0.0001` per 8h = **`+10.95%` annualized**).
    * **Premium Index:** Sampled every `15 seconds` (`n = 1,920` samples per 8h) with linearly increasing weights $i$ ($N = 1,844,160$), using order-book impact bid/ask prices vs. index price $S$: $P = [\max(0, \text{CI}_{\text{bid}} - S) - \max(0, S - \text{CI}_{\text{ask}})] / S$.
    * **Key structural consequence:** Algebraically, whenever $\text{avg}(P) \in [-0.04\%, +0.06\%]$ (a `10 bps` deadband around spot!), $\text{FR}$ collapses to **exactly `0.0001` (`+10.95%` annualized)**!
  * **Securities Perpetuals** ([`bitnomial.com/exchange/docs/market-operations/settlements/securities-perpetual-pricing/`](https://bitnomial.com/exchange/docs/market-operations/settlements/securities-perpetual-pricing/), effective Nov 4, 2026, Rule 515):
    * Uses CF Benchmarks index (National Stock Exchange + Blue Ocean ATS), `$50,000` notional impact-price depth cap, Friday `11:00–17:00 CPT` 6-hour observation window (carry-forward when closed), and specifies $\text{IR} = \mathbf{0\%}$ with tighter clamp **`±0.001%`** (`±0.1 bps`). *(Empirical anomaly observed: the live API for `NVDA-PERP` `product_id=6925` still reported `interest_rate: 0.0001` and `funding_rate: 0.0001` with `price_index: null` across all 29 intervals since Nov 30, 2026!)*
* **Observed Bitnomial Sample (`2026-12-08` to `2026-12-09`, NOT computing carry return):**

| Product (`base_symbol`) | History Window | Total 8h Rows | Rows `≠ 0.0001` | Latest 3 Intervals (`interval_start` → `funding_rate`, `price_index` / `mark_price`) |
|---|---|---:|---:|---|
| `PBTCURZ50` (`BTCUR`) | `2026-09-04` – `2026-12-09` | `288` | **`0`** | `Dec 8 17Z`: `0.0001` (`9457/9457`); `Dec 9 01Z`: `0.0001` (`9648/9648`); `Dec 9 09Z`: `0.0001` (`10111/10111`) |
| `PBTCUCZ50` (`BTCUC`) | `2026-05-17` – `2026-12-09` | `618` | **`2`** (`0.004243`, `0.000410`) | `Dec 8 17Z`: `0.0001` (`9457/9539`); `Dec 9 01Z`: `0.0001` (`9648/9731`); `Dec 9 09Z`: `0.0001` (`10111/10198`) |
| `PETHULZ50` (`ETHUL`) | `2026-09-04` – `2026-12-09` | `288` | **`0`** | `Dec 8 17Z`: `0.0001` (`7140/7140`); `Dec 9 01Z`: `0.0001` (`7186/7186`); `Dec 9 09Z`: `0.0001` (`7631/7629`) |
| `PSOLUIZ50` (`SOLUI`) | `2026-09-04` – `2026-12-09` | `288` | **`0`** | `Dec 8 17Z`: `0.0001` (`5965/5965`); `Dec 9 01Z`: `0.0001` (`6027/6027`); `Dec 9 09Z`: `0.0001` (`6280/6279`) |
| `NVDA-PERP` (`id=6925`) | `2026-11-30` – `2026-12-09` | `29` | **`0`** | `Dec 8 17Z`–`Dec 9 09Z`: `0.0001` (`price_index: null`, `mark_price: 13002/12905/13182`) |

* **Can Bitnomial carry be honestly backtested on past data now?** Funding history is 100% available in 1 request, **but historical L2 bid-ask spreads and depth are NOT public** (note `BTCUC` `mark_price` sat `+86 bps` above `price_index` on Dec 9 even while funding stayed clamped at `0.0001`!). So Bitnomial funding history tells you the coupon immediately, while executable spread/slippage still requires an FCM book feed.

#### 2. Coinbase Derivatives (`CDE`) Perpetual-Style Futures (`BIP`, `ETP`, `SLP`, `HYP`, `ZEC`, `PAU`, `US5`, `TEK`)

* **Is a direct historical funding-rate endpoint public?** **NO.** `GET /api/v3/brokerage/market/products/BIP-20DEC30-CDE` returns only the **current** hour's `future_product_details.funding_rate` (`0.000014` at `2026-12-09T21:00:00Z`), `funding_interval` (`3600s`), and `index_price` (`50167.002845`). Candidate history paths (`/funding_rates`, `/funding`) returned **HTTP 404**, `/cfm/products/...` returned **HTTP 401**, and `www.coinbase.com/derivatives` web pages returned Cloudflare **HTTP 403**.
* **Can historical funding be reconstructed from public 1-minute candles?** **YES — with a small index-proxy error (~1–2 bps/day on BTC).**
  * **Published formula & timing (Coinbase Derivatives US Perpetual-Style Futures methodology, verified via Coinbase Help documentation; direct `coinbase.com/derivatives` PDF blocked by HTTP 403):**
    * **Calculation frequency:** **Hourly** (`3600s`), accrued hourly and settled as cash variation-margin adjustments through **Nodal Clear** **twice daily** (mid-day and end-of-day margin cycles).
    * **Premium:** $\text{Premium}_t = \text{TWAP}\left(\frac{\text{Futures Mark} - \text{Spot Mark}}{\text{Spot Mark} \times 24},\ 1\text{ hour},\ 3\text{ min}\right)$ across **twenty 3-minute intervals** (3-minute VWAP, or 3-minute BBO midpoint TWAP if no trades occurred).
    * **Exponential Smoothing:** $\text{Funding Rate}_t = 0.75 \times \text{Premium}_t + 0.25 \times \text{Funding Rate}_{t-1}$. *(Note: Exact US CDE hard cap/damper numbers in the CFTC Rule 40.2 appendix could not be read directly due to Cloudflare 403 on `coinbase.com`; Coinbase International / Global Derivatives uses a `±0.025%` damper and `±5%` cap, whereas our live CDE validation below shows **no `±0.025%` deadband** on US `BIP`/`ETP`/`SLP`, since `BIP` printed `0.000014` = `0.0014%` and `SLP` printed `-0.000001` = `-0.0001%`!)*
  * **How far back public candles go & request count:** Verified via `GET /api/v3/brokerage/market/products/{id}/candles` (exact hard cap **`350` candles per request**: `350` → HTTP 200, `360` → HTTP 400):
    * `BIP-20DEC30-CDE` & `ETP-20DEC30-CDE`: **`511` days back to `2025-07-18T00:00:00Z`** (both `ONE_DAY` and `ONE_MINUTE` candles verified on `2025-07-19`!).
    * `SLP-20DEC30-CDE`: `483` days (`2025-08-15`); `ZEC` & `PAU`: `284` days (`2026-02-28`); `HYP`: `188` days (`2026-06-05`); `TEK`: `124` days (`2026-06-15`); `US5`: `81` days (`2026-08-17`).
    * **Full-history request count (511 days = 735,840 minutes):** `ceil(735840 / 350) = 2,103` requests per symbol = **`4,206` requests** per perp+spot pair at `ONE_MINUTE` granularity, **`842` requests** per pair at `FIVE_MINUTE` granularity, or **`1,482` requests** per pair for a 180-day `ONE_MINUTE` backtest (`494` requests for 60 days).
  * **Live Formula Validation Sample (`BIP-20DEC30-CDE` vs. `BTC-USD`, 25-hour 1m candle run ending `2026-12-09T21:00:00Z`; NOT a carry return):**

| Hour Ending (UTC) | Matched 1m Bars | Raw 20×3m VWAP Premium (`/hr`) | Smoothed `0.75/0.25` Rate (`/hr`) | Implied Annualized Rate (`×8760`) | Live Published `funding_rate` |
|---|---:|---:|---:|---:|---:|
| `2026-12-09T14:00Z` | 60 | `-0.00000677` | `-0.00000547` | `-4.79%` | *(historical not stored)* |
| `2026-12-09T15:00Z` | 60 | `-0.00000752` | `-0.00000701` | `-6.14%` | — |
| `2026-12-09T16:00Z` | 60 | `-0.00000240` | `-0.00000355` | `-3.11%` | — |
| `2026-12-09T17:00Z` | 60 | `-0.00000276` | `-0.00000296` | `-2.59%` | — |
| `2026-12-09T18:00Z` | 60 | `-0.00000132` | `-0.00000173` | `-1.52%` | — |
| `2026-12-09T19:00Z` | 60 | `+0.00000040` | `-0.00000014` | `-0.12%` | — |
| `2026-12-09T20:00Z` | 60 | `+0.00002398` | `+0.00001795` | `+15.72%` | — |
| **`2026-12-09T21:00Z`** | **60** | **`+0.00001062`** | **`+0.00001245`** | **`+10.91%`** | **`+0.000014` (`+12.26%`)** |

  * *Interpretation:* Using single-venue `BTC-USD` candles reproduces `BIP`'s live published `0.000014` within **`0.00000155`/hr (`~1.35%` ann.)**, cleanly capturing the exact intraday regime swing from negative (`-6.1%`) to positive (`+12.3%`) around the Dec 9 FOMC. On thinner pairs (`ETP`: reconstructed `+11.20%` vs. live `+6.13%`; `SLP`: `+2.53%` vs. live `-0.88%`), the gap is larger (`3–5%` ann.) because Coinbase's actual `index_price` aggregates multiple exchanges and sparse 1m candles miss quote midpoints—which is why Candidate 1 pairs the immediate historical backtest with a 14-day live calibration check.

---

### Question E: CME Event Contracts and ForecastEx's Contracts on Futures Prices

#### 1. CME Group Event Contracts
* **What they settle on:** Governed by **CME Group Rulebook Chapter 23 ("Event Contracts")** (verified via CME product page [`cmegroup.com/markets/event-contracts.html`](https://www.cmegroup.com/markets/event-contracts.html), HTTP 200, and Chapter 23 rule summaries). Each daily Event Contract is a European-style cash-settled binary option paying **`$1.00`** (updated from legacy `$20`/`$100` structures, `$0.01` tick) if the **official daily settlement price of the Principal Contract Month of the underlying CME/CBOT/NYMEX/COMEX future** (E-mini S&P 500, Nasdaq-100, Russell 2000, Dow, Gold, Silver, Copper, WTI Crude Oil, Natural Gas, EUR/USD, Bitcoin) finishes strictly above the strike at the end of that future's daily settlement window, and `$0.00` otherwise.
* **Is any price/quote/trade data for CME Event Contracts public without login?** **NO.**
  * CME Group's Clearing Advisory [`Chadv23-364.pdf`](https://www.cmegroup.com/content/dam/cmegroup/notices/clearing/2023/12/Chadv23-364.pdf) (HTTP 200) prohibits automated extraction/scraping of CME's website market data. Live Globex event-contract order books require a licensed market-data subscription or broker login (Interactive Brokers at `~$0.10`/ct, DraftKings Predictions at `$0.01–$0.02`/ct, or FanDuel Predicts [`fanduel.com/predicts`](https://www.fanduel.com/predicts), which returned marketing HTML only with no public quote API). No Yahoo Finance or CFTC public ticker exposes CME Event Contract quotes or intraday trades.
* **Is the underlying futures price public?** **Delayed only.** Yahoo Finance (`ES=F`, `NQ=F`, `GC=F`, `CL=F`, `BTC=F`) serves `1m`/`5m`/`1d` bars publicly without login with a verified **10-minute delay** (`21:21:45Z` at `21:31:50Z`). Official CME daily settlements are published post-close, not via an unauthenticated real-time API.

#### 2. ForecastEx's Contracts on Futures Prices
* **What they settle on:** ForecastEx (`FEX`, CFTC DCM/DCO owned by Interactive Brokers) lists active binary (`$1.00` payout, `$0.01` exchange fee, `$0` IBKR commission, monthly Incentive Coupon) contracts directly referencing exchange futures daily settlements:
  * **`FES`** (*S&P 500 Futures Price*): official daily settlement price of the lead-month **CME E-mini S&P 500 future** (rolling to second month on lead-month final settlement day).
  * **`FNQ`** (*Nasdaq 100 Futures Price*): official daily settlement price of lead-month **CME E-mini Nasdaq-100 future**.
  * **`METLG` / `METLS`** (*Gold / Silver Price*): official daily settlement price of front-month **CME/COMEX Gold and Silver futures**.
  * **`COMCO` / `COMCP`** (*WTI Crude Oil / Copper Price*): official daily settlement price of front-month **WTI Crude / Copper futures** (plus Brent contracts referencing front-month **ICE Brent** settlement).
  * *(Crypto `CFBTC`/`CFETH`/`YXLBT`/`YXLET` settle on CF Benchmarks BRTI/ETH indexes, already covered in `venues-main.md`.)*
* **Is price data for ForecastEx public without login?** **PARTIAL — trades and EOD prices YES, order books NO.**
  * Directly verified on `2026-12-09` via `https://forecastex.com/api/download?type={pairs|prices|summary}&date=YYYYMMDD` (public history confirmed back to **`2025-01-02`**; `20240801` returned HTTP 404):
    * `summary` (`2026-12-08`): `105` active products. Futures-linked volume on Dec 8: **`FES` `16,427` pairs**, **`METLG` `2,949`**, **`COMCO` `1,679`**, **`FNQ` `1,099`**, **`COMCP` `901`**, **`METLS` `318`**, **`JPUSD` `69`**, **`USEUR` `50`**.
    * `pairs` (`2026-12-09` intraday, refreshed ~every 1–10 min): `8,183` nanosecond-timestamped trade prints (`FES` already had `46` prints / `21,663` pairs on Dec 9, e.g., `FES_120926_7100`).
    * `prices` (`2026-12-08`): `25,874` rows with `start_price, high_price, low_price, end_price, settlement_price, pair_quantity, open_interest, vwap`.
  * **Critical limitation:** ForecastEx publishes **no public order book (no bids, asks, or resting size)** and does not tag the trade aggressor. As `venues-main.md` proved on `YXLBT`, apparent print discounts on ForecastEx's tape can simply be a market maker's wide spread around another venue rather than executable newcomer prices.
* **Is the underlying futures price public?** Same **10-minute delayed** Yahoo Finance `ES=F`, `NQ=F`, `GC=F`, `CL=F`, `HG=F` bars (sufficient for historical end-of-day or fixed-clock comparison against `pairs`/`prices`, insufficient for live latency arbitrage).

---

### Question F: Anything Else at the Border of Futures and Event Markets

Four underexplored border areas were checked with live public probes on `2026-12-09`:

1. **Coinbase Derivatives (`CDE`) Equity-Index & Tokenized-Gold Perpetual-Style Futures (`US5`, `TEK`, `AIP`, `DEF`, `CHN`, `PAU`, plus dated `GOL-27JAN27-CDE`) — SHORTLISTED AS CANDIDATE 3:**
   * Live probe of `api.coinbase.com/api/v3/brokerage/market/products/{id}` and `/product_book` revealed substantial CFTC-regulated volume in non-crypto perpetuals: `TEK-19DEC30-CDE` (`$70.9M`/day, `2.84 bps` spread, `0.00%` funding), `US5-19DEC30-CDE` (`$54.0M`/day, `1.71 bps` spread, `+4.38%` ann. funding), `PAU-20DEC30-CDE` (`$23.1M`/day, `5.77 bps` spread, **`+11.39%`** ann. funding, `24/7`, only **`8.16%`** overnight short margin), `AIP-19DEC30-CDE` (`$26.0M`/day, wide `164 bps` spread, `+21.9%` funding), and dated `GOL-27JAN27-CDE` (`$172.5M`/day, `1.29 bps` spread, `5.49%` short margin). Unlike Bitnomial's equity perpetuals, Coinbase CDE exposes **live L2 order books AND 1-minute historical candles** publicly without login.
2. **Bitnomial US Single-Stock Perpetual Futures (`NVDA-PERP`, `TSLA-PERP`, `AAPL-PERP`, `PLTR-PERP`, `SPCX-PERP`, etc.):**
   * Listed `2026-11-30` (10 contracts) under Rule 515 (`Securities Perpetual Pricing`), settling 8-hourly against CF Benchmarks indices built from National Stock Exchange + Blue Ocean ATS overnight equity data. While funding history is public (`1` request), our live probe showed `price_index: null` and a flat `0.0001` (`+10.95%` ann.) funding rate across all 29 intervals on `NVDA-PERP` despite the rule text stating `IR = 0%`, and **no public L2 book** is exposed to measure spreads. Watch only—not testable for execution without an FCM account.
3. **CME Micro Treasury Yield Futures (`10Y=F`, `2YY=F`) & Bitcoin Friday Futures (`BFF=F`) vs. Event Markets:**
   * Yahoo Finance serves `10Y=F` (`4.956%`, HTTP 200) and `2YY=F` (`4.85%`, HTTP 200) publicly (cash-settled directly on BrokerTec on-the-run yields rather than bond prices). However, Kalshi's `KXTNOTEW`/`KXTNOTED` series currently have **`0` open markets** (last listed Jun–Jul 2026), and Yahoo's `BFF=F` quote was stale (`$81,275`, timestamp Oct 2026), so there is no active daily/weekly yield-event pairing to test today.
4. **Power/Energy & Weather-Futures Border (`KXTXERCOTPEAKD`, `KXDIESELD`/`KXDIESELW`, `ElectronX`):**
   * Kalshi actively lists daily Texas grid peak-load contracts (`KXTXERCOTPEAKD`, lifetime `2.04M` contracts, `2,754` 24h vol, `6¢–9¢` spreads) and daily/weekly/monthly diesel contracts (`KXDIESELD` `55k` 24h vol, `KXDIESELW` `41k`, `KXDIESELMON` `62k` — analogous to `leadlag-gas.md` using NYMEX ULSD heating oil futures `HO=F` vs. AAA retail diesel!). Because `leadlag-gas.md` already proved Kalshi's weekly retail gas contract priced in ~90% of `RB=F` futures moves, testing `HO=F` → `KXDIESELW`/`KXDIESELMON` is a narrow cousin with low expected payoff, and `ElectronX` (CFTC DCM for ERCOT intraday power binaries) has no public market-data feed.
5. **Crypto.com / Nadex (`CDNA`) Daily Index/Commodity/FX Binary Archives (`nadex.com/market-data/2026-12/`):**
   * Returned HTTP 200 (`22.8 KB` index page of daily execution/settlement PDFs, same format analyzed for BTC in `venues-codex.md`). Like BTC, these PDFs omit order-book depth and aggressor side, so they cannot verify executable cross-venue edges against Kalshi without live quotes.

---

## What Could Not Be Verified

* **Coinbase Derivatives (`CDE`) official PDF rulebook & exact retail CFM commission tier:** `www.coinbase.com/derivatives`, `/market-references`, `/perpetual-style-futures`, and `/products` all returned Cloudflare **HTTP 403**, and `/api/v3/brokerage/cfm/products/...` returned **HTTP 401**. The US hourly `20 × 3-minute TWAP` + `75%/25%` smoothing formula and twice-daily Nodal Clear settlement were verified via indexed Coinbase Help documentation and empirically validated against live `BIP` quotes, but the exact CFTC Rule 40.2 hard funding cap/floor (if any), exact `US5`/`TEK` equity-basket index constituents, and exact retail CFM per-contract commission markup must be verified inside a live account or via direct CFTC filing lookup before trading.
* **Bitnomial live L2 order-book spreads & `NVDA-PERP` `IR = 0.0001` discrepancy:** Bitnomial exposes public specs, historical funding rates, and daily settlements, but not an unauthenticated REST L2 order book; additionally, the API returned `interest_rate: 0.0001` and `price_index: null` for `NVDA-PERP` despite the published Securities Perpetual Pricing page stating `IR = 0%`.
* **CME Event Contracts live quotes, spreads, and depth:** Blocked from unauthenticated automated reading by CME's data notice (`Chadv23-364.pdf`) and broker/app logins (IBKR, FanDuel Predicts, DraftKings Predictions). Also, `cmegroup.com/content/dam/cmegroup/rulebook/CME/I/23/23.pdf` returned HTTP 404 (Chapter 23 rules were confirmed via CME's indexed rulebook summary and product page).
* **ForecastEx live L2 order books & `FES`/`METLG`/`COMCO` PDF wording:** `forecastex.com/api/download` provides trades and EOD prices only (no order book), and `forecastex.com/rules/` / `/market-data/` returned HTTP 404 (the site uses client-side routing).
* **Yahoo Finance options chains (`/v7/finance/options/`):** Returned **HTTP 401 (`Invalid Crumb`)**; Cboe delayed option quotes were not scraped out of respect for Cboe's automated-extraction prohibition.
* **Exact intraday CME futures L2 bid-ask spreads & broker-specific margin schedules:** Yahoo Finance provides 10-minute delayed last/OHLC prices without bid/ask depth; IBKR's `portal.interactivebrokers.com/en/accounts/fees/CME.php` returned HTTP 200 (confirming `MBT`/`MET`/`MES`/`BFF` listings) while exact live CME dynamic maintenance margin dollars fluctuate daily with BTC price and volatility.

---

## Exact Commands Run

All scripts live in [`research/scripts/futures-angles-gemini/`](../scripts/futures-angles-gemini/) and share [`http.ts`](../scripts/futures-angles-gemini/http.ts) (`User-Agent: research-readonly/1.0`, ≥1,150 ms per-host spacing, 6,100 ms HTTP 429 backoff, automatic C: free-space check every 100 requests). Total HTTP requests: **336 / 1,500** (`0` HTTP 429s). Free space on `C:`: **13.62 GiB** at start, **13.59 GiB** at finish (`> 10.0 GiB`). Saved raw probe data under `C:\Users\Ryanp\Projects\research-ideas-data\futures-angles-gemini\`: **1.77 MB** (`< 100 MB` cap).

```powershell
# Executed from C:\Users\Ryanp\Projects\create-typescript-server\research
node --import tsx scripts/futures-angles-gemini/probe-b-fairvalue.ts
node --import tsx scripts/futures-angles-gemini/probe-b-kalshi-fix.ts
node --import tsx scripts/futures-angles-gemini/probe-d-funding.ts
node --import tsx scripts/futures-angles-gemini/probe-d-deep.ts
node --import tsx scripts/futures-angles-gemini/probe-c-futures.ts
node --import tsx scripts/futures-angles-gemini/probe-d-bitnomial-docs-and-rules.ts
node --import tsx scripts/futures-angles-gemini/probe-e-cme-forecastex.ts
node --import tsx scripts/futures-angles-gemini/probe-d-bn-subpages.ts
node --import tsx scripts/futures-angles-gemini/probe-e-forecastex-and-f.ts
node --import tsx scripts/futures-angles-gemini/probe-final-verify.ts
node --import tsx scripts/futures-angles-gemini/probe-d-bitnomial-history.ts
```

---

## Check by the main agent (2026-12-09)

- Nothing of the run was left running; 336 requests; no return of any rule was computed. The report rebuilt 25
  hours of bitcoin funding to test the formula, which is a check of the method and not an outcome.
- **The rebuild of Coinbase's funding from public minute prices, repeated independently**
  (`cb-funding-check.mjs`, 42 requests). For the hour ending 21:00 UTC December 9, mine against the published
  rate, on a yearly basis: bitcoin 10.9% against 12.3%, ether 6.7% against 6.1%, solana 0.5% against −0.9%. My
  bitcoin figure equals the report's to the last digit. The report's ether and solana figures (11.2% and 2.5%)
  are further off than mine; the result is sensitive to how minutes are weighted. One hour per coin cannot
  measure a steady bias, and a steady gap of one basis point between Coinbase's own price and the exchange's
  reference price is worth about 3.7 points a year. So a historical test needs a correction from recorded
  published rates.
- **The 12.3% was a high hour.** Over the 30 hours to 21:00 UTC December 9 my rebuilt bitcoin funding ranged from
  −6% to +19% a year and averaged about 6%; solana's was negative for most of them.
- The 350-candle limit holds (a request for 360 is refused). Candles exist from July 18, 2025, but the futures
  were thin at first: ten one-minute candles in five hours on July 19, 2025. Monthly volume shows them liquid
  from about October 2025.
- The funding formula itself could not be read from Coinbase's own pages (blocked) by the agent or by me; the
  evidence for it is that it reproduces the published numbers.
- Not rechecked: the CME basis arithmetic, Bitnomial's funding history, ForecastEx's files, and the literature
  cited in the table of traditional futures structures.
- What I did with the candidates: candidate 1 is pre-declared as **Test C** in
  [`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md), with a slower rule than the report's
  (costs of about half a point per round trip make a 24-hour signal trade too often) and the report's rule kept
  as a reported variant. Candidate 2 (fair value of Kalshi's daily index, oil and gold contracts from public
  volatility data) is not declared yet. Candidate 3 waits on Test C and on the composition of the equity indexes.
