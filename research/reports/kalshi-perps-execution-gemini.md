# Execution Feasibility Study: Short Kalshi Gold Perpetual (`KXGOLDPERP`) vs. Long CME Gold Future (Test K3)

**Status:** Facts-and-measurement study only (read-only, public sources only, fetched 2026-12-10 UTC). This report does not score Test K3, fetch any historical futures price series, or compute strategy profit-and-loss.

## Summary

**Yes — one US retail person could operationally put on both legs of Test K3 at small size (~$10,000 notional) and hold them for ten weeks without rolling, provided they use CME's April 2027 1-Ounce Gold contract (`1OZJ27`) rather than Micro Gold (`MGC`) or February 2027.** Both venues are CFTC-regulated, accessible to US retail individuals, and liquid enough for $10,000–$100,000 execution, but several structural details differ materially from Test K3's placeholder assumptions:

1. **Kalshi gold order-book liquidity is far deeper than needed for $10,000 or $100,000.** Across 31 order-book snapshots taken 60 seconds apart on 2026-12-10 (`16:48:33` to `17:18:34 UTC`), `KXGOLDPERP` had a median bid-ask spread of **1.34 bps** and median resting bid depth of **$376,741 within 5 bps** of the mid and **$860,894 within 10 bps** (minimum $186,003). Both a **$10,000** short (median VWAP slippage **0.94 bps**, max worst-fill **1.61 bps**) and a **$100,000** short (median VWAP slippage **1.67 bps**, max worst-fill **2.94 bps**) filled cleanly inside 10 bps of the mid in **31 of 31 samples**.
2. **Kalshi Prime's published FCM commission for Metals Perpetuals is 0.72 bps taker / 0.12 bps maker at Tier 0 — not 12 bps — but the exchange-level fee schedule could not be verified.** Kalshi's exchange fee page (`https://kalshi.com/fee-schedule`) and PDF (`https://kalshi.com/docs/kalshi-fee-schedule.pdf`) both returned HTTP 429 (`Vercel Security Checkpoint`) to unauthenticated requests, as did the previously saved file `kalshi-fee-schedule-463d26de.pdf`. However, Kalshi Prime LLC's official regulatory `Fee Disclosure Statement.pdf` (as of October 28, 2026, fetched `2026-12-10T16:53:44Z`) lists a Tier 0 (<$100k 30-day trailing volume) base FCM commission of 12 bps taker / 2 bps maker, *plus* a product-specific rule charging **6% of the base rate on Metals Perpetuals** (**0.72 bps taker / 0.12 bps maker**). Whether KalshiEx LLC adds any separate exchange fee on top of Kalshi Prime's FCM commission could not be verified because `kalshi.com/fee-schedule` is behind the anti-bot checkpoint.
3. **At ~$10,000 notional, Micro Gold (`MGC`) is too large; the retail leg must use 1-Ounce Gold (`1OZ`) in April 2027 (`1OZJ27`).** On a single current quote (`2026-12-10T16:47:28Z`), April 2027 COMEX gold (`GCJ27.CMX`) traded at **$3,791.60/oz**. One `MGC` contract (10 oz) is **$37,916** notional (3.8× a $10,000 leg), whereas one `1OZ` contract (1 oz, cash-settled) is **$3,791.60**. A retail trader targeting ~$10,000 must size in discrete 1-oz steps — e.g., **3 × `1OZJ27` = $11,374.80** (matched cleanly on Kalshi with 3,000 `KXGOLDPERP` contracts, since `KXGOLDPERP` is 0.001 oz/contract ≈ $3.74). February 2027 cannot be held through February 23, 2027: `1OZG27` terminates trading on **January 27, 2027**, and physically delivered `MGCG27` hits First Notice Day on **January 29, 2027**. April 2027 cleanly spans December 15, 2026 to February 23, 2027 (`1OZJ27` last trade **March 29, 2027**; `MGCJ27` First Notice **March 31, 2027**).
4. **Explicit round-trip execution cost on the futures leg is roughly 3.5–5.8 bps for `1OZ` (plus futures bid-ask spread) and ~0.5–0.7 bps for `MGC` (plus spread).** Under CME's NYMEX/COMEX fee schedule effective December 7, 2026, the non-member Globex exchange fee is **$0.50/side** for `1OZ` (1.32 bps) and **$0.70/side** for `MGC` (0.18 bps). At **NinjaTrader** (Free plan), published all-in fees (commission + clearing + exchange + NFA) are **$1.09/side** for `1OZ` (**5.75 bps round-trip** at $3,791.60) and **$1.29/side** for `MGC` (**0.68 bps round-trip** at $37,916). At **Interactive Brokers**, commission is **$0.15/side** (`1OZ`) or **$0.25/side** (`MGC`) plus exchange/NFA fees (~$0.67/side ≈ **3.5 bps RT** for `1OZ`; ~$0.97/side ≈ **0.51 bps RT** for `MGC`, excluding any clearing pass-through variance). At **Webull**, Micro futures commission is **$0.25/side** plus exchange, clearing, and NFA fees. (One minimum tick on `1OZ` is $0.25 = 0.66 bps; on `MGC` is $0.10/oz = 0.26 bps.)
5. **Margin cash and program-cap realities:** CME's current exchange minimum margin for both `1OZ` and `MGC` is **6.0% maintenance / 6.6% HRP initial** (CME Clearing Advisory 26-389, effective Nov 24, 2026), yielding overnight initial/maintenance requirements of **$247.50 / $225.00** per `1OZ` at NinjaTrader, **$251.90 / $229.00** at Webull, and **$353.89 / $307.73** at Interactive Brokers. **None of the three retail brokers pay interest on cash held as futures margin** (0% at all balances). On Kalshi, `KXGOLDPERP` requires ~**7.12%** initial margin (`14.05×` max short leverage), trades **24/7** (including weekends and holidays, except Thursday 3:00–5:00 AM ET maintenance), has no expiration date or maximum holding period, and is eligible for the 7% APY program — which officially began **October 15, 2026** (`Perpetual Futures Interest Program.pdf`) and can be modified or terminated by Kalshi Prime on **one week's notice** (or earlier if the $7M payout cap is reached). Critically, **only USD cash actively posted as collateral on open positions earns 7%** (unallocated perps cash earns 3.50%), and **neither Kalshi's help pages nor the Program Terms disclose how much of the $100M capacity is currently used or how much of the $7M cap has been paid.**

---

## Part 1: Kalshi's Public Order Books, Trades, and Candlesticks for Perpetuals

### 1.1 Public Endpoints Identified in Documentation

Documentation fetched from `https://docs.kalshi.com` (`2026-12-10T16:46:43Z`–`16:46:52Z`) and local index `C:\Users\Ryanp\Projects\research-ideas-data\kalshi-perps\docs\margin.md`. Production REST base URL: `https://external-api.kalshi.com/trade-api/v2/margin`.

| Purpose | Endpoint | Notes (from OpenAPI docs) | Doc Source & Fetch Time (UTC) |
|---|---|---|---|
| Single order book | `GET /margin/markets/{ticker}/orderbook` | Optional `depth` (`0` = all levels), `aggregation_tick_size`. Levels are `[price_dollars, count_fp]`. | [get-market-orderbook.md](https://docs.kalshi.com/margin-rest/market/get-market-orderbook.md) (`2026-12-10T16:46:43Z`) |
| Multi-market order books | `GET /margin/markets/orderbooks?tickers=...` | Up to 100 comma-separated tickers; returns full bid/ask arrays in one call. | [get-multiple-market-orderbooks.md](https://docs.kalshi.com/margin-rest/market/get-multiple-market-orderbooks.md) (`2026-12-10T16:46:45Z`) |
| Market stats & marks | `GET /margin/markets?tickers=...` (or `/markets/{ticker}`) | Returns `contract_size`, `bid`/`ask`, `reference_price`, `settlement_mark_price`, `liquidation_mark_price`, `short_leverage_estimates`, `open_interest_notional_value_dollars`. | [get-market.md](https://docs.kalshi.com/margin-rest/market/get-market.md) (`2026-12-10T16:46:46Z`) |
| Market schedules | `GET /margin/markets/schedules?tickers=...` | Recurring NY cron hours and holiday closures; empty crons mean 24/7 continuous trading. | [get-market-schedules.md](https://docs.kalshi.com/margin-rest/market/get-market-schedules.md) (`2026-12-10T16:46:48Z`) |
| Public trades | `GET /margin/trades` | Filters: `ticker`, `min_ts`, `max_ts` (Unix seconds), `limit` (max 1000), `cursor`, `is_block_trade`. | [get-trades.md](https://docs.kalshi.com/margin-rest/market/get-trades.md) (`2026-12-10T16:46:49Z`) |
| Candlesticks | `GET /margin/markets/{ticker}/candlesticks` | Required `start_ts`, `end_ts` (Unix seconds), `period_interval` (`1`, `60`, or `1440` min; max 5,000 bars). | [get-market-candlesticks.md](https://docs.kalshi.com/margin-rest/market/get-market-candlesticks.md) (`2026-12-10T16:46:51Z`) |
| Funding rate estimate | `GET /margin/funding_rates/estimate?ticker=...` | Returns `next_funding_time`, `computed_time`, provisional `funding_rate`, `mark_price`. | [get-funding-rate-estimate.md](https://docs.kalshi.com/margin-rest/funding/get-funding-rate-estimate.md) (`2026-12-10T16:46:52Z`) |

**Contract unit verification:** Per `margin.md` and `GET /margin/markets`, prices are in dollars per contract (`underlying_price × underlying_multiplier × contract_size`), so dollar notional at any book level `[p, q]` or trade is `p × q`. Verified on `KXGOLDPERP` (`contract_size = 0.001000` oz, `underlying_multiplier = 1.000000`, `open_interest = 3,768,700 × $3.7383 = $14,088,531.21`, matching `open_interest_notional_value_dollars` to the cent; fetched `2026-12-10T16:47:23Z`).

### 1.2 Order-Book Sampling Method & Results (30 Minutes, 31 Samples)

- **Sampling window:** `2026-12-10T16:48:33.116Z` to `2026-12-10T17:18:34.671Z` (`start_ts = 1796921313`, `end_ts = 1796923115`), 31 snapshots spaced 60 seconds apart (`sample-00` through `sample-30`).
- **Endpoints polled per tick:** `GET /margin/markets/orderbooks?tickers=KXGOLDPERP,KXSILVERPERP,KXBTCPERP,KXETHPERP` followed ~1.4 seconds later by `GET /margin/markets?tickers=...`. All 62 snapshot requests returned HTTP `200`. Every raw JSON response is saved under `C:\Users\Ryanp\Projects\research-ideas-data\kalshi-perps-exec\samples\`.
- **Analysis script:** [`research/scripts/kalshi-perps-exec-gemini/analyze-books.mjs`](../scripts/kalshi-perps-exec-gemini/analyze-books.mjs); output saved at `C:\Users\Ryanp\Projects\research-ideas-data\kalshi-perps-exec\analysis-summary.json`.

#### Spread and Resting Dollar Depth Within 5 / 10 / 25 bps of Mid (Medians Across 31 Samples)

| Market | Contract Size (`underlying_ticker`) | Median Spread (bps) [IQR] | Bid Depth ≤5 bps | Ask Depth ≤5 bps | Bid Depth ≤10 bps [Min–Max] | Ask Depth ≤10 bps | Bid Depth ≤25 bps | Ask Depth ≤25 bps |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `KXGOLDPERP` | 0.001 oz (`Metal.Index.1OZGOLD/USD`) | **1.34** [1.07–1.61] | $376,741 | $373,569 | **$860,894** [$186k–$1.93M] | $1,134,058 | $1,372,153 | $1,474,893 |
| `KXSILVERPERP` | 0.1 oz (`Metal.XAG/USD`) | **2.02** [1.58–2.25] | $182,875 | $132,265 | **$845,005** [$125–$1.60M] | $358,811 | $1,087,729 | $922,846 |
| `KXBTCPERP` | 0.0001 BTC (`BRTI`) | **0.63** [0.63–1.05] | $669,316 | $671,263 | **$1,868,953** [$97k–$2.13M] | $1,848,708 | $5,733,804 | $5,600,863 |
| `KXETHPERP` | 0.001 ETH (`ETHUSD_RTI`) | **0.68** [0.68–1.36] | $227,939 | $226,997 | **$919,622** [$70k–$1.45M] | $944,012 | $5,565,402 | $5,241,576 |

*Source:* `https://external-api.kalshi.com/trade-api/v2/margin/markets/orderbooks` and `/markets`, 31 samples `2026-12-10T16:48:33Z`–`17:18:34Z`. Note on `KXSILVERPERP`: while median bid depth within 10 bps was $845,005, brief quote pullbacks occurred (minimum bid depth within 10 bps dropped to $125 and max spread widened to 11.01 bps in one sample).

#### Market-Order Size to Move Price 10 bps & Mid Distance from Published Mark / Reference Prices (Medians Across 31 Samples)

Because "move the price 10 bps" can mean either (a) the **marginal fill price** reaches 10 bps from mid (which equals cumulative depth within 10 bps of mid), (b) the **marginal fill price** moves 10 bps from the best bid/ask, or (c) the **volume-weighted average execution price (VWAP)** moves 10 bps from mid, all three are reported below. Mid-vs-published mark/reference distances use the simultaneous top-of-book `(bid + ask)/2` returned inside the same `GET /margin/markets` payload (results using the order-book mid fetched ~1.4s earlier agreed within 0.3 bps).

| Market | Sell Size: Marginal −10 bps from Mid | Buy Size: Marginal +10 bps from Mid | Sell / Buy Size: Marginal ±10 bps from Best Quote | Sell / Buy Size: VWAP ±10 bps from Mid | Mid vs. `reference_price` (signed / abs bps) | Mid vs. `settlement_mark_price` (signed / abs bps) | Mid vs. `liquidation_mark_price` (signed / abs bps) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `KXGOLDPERP` | $860,894 | $1,134,058 | $1,129,577 / $1,285,481 | $1,496,680 / $1,586,125 | **+2.95** / 2.95 | −0.40 / 1.88 | +0.54 / 0.54 |
| `KXSILVERPERP` | $845,005 | $358,811 | $933,022 / $797,140 | $1,124,519 / $940,250 | **+3.15** / 3.15 | −1.57 / 4.61 | +0.90 / 0.90 |
| `KXBTCPERP` | $1,868,953 | $1,848,708 | $1,878,192 / $1,875,148 | $3,274,426 / $3,573,945 | **+1.78** / 1.78 | +0.11 / 3.47 | +0.10 / 0.74 |
| `KXETHPERP` | $919,622 | $944,012 | $972,653 / $1,010,616 | $1,647,609 / $1,625,232 | **+1.70** / 1.70 | +0.34 / 3.74 | +0.34 / 1.02 |

*Source:* `https://external-api.kalshi.com/trade-api/v2/margin/markets/orderbooks` and `/markets`, `2026-12-10T16:48:33Z`–`17:18:34Z`. On all four markets, the perp mid sat modestly above `reference_price` (+1.70 to +3.15 bps median) and within ~0.5–1.0 bps absolute of `liquidation_mark_price`.

### 1.3 Public Trades and Candlesticks Over the Same 30-Minute Window

Fetched immediately after sample 30 (`2026-12-10T17:18:36Z`–`17:18:56Z`) via `GET /margin/trades?ticker=...&min_ts=1796921313&max_ts=1796923115&limit=1000` (paginated to exhaustion) and cross-checked with `GET /margin/markets/{ticker}/candlesticks?start_ts=1796921313&end_ts=1796923115&period_interval=1` (30 one-minute bars).

| Market | Trades (`N`) | Block Trades | Taker Buy / Sell Count | 30-Min Dollar Volume (Trades) | 30-Min Dollar Volume (Candles Cross-Check) | Median Trade Size ($) [IQR] | Max Single Trade ($) | 24h Notional Volume & OI (at 17:18:34Z) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `KXGOLDPERP` | **1,437** | 0 | 754 / 683 | **$2,640,006** | $2,656,777 | **$500.60** [$168–$1,526] | $93,293 | $208.93M vol / $13.92M OI |
| `KXSILVERPERP` | **355** | 0 | 201 / 154 | **$685,359** | $691,285 | **$1,200.85** [$160–$1,768] | $33,683 | $82.93M vol / $3.22M OI |
| `KXBTCPERP` | **5,374** | 0 | 2,436 / 2,938 | **$7,379,124** | $7,466,569 | **$1,041.09** [$238–$1,069] | $106,247 | $515.74M vol / $26.54M OI |
| `KXETHPERP` | **1,930** | 0 | 930 / 1,000 | **$7,901,048** | $7,921,716 | **$4,025.68** [$815–$4,026] | $106,235 | $372.14M vol / $3.97M OI |

*Source:* `https://external-api.kalshi.com/trade-api/v2/margin/trades` (`2026-12-10T17:18:36Z`–`17:18:50Z`) and `/candlesticks` (`2026-12-10T17:18:52Z`–`17:18:56Z`). Slight differences (<1.2%) between trade-summed volume and candlestick volume reflect minute-boundary alignment at the start/end seconds (`16:48:33Z`–`17:18:34Z`).

### 1.4 Could a $10,000 Short and a $100,000 Short in Gold Fill Inside 10 bps of Mid?

**Yes — plainly, for both sizes, under both worst-fill and VWAP criteria, in every single sample taken.**

| Gold Short Size (`KXGOLDPERP`) | Full Fill Samples | Worst Fill ≤10 bps of Mid | VWAP ≤10 bps of Mid | Median VWAP Slippage from Mid | Median Worst-Fill Slippage | Max Worst-Fill Slippage (Across 31 Samples) |
|---|---:|---:|---:|---:|---:|---:|
| **$10,000 short** | **31 / 31** | **31 / 31** | **31 / 31** | **0.94 bps** | **1.20 bps** | **1.61 bps** |
| **$100,000 short** | **31 / 31** | **31 / 31** | **31 / 31** | **1.67 bps** | **1.88 bps** | **2.94 bps** |

*Caveat:* These 31 samples were taken during active US daytime hours (11:48 AM – 12:18 PM ET on Thursday, December 10, 2026). Weekend or overnight depth was not measured.

---

## Part 2: Kalshi's Fees, Rules, and 7% APY Terms for Perpetuals

### 2.1 Fee Schedule PDF and Perpetual Futures Maker/Taker Rates

1. **Status of `kalshi-fee-schedule-463d26de.pdf` and `kalshi.com/fee-schedule`:**
   - The saved file `C:\Users\Ryanp\Projects\research-ideas-data\promos-gemini\pages\kalshi-fee-schedule-463d26de.pdf` (recorded in its metadata as fetched `2026-12-10T16:08:32Z` from `https://kalshi.com/docs/kalshi-fee-schedule.pdf`) is **not a PDF**; it is a 25,201-byte HTML page with HTTP status `429` titled **`Vercel Security Checkpoint`** (`"We're verifying your browser ... Enable JavaScript to continue"`).
   - Fresh read-only fetches to `https://kalshi.com/fee-schedule` (`2026-12-10T16:50:08Z`), `https://kalshi.com/docs/kalshi-fee-schedule.pdf` (`2026-12-10T16:50:10Z`), and `https://kalshi.com/regulatory` (`2026-12-10T16:50:11Z`) all likewise returned **HTTP 429 (`Vercel Security Checkpoint`)**. Per study rules, no anti-bot challenge was solved or bypassed.
   - Kalshi's public Help Center article `Perps Fees Explained` ([`https://help.kalshi.com/en/articles/16071417-perps-fees-explained`](https://help.kalshi.com/en/articles/16071417-perps-fees-explained), last updated `2026-07-24`, fetched `2026-12-10T16:49:44Z`) confirms fees are a percentage of full notional value on open and close and links to `https://kalshi.com/fee-schedule`, without printing the tier table itself.
2. **Primary Fee Schedule Retrieved — Kalshi Prime LLC Fee Disclosure Statement:**
   - Per `Applying for Perpetuals Access` ([`https://help.kalshi.com/en/articles/15357656-applying-for-perpetuals-access`](https://help.kalshi.com/en/articles/15357656-applying-for-perpetuals-access), fetched `2026-12-10T16:50:02Z`), `"Most retail users on Kalshi trade perpetuals currently through Kalshi Prime, a registered Futures Commission Merchant (FCM)."`
   - We retrieved **Kalshi Prime LLC's official `Fee Disclosure Statement.pdf`** (dated **`As of October 28, 2026`**, NFA ID `0574784`) directly from [`https://kalshi-public-docs.s3.amazonaws.com/regulatory-kinetics/documents/Fee%20Disclosure%20Statement.pdf`](https://kalshi-public-docs.s3.amazonaws.com/regulatory-kinetics/documents/Fee%20Disclosure%20Statement.pdf) (`2026-12-10T16:53:44Z`, HTTP `200`, `139,637` bytes) and extracted its text using `pypdf` in a local virtual environment under `C:\Users\Ryanp\Projects\research-ideas-data\kalshi-perps-exec\.venv`.

#### Kalshi Prime LLC FCM Commission Tiers (As of October 28, 2026)

| Tier | 30-Day Trailing Notional Volume (Perps + Predictions) | Base Taker Fee | Base Maker Fee | Metals Perpetuals Taker (6% of Base) | Metals Perpetuals Maker (6% of Base) |
|---|---|---:|---:|---:|---:|
| **Tier 0** | Less than $100K | **12 bps** | **2 bps** | **0.72 bps** | **0.12 bps** |
| **Tier 1** | $100K (inclusive) to $1M (exclusive) | **10 bps** | **1.5 bps** | **0.60 bps** | **0.09 bps** |
| **Tier 2** | $1M (inclusive) to $10M (exclusive) | **6 bps** | **1.2 bps** | **0.36 bps** | **0.072 bps** |
| **Tier 3** | $10M (inclusive) to $100M (exclusive) | **2 bps** | **None** | **0.12 bps** | **None** |
| **Tier 4** | $100M (inclusive) to $1B (exclusive) | **1.5 bps** | **None** | **0.09 bps** | **None** |
| **Tier 5** | $1B or more | **1 bps** | **None** | **0.06 bps** | **None** |

*Verbatim quotes from `Fee Disclosure Statement.pdf` (pages 1–3, fetched `2026-12-10T16:53:44Z`):*
- Tier 0: `"FCM Commission (Tier 0) | Taker Fee: 12 bps of notional order size / Maker Fee: 2bps of notional order size | All Customers that have less than $100K 30D trailing volume."`
- Product Specific Fees (page 2): `"Metals Perpetuals have a fixed fee charged at 6% of the applicable Base Fee Schedule rate. For example, in Tier 0, the taker fee for Metal Perps is 0.06 * 12 bps = 0.72 bps. The Tier 0 maker fee for Metal Perps is 0.06 * 2 bps = 0.12 bps."`
- Additional Notes (page 3): `"The Firm does not charge any platform fees, account maintenance fees, inactivity fees, or market interest charges; All FCM fees are assessed based on the notional value of the contracts traded and apply only to executed trades. For current exchange fee details, see the Kalshi Exchange fee schedule at https://kalshi.com/fee-schedule ... Certain products and services on the Kalshi Exchange may be subject to additional exchange fees or minimums not listed here."`

**What could not be established on Kalshi fees:** Because `https://kalshi.com/fee-schedule` and `https://kalshi.com/docs/kalshi-fee-schedule.pdf` are blocked by HTTP 429 (`Vercel Security Checkpoint`) and `GET /margin/fee_tier_rates` requires authentication, we could **not** verify directly from the KalshiEx exchange schedule whether retail Kalshi Prime customers pay any separate KalshiEx exchange fee on top of Kalshi Prime's 0.72 bps / 0.12 bps Metals Perpetuals FCM commission (or whether the KalshiEx schedule governs self-clearing members separately, as suggested by the `fee_schedule` enum `self_clearing_members` / `kalshi_prime` / `fcm` in `margin-rest_fees_get-fee-tier-rates.md`).

### 2.2 Margin, Liquidation, Withdrawals, Trading/Funding Hours, and 10-Week Holding Rules

| Topic | Finding (Primary Sources) | Source & Fetch Time (UTC) |
|---|---|---|
| **Margin required for a short gold position** | `KXGOLDPERP` live `short_leverage_estimates` = **`14.05×`** across $1,000, $10,000, $100,000, and $1,000,000 notionals (`long_leverage_estimates` = `14.90×`), implying minimum initial margin of **`~7.12%`** (`$712` per $10,000 short). System-wide `initial_margin_multiplier` for `KXGOLDPERP` is **`1.3`** (`initial = 1.3 × maintenance`), implying maintenance margin of **`~5.48%`**. The Kalshi app supports **isolated margin only** (`"Isolated margin is the only mode currently available in the Kalshi app"`). **7% APY interaction:** To earn 7% APY on $6,667 behind a $10,000 short, the trader must post $6,667 directly as isolated margin on the open position (`1.5×` effective leverage); unallocated excess cash in the perps account earns only 3.50%. | `GET /margin/markets/KXGOLDPERP` (`17:18:34Z`), `GET /margin/risk_parameters` (`16:47:30Z`), [How Margin Works](https://help.kalshi.com/en/articles/15357594-how-margin-works) (`16:49:50Z`), [APY on Kalshi](https://help.kalshi.com/en/articles/13823847-apy-on-kalshi) (saved `16:12:17Z`) |
| **How liquidation works** | Monitored continuously **24/7** by Kalshi Klear LLC. Risk parameters (`GET /margin/risk_parameters`): `queue_entry_margin_ratio_threshold = 0.91`, `liquidation_margin_ratio_threshold = 1.0`. When account/position equity falls below maintenance margin, `"Kalshi Klear places opposing market orders to close the defaulting position as quickly as possible. Any remaining margin after the close is returned to your account. If the position closes with a deficit, the clearinghouse's risk waterfall absorbs it — your other margin funds are unaffected."` (However, `How Margin Works` and `Perpetual Futures Interest Program.pdf` also warn that in extreme/black-swan scenarios losses can exceed posted margin.) Under isolated margin, liquidation of a perps position does not touch the predictions balance. No liquidations occur during Thursday 3:00–5:00 AM ET maintenance because the mark price is frozen. | [Understanding Liquidation](https://help.kalshi.com/en/articles/15357646-understanding-liquidation) (`16:50:00Z`), [How Margin Works](https://help.kalshi.com/en/articles/15357594-how-margin-works) (`16:49:50Z`), `GET /margin/risk_parameters` (`16:47:30Z`) |
| **Withdrawing cash while a position is open** | **Yes, for settled, unallocated cash only; no for collateral backing open positions.** `"Only settled cash that is not allocated to positions or orders can be withdrawn... Collateral backing an open position cannot move until you close the position."` Variation margin / realized P&L settles across two daily cycles (~12:00 PM ET and 4:00 PM ET; `"Settlement typically completes within 24 hours"`). Per `margin.md`, transfers out of the margin balance are also temporarily refused (`403 permission_denied`) shortly before and during settlement/funding runs. Bank withdrawals require transferring settled funds from the perps account to the main predictions balance first, then withdrawing to bank. | [Why can't I transfer or withdraw my full perps balance?](https://help.kalshi.com/en/articles/16071408-why-can-t-i-transfer-or-withdraw-my-full-perps-balance) (`16:49:47Z`), [Depositing, Transferring & Withdrawing](https://help.kalshi.com/en/articles/15357664-depositing-transferring-withdrawing) (`16:50:03Z`), `margin.md` |
| **Gold perpetual trading hours & weekend funding** | **Trading:** **Open 24/7**, including Saturdays, Sundays, and all listed US holidays (`"Crypto, gold and silver: Open 24/7"`; `"Crypto, gold and silver trade through Saturday and Sunday"`; `"Crypto, gold, silver, platinum, palladium and U.S. index perps keep their regular hours on these dates"`). Confirmed by `GET /margin/markets/KXGOLDPERP` (`schedule: null`) and `GET /margin/markets/schedules?tickers=KXGOLDPERP` (empty `open_crons`, `close_crons`, and `kalshi_trading_holidays`). Exception: weekly scheduled exchange maintenance Thursdays ~3:00–5:00 AM ET (no new/modified orders; open positions remain open). **Funding schedule:** `GET /margin/funding_rates/estimate?ticker=KXGOLDPERP` (`17:19:12Z`) shows `next_funding_time = 2026-12-11T15:00:00Z` (**10:00 AM ET**, daily; vs. 12:00 AM / 8:00 AM / 4:00 PM ET for crypto). Also note `KXGOLDPERP` has `funding_deadband = 0.00002` (0.002% = 0.2 bps) in `/margin/markets/KXGOLDPERP`, whereas `How Funding Works` (written June 3, 2026 for crypto) quotes 0.01% (1 bp). **Weekend funding gap in help docs:** Kalshi's Help Center articles do not publish a dedicated metals funding schedule explicitly stating whether gold pays funding on Saturdays and Sundays (though prior project study `kalshi-perps-carry.md` observed 91 daily funding rows across the 91 calendar days Sept 11 – Dec 10, 2026, implying 7-day funding). | [What are perps trading hours?](https://help.kalshi.com/en/articles/18550546-what-are-perps-trading-hours) (`16:49:40Z`), `GET /margin/markets/schedules` (`16:47:29Z`), `GET /margin/funding_rates/estimate?ticker=KXGOLDPERP` (`17:19:12Z`), [How Funding Works](https://help.kalshi.com/en/articles/15357613-how-funding-works) (`16:49:53Z`) |
| **Any rule stopping a 10-week hold?** | **No expiration date and no maximum holding period rule found** (`"hold it for as long as you want. There's no expiration date"`). **Operational constraints that do apply:** (1) Requires US KYC plus separate approval for a Kalshi Prime margin account (questionnaire + mandatory tutorial; applications can be declined). (2) Open resting limit orders on the market block partial or full closing until canceled (`Closing or Modifying a Position`). (3) Isolated-margin positions must be monitored and topped up if gold rallies sharply to avoid 24/7 liquidation. (4) **7% APY program risk:** Kalshi Prime may `"suspend, modify, or end the Program at any time upon one (1) week's notice"` (or 1 day / without notice for regulatory reasons), or earlier if the $7M payout cap is exhausted. | [What are Perpetual Futures?](https://help.kalshi.com/en/articles/14679970-what-are-perpetual-futures) (`16:50:06Z`), [Applying for Perpetuals Access](https://help.kalshi.com/en/articles/15357656-applying-for-perpetuals-access) (`16:50:02Z`), [Closing or Modifying a Position](https://help.kalshi.com/en/articles/15357641-closing-or-modifying-a-position) (`16:49:58Z`), `Perpetual Futures Interest Program.pdf` (`16:53:46Z`) |

### 2.3 "APY on Kalshi" Page & 7% Program Start Date, Capacity Usage, and Payouts to Date

1. **Saved "APY on Kalshi" Help Center page** (`C:\Users\Ryanp\Projects\research-ideas-data\promos-gemini\pages\kalshi-apy-on-kalshi-248d7fb6.html`, source URL `https://help.kalshi.com/en/articles/13823847-apy-on-kalshi`, fetched `2026-12-10T16:12:17Z`, Intercom metadata `lastUpdatedDate: 2026-11-21T05:05:56Z`):
   - **When the 7% program began:** **Not stated** anywhere in the article text.
   - **How much of the $100M capacity is used:** **Not stated.** The page states only: `"Program capacity: The program covers up to $100M in eligible funds across all users. If total demand exceeds this, each user's eligible amount is scaled down proportionally."`
   - **How much of the $7M payout cap has been paid:** **Not stated.** The page states only: `"Program end: The program ends once total payouts reach $7M. After that, all balances return to the standard rate."`
2. **Official Kalshi Prime LLC Perpetual Futures Incentive Program Terms and Conditions** (`https://kalshi-public-docs.s3.amazonaws.com/regulatory-kinetics/documents/Perpetual%20Futures%20Interest%20Program.pdf`, fetched `2026-12-10T16:53:46Z`, HTTP `200`, `165,431` bytes):
   - **When the 7% program began:** Explicitly stated on page 1:
     > `"[Effective Date: October 15, 2026]"`
     > `"[Updated as of November 5, 2026]"`
   - **Scheduled end date (page 1):** Earliest of **`(a) August 28, 2027`**, `(b)` aggregate accrued payments reaching `$7,000,000`, or `(c)` termination by Kalshi Prime (`"upon one (1) week's notice"` or immediately for regulatory compliance).
   - **Eligible Positions formula (page 2):** `"Eligible Positions = min (OI ÷ 1.5, Eligible Margin Deposits)"`, where `"Eligible Margin Deposits means only funds denominated in U.S. dollars deposited by the Eligible Participant in its Account as margin and are currently being used as collateral for open positions"`, accrued daily on an **actual/360** basis at 7% p.a. and paid within 10 business days after month-end. Payments are `"in lieu of, and not in addition to"` the 3.50% standard rate.
   - **Program Capacity note (page 3):** `"Payments will accrue on no more than $100,000,000 in Eligible Positions in the aggregate across all Eligible Participants on any day ('Program Capacity'), which corresponds to approximately $150,000,000 in OI."`
   - **How much of the $100M capacity is currently used, and how much of the $7M payout cap has been paid:** **Not stated** in the Program Terms PDF or any other public Kalshi page located.

---

## Part 3: The CME Gold Futures Leg for a US Retail Person

### 3.1 CME 1-Ounce Gold (`1OZ`) and Micro Gold (`MGC`) Specifications, 2027 Dates, and Exchange Fees

Primary sources: CME Group `SER-9477` (`2024-12-05`, fetched `2026-12-10T16:55:11Z`), COMEX Rulebook Chapter 131 (`24-474.pdf`, fetched `2026-12-10T16:55:13Z`), CME `ProductSlate` (`16:56:53Z`–`16:56:57Z`), CME `ProductCalendar/Future/10907` (`16:57:15Z`) & `/5224` (`16:57:08Z`), and CME's current `nymex-fee-schedule-2026-12-07.xlsx` (effective December 7, 2026, fetched `2026-12-10T16:56:53Z`).

| Specification | 1-Ounce Gold (`1OZ`, CME ID `10907`) | Micro Gold (`MGC`, CME ID `5224`) | Primary Source & Fetch Time (UTC) |
|---|---|---|---|
| **Exchange / Clearing** | COMEX / CME Globex | COMEX / CME Globex & ClearPort | `ProductSlate` (`2026-12-10T16:56:53Z`) |
| **Contract size** | **1 troy ounce** | **10 troy ounces** | `ser-9477.pdf` (`16:55:11Z`); `nymex-fee-schedule-2026-12-07.xlsx` (`16:56:53Z`); `webull.com/futures-margin-rates` (`17:00:51Z`) |
| **Tick size & tick value** | **$0.25 / troy oz = $0.25 / contract** | **$0.10 / troy oz = $1.00 / contract** | `ser-9477.pdf` (`16:55:11Z`); `webull.com/trading-investing/futures` (`17:00:55Z`) |
| **Settlement method** | **Financial (cash-settled)** to COMEX 100-oz Gold (`GC`) settlement | **Physical** (accumulable COMEX warrants) | `ser-9477.pdf` (`16:55:11Z`), `24-474.pdf` Ch. 131 (`16:55:13Z`), `nymex-fee-schedule-2026-12-07.xlsx` (`16:56:53Z`) |
| **Listed contract months** | Feb, Apr, Jun, Aug, Oct, Dec within a 24-month period (12 listed months: Feb 2027 – Dec 2028) | Feb, Apr, Jun, Aug, Oct, Dec within a 24-month period (13 listed months: Dec 2026 – Dec 2028) | `ser-9477.pdf` (`16:55:11Z`), `ProductCalendar/Future/10907` (`16:57:15Z`), `ProductCalendar/Future/5224` (`16:57:08Z`) |
| **Feb 2027 Last Trade / First Notice** | **`1OZG27`**: Last Trade **`2027-01-27`**, First Notice **None (cash-settled)** | **`MGCG27`**: Last Trade **`2027-02-24`**, First Notice **`2027-01-29`** (First Position `2027-01-28`) | `ProductCalendar/Future/10907` (`16:57:15Z`), `ProductCalendar/Future/5224` (`16:57:08Z`) |
| **Apr 2027 Last Trade / First Notice** | **`1OZJ27`**: Last Trade **`2027-03-29`**, First Notice **None (cash-settled)** | **`MGCJ27`**: Last Trade **`2027-04-28`**, First Notice **`2027-03-31`** (First Position `2027-03-30`) | `ProductCalendar/Future/10907` (`16:57:15Z`), `ProductCalendar/Future/5224` (`16:57:08Z`) |
| **CME Exchange Fee (Globex, Non-Member)** | **$0.50 / contract / side** (Member: $0.02; Cash Settlement Non-Member: $0.25; Globex TAS: $0.60) | **$0.70 / contract / side** (Member: $0.20; Delivery Notice: $1.00; Globex TAS: $0.80) | `nymex-fee-schedule-2026-12-07.xlsx` rows 1132 & 1146 (`2026-12-10T16:56:53Z`) |
| **Current Volume & Open Interest** | 110,959 vol / 18,973 OI (~18,973 oz) | 453,889 vol / 65,726 OI (~657,260 oz) | `ProductSlate` (`2026-12-10T16:56:53Z`–`16:56:57Z`) |

*Note on exchange fee change:* When `1OZ` launched in January 2025 (`ser-9477.pdf`), its non-member Globex fee was $0.25/side. CME's current fee schedule effective December 7, 2026 (`nymex-fee-schedule-2026-12-07.xlsx`, row 1132) lists **$0.50/side** (matching NinjaTrader's Dec 7, 2026 `exchange_nfa = $0.51` figure).

### 3.2 Single Current Quote & Dollar Contract Size (Feb 2027 and Apr 2027 Gold Futures)

Single current quote fetched once from Yahoo Finance (`meta.regularMarketPrice` only; no historical series fetched) at `2026-12-10T16:58:49Z`–`16:58:51Z`.

| Contract Month | Quote Symbol | Single Current Quote ($/troy oz) | Quote Timestamp (UTC) | `1OZ` Dollar Notional (1 oz) | `MGC` Dollar Notional (10 oz) | Source & Fetch Time (UTC) |
|---|---|---:|---|---:|---:|---|
| **February 2027** | `GCG27.CMX` | **$3,756.80** | `2026-12-10T16:48:44Z` | **$3,756.80** | **$37,568.00** | `query1.finance.yahoo.com/v8/finance/chart/GCG27.CMX?range=1d&interval=1d` (`2026-12-10T16:58:49Z`) |
| **April 2027** | `GCJ27.CMX` | **$3,791.60** | `2026-12-10T16:47:28Z` | **$3,791.60** | **$37,916.00** | `query1.finance.yahoo.com/v8/finance/chart/GCJ27.CMX?range=1d&interval=1d` (`2026-12-10T16:58:51Z`) |

*Sizing implication for Test K3:* At $3,791.60/oz (April 2027), a single `MGC` contract ($37,916) is **3.8× larger** than a $10,000 position. A ~$10,000 retail position must use `1OZJ27`: 2 contracts = $7,583.20, 3 contracts = **$11,374.80**. At ~$100,000, a trader can use 2 × `MGCJ27` + 6 × `1OZJ27` ($98,581.60) or 26 × `1OZJ27` ($98,581.60).

### 3.3 Current CME Exchange Margin & Three Retail Brokers (Commissions, Margins, Interest on Cash)

**CME Exchange Minimum Performance Bond (Current Policy):**
- In **CME Clearing Advisory 26-019** (dated Jan 12, 2026, effective Jan 13, 2026, fetched `2026-12-10T16:58:41Z`), CME transitioned Gold (`GC`, `MGC`, `1OZ`) from fixed-dollar margins to **percentage-of-notional** margins (initially 5% Non-HRP / 5.5% HRP).
- In **CME Clearing Advisory 26-389** (`chadv26-389-1.pdf`, dated Nov 23, 2026, effective after close Nov 24, 2026, fetched `2026-12-10T17:00:42Z`), CME raised outright performance bond rates for both `1OZ` (page 5) and `MGC` (page 6), all contract months (`Mnth1` and `Mnth2+`), to:
  - **Non-HRP (maintenance & initial):** **`6%`** of notional (~**$225.41** / **$227.50** per `1OZ`, and ~**$2,254** / **$2,275** per `MGC` at Feb/Apr 2027 quotes).
  - **HRP (retail/speculator initial = 110% of maintenance):** **`6.6%`** initial / **`6%`** maintenance (~**$247.95** / **$250.25** per `1OZ`, and ~**$2,479** / **$2,502** per `MGC` at Feb/Apr 2027 quotes).
- *Note:* CME's public `CmeWS/mvc/Margins/OUTRIGHT.json` endpoint returned HTTP `500` on our query, so live exchange dollar equivalents were cross-verified directly against CME Advisory 26-389's 6% / 6.6% schedule and the live broker tables below (NinjaTrader's `$225 / $247.50` and `$2,248 / $2,472.80` match CME's 6.0% / 6.6% rate to within $1).

#### Retail Broker Comparison (All Three Offer Both `1OZ` and `MGC`)

| Broker (FCM) | Published Commission (per contract / side) | Live `1OZ` Margin (Day / Overnight Init / Maint) | Live `MGC` Margin (Day / Overnight Init / Maint) | Interest on Cash Held as Futures Margin | Primary Sources & Fetch Time (UTC) |
|---|---|---|---|---|---|
| **Interactive Brokers** (IBLLC) | **`1OZ`:** **$0.15** (Fixed, or Tiered ≤1,000/mo; down to $0.05 >20k/mo) + exchange ($0.50) & reg fees.<br>**`MGC`:** **$0.25** (Fixed, or Tiered ≤1,000/mo; down to $0.10 >20k/mo) + exchange ($0.70) & reg fees. | Intraday Init: **$353.892**<br>Overnight Init: **$353.892**<br>Overnight Maint: **$307.732** | Intraday Init: **$3,538.96**<br>Overnight Init: **$3,538.96**<br>Overnight Maint: **$3,077.36** | **0% at all balances in commodities segment.** Even excess cash auto-swept to the securities segment earns **0% on the first $10,000**; full rate (**3.38%** USD) above $10,000 requires NAV > $100,000 (pro-rated below $100,000). | [commissions-futures.php](https://www.interactivebrokers.com/en/pricing/commissions-futures.php) (`16:54:58Z`), [margin-futures-fops.php](https://investors.interactivebrokers.com/en/trading/margin-futures-fops.php?hm=us&ex=us&rgt=0&rsk=1&pm=0&rst=101004100808080101) (`16:58:39Z`), [pricing-interest-rates.php](https://www.interactivebrokers.com/en/accounts/fees/pricing-interest-rates.php) (`16:55:04Z`) |
| **NinjaTrader** (NinjaTrader Clearing, LLC; NFA ID `0309379`) | Free plan (as of Dec 7, 2026):<br>**`1OZ`:** **$0.39** comm + $0.19 clearing + $0.51 exch/NFA = **$1.09 all-in**.<br>**`MGC`:** **$0.39** comm + $0.19 clearing + $0.71 exch/NFA = **$1.29 all-in**.<br>*(Paid Monthly/Lifetime plans reduce the broker commission.)* | Day: **$50.00**<br>Overnight Init: **$247.50**<br>Overnight Maint: **$225.00** | Day: **$200.00**<br>Overnight Init: **$2,472.80**<br>Overnight Maint: **$2,248.00** | **0% at all balances.** No retail cash interest program is published; clearing risk disclosure states the FCM may retain interest earned on customer funds. | [ninjatrader.com/pricing/commissions/](https://ninjatrader.com/pricing/commissions/) (`16:55:05Z`), [ninjatrader.com/pricing/margins/](https://ninjatrader.com/pricing/margins/) (`16:55:07Z`), [ninjatrader.com/risk-disclosure-clearing/](https://ninjatrader.com/risk-disclosure-clearing/) (`17:00:51Z`) |
| **Webull** (Webull Futures LLC) | **Micro futures:** **$0.25** commission + clearing + exchange + NFA fees (`Mini: $0.70`, `Regular: $1.25`). Exact Webull clearing fee dollar line item is shown on the order ticket, not published per contract on the public page. | Intraday (09:00–16:15 EST): **$50.38**<br>Overnight Init: **$251.90**<br>Overnight Maint: **$229.00** | Intraday (09:00–16:15 EST): **$251.02**<br>Overnight Init: **$2,510.20**<br>Overnight Maint: **$2,282.00** | **0% at all balances in futures account.** Webull's Cash Management sweep applies only to Webull Financial LLC Cash / IRA / Joint Cash securities accounts. | [webull.com/futures-trading](https://www.webull.com/futures-trading) (`17:02:10Z`), [webull.com/futures-margin-rates](https://www.webull.com/futures-margin-rates) (`17:00:51Z`), [help/faq/11189-Futures-Fees](https://www.webull.com/help/faq/11189-Futures-Fees) (`17:02:12Z`), [help/faq/11180-Futures-Funding-and-Buying-Power](https://www.webull.com/help/faq/11180-Futures-Funding-and-Buying-Power) (`17:02:40Z`) |

*(Fourth broker check — **tastytrade**: [`tastytrade.com/learn/trading-products/futures/available-futures-products/`](https://tastytrade.com/learn/trading-products/futures/available-futures-products/) (`16:58:42Z`) confirms both `/MGC` and `/1OZ` are offered; [`tastytrade.com/pricing/`](https://tastytrade.com/pricing/) (`16:55:07Z`) lists **$0.75/side** for Micro E-mini and E-nano futures and **$1.00/side** for E-mini futures, plus exchange, clearing, and regulatory fees. tastytrade's Salesforce Help Center margin/interest articles rendered as client-side JS shells and could not be scraped directly without a browser, so Interactive Brokers, NinjaTrader, and Webull serve as the three fully primary-quoted brokers above.)*

#### Verbatim Broker Quotes

- **Interactive Brokers** ([`pricing-interest-rates.php`](https://www.interactivebrokers.com/en/accounts/fees/pricing-interest-rates.php), fetched `2026-12-10T16:55:04Z`):
  > `"An IBLLC account has two segments: securities segment and commodities segment. Positions in both segments contribute towards the NAV; however, the interest is payable only on the uninvested cash in the securities segment. A sweep functionality can be used to transfer excess funds from commodities segment into the securities segment and vice versa."`
  > `"No interest will be paid on excess funds in the commodities segment (AdjustmentCashCommodities)."`
  > `"Clients with a NAV of more than USD 100,000 (or an equivalent value in other currencies) earn an annual rate of 3.38% on their USD cash balances above USD 10,000... Interest will not be payable on the first USD 10,000 (or the equivalent value in other currencies) of uninvested cash balances."`
- **Interactive Brokers** ([`commissions-futures.php`](https://www.interactivebrokers.com/en/pricing/commissions-futures.php), fetched `2026-12-10T16:54:58Z`):
  > `"E-Micro FX Futures and 1OZ Gold Futures | USD Denominated | ≤ 1,000 | Tiered: USD 0.15/contract | Fixed: USD 0.15/contract"`
  > `"Spot-Quoted Futures, E-Nano Futures, E-micro Futures and Futures Options (..., MGC, ...) | ≤ 1,000 | Tiered: USD 0.25/contract | Fixed: USD 0.25/contract"`
- **NinjaTrader** ([`ninjatrader.com/pricing/commissions/`](https://ninjatrader.com/pricing/commissions/), fetched `2026-12-10T16:55:05Z`, `"as of December 7, 2026"`):
  > `{"code":"1OZ","market":"1-Ounce Gold","exchange":"COMEX","group":"Metals","day_margin":"$50.00","initial_margin":"$302.00","is_micro":true,"exchange_nfa":0.51,"clearing_fee":0.19,"comm_free":0.39,"all_in_free":1.09}`
  > `{"code":"MGC","market":"E-Micro Gold","exchange":"COMEX","group":"Metals","day_margin":"$200.00","initial_margin":"$3031.00","is_micro":true,"exchange_nfa":0.71,"clearing_fee":0.19,"comm_free":0.39,"all_in_free":1.29}`
  *(Note: NinjaTrader's live real-time margin table at `ninjatrader.com/pricing/margins/`, fetched `16:55:07Z`, reflects the updated Dec 10 margin values `$247.50 / $225.00` for `1OZ` and `$2,472.80 / $2,248.00` for `MGC`.)*
- **NinjaTrader** ([`ninjatrader.com/risk-disclosure-clearing/`](https://ninjatrader.com/risk-disclosure-clearing/), fetched `2026-12-10T17:00:51Z`):
  > `"The futures commission merchant may retain the interest and other earnings realized from its investment of customer funds."`
- **Webull** ([`webull.com/futures-trading`](https://www.webull.com/futures-trading), fetched `2026-12-10T17:02:10Z`; [`help/faq/11180-Futures-Funding-and-Buying-Power`](https://www.webull.com/help/faq/11180-Futures-Funding-and-Buying-Power), fetched `2026-12-10T17:02:40Z`):
  > `"Commissions: Micro: $0.25 per contract | Mini: $0.70 per contract | Regular: $1.25 per contract"`
  > `"Does idle cash in my futures account earn interest? No, idle cash held in your futures account does not earn interest."`

---

## What Could Not Be Established

1. **KalshiEx exchange-level perpetuals fee schedule (`kalshi.com/fee-schedule` and `kalshi.com/docs/kalshi-fee-schedule.pdf`):** Blocked by HTTP 429 (`Vercel Security Checkpoint`) on both the previously saved copy and fresh requests. While Kalshi Prime LLC's FCM commission schedule (`0.72 bps` taker / `0.12 bps` maker on Metals Perpetuals at Tier 0) was verified from Kalshi Prime's official S3 regulatory PDF, whether any additional KalshiEx exchange fee applies on top of that FCM commission could not be verified without an authenticated `/margin/fee_tier_rates` call or bypassing the anti-bot checkpoint.
2. **Current utilization of Kalshi's 7% APY $100M capacity and $7M payout cap:** Neither `APY on Kalshi` nor Kalshi Prime's `Perpetual Futures Interest Program.pdf` discloses how much of the $100M capacity is currently used (so whether pro-rata scaling is active today) or how much of the $7M cap has been paid since the October 15, 2026 effective date.
3. **Explicit help-page confirmation of weekend funding for `KXGOLDPERP`:** Kalshi's Help Center confirms 24/7 weekend trading for gold and silver and the API confirms a 10:00 AM ET daily funding run (`2026-12-11T15:00:00Z`), but no Help Center article explicitly publishes the metals weekend funding calendar.
4. **CME `1OZ` and `MGC` live order-book spreads / depth:** Not sampled (CME requires market data feeds for live Globex books; minimum tick sizes are $0.25 = 0.66 bps on `1OZ` and $0.10/oz = 0.26 bps on `MGC`).
5. **Exact per-contract clearing fee dollar figure at Webull and IBKR pass-through variance:** Webull displays its clearing fee on the authenticated order ticket rather than in a public table; IBKR states its exchange/regulatory pass-through fees generally reflect exchange rates but may vary.
6. **Kalshi `KXGOLDPERP` weekend / off-hours order-book depth:** The 31 snapshots in Part 1 cover 30 minutes of US midday trading on Thursday, December 10, 2026 (`16:48`–`17:18 UTC`), not overnight or weekend sessions.

---

## Files and Scripts Produced

- **Report:** [`research/reports/kalshi-perps-execution-gemini.md`](kalshi-perps-execution-gemini.md)
- **Scripts:** [`research/scripts/kalshi-perps-exec-gemini/`](../scripts/kalshi-perps-exec-gemini/) (`http.mjs`, `fetch-docs.mjs`, `probe-api.mjs`, `sample-books.mjs`, `analyze-books.mjs`, `fetch-funding-schedule.mjs`, `parse-saved-kalshi.mjs`, `inspect-collection.mjs`, `fetch-kalshi-pages.mjs`, `extract-kalshi-help.mjs`, `resolve-urls.mjs`, `fetch-kalshi-pdfs.mjs`, `fetch-part3.mjs`, `parse-part3.mjs`, `inspect-part3-data.mjs`, `inspect-nt-cme.mjs`, `fetch-cme-and-brokers2.mjs`, `fetch-part3-final.mjs`, `inspect-ibkr-tt-quotes.mjs`, `inspect-brokers-local.mjs`, `fetch-part3-advisories-and-webull.mjs`, `inspect-webull-nt.mjs`, `inspect-nt-wb-links.mjs`, `fetch-wb-and-disclosures.mjs`, `fetch-wb-interest.mjs`)
- **Raw Data & Request Log:** `C:\Users\Ryanp\Projects\research-ideas-data\kalshi-perps-exec\` (186 logged requests in `request-log.jsonl`, 31 raw order-book & market snapshots, paginated trade responses, 1-minute candlesticks, downloaded PDFs, HTML pages, and `analysis-summary.json`)
- **Progress Log:** `C:\Users\Ryanp\Projects\create-typescript-server\.holding\perps-exec-progress.log`
