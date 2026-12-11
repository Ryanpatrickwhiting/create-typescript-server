# Slice 1 — December 2026 FOMC: Kalshi × Polymarket × 2y Treasury futures

*Generated 2026-12-01 from 60 days of real data (2026-10-02 → 2026-12-01). Read-only research; no orders placed.*
One row per test, with verdict, report, code and data: [`TEST-LEDGER.md`](TEST-LEDGER.md). Rules and map for agents: [`../AGENTS.md`](../AGENTS.md).
Detail: [`fed-slice.md`](fed-slice.md) · [`trade-confirmed-edges-KXFEDDECISION-26DEC-strict.md`](trade-confirmed-edges-KXFEDDECISION-26DEC-strict.md) · [`fed-events.md`](fed-events.md) · [`pair-catalog.md`](pair-catalog.md)

> **Correction, 2026-12-03.** An independent review ([`review-engine-fees.md`](review-engine-fees.md)) found that the
> trade-confirmed edges and the convergence backtest below had charged Polymarket's taker fee at today's 0.01 for the
> whole 60 days. Polymarket's own fee page, as archived on 2026-11-03, shows Economics markets at **0.05 until
> 2026-11-20 23:59 UTC**; the cut to 0.01 came then. The first version of this report had it the wrong way round
> ("earlier trades were cheaper"). The numbers in sections 1 and "Round 2" are now the corrected ones, re-run on the
> same trades (2026-10-02 23:24 to 2026-12-01 22:52 UTC), and each place says what it replaced. In short: the
> confirmed edge falls from about $33k to about $23k, four fifths of it sits in the 11 days after the fee cut, and
> the "about 100% annualized" early-exit result on Hike 25 does not survive (it is 7–10%). The lead-lag results
> (section 2), the BTC slice and the order-book results from 2026-12-01 onward do not depend on this fee.

## Bottom line

| Question | Answer | Confidence |
|---|---|---|
| Real cross-venue arbitrage between Kalshi and Polymarket on the Dec FOMC buckets? | **Yes, historically — small per contract and confirmed by actual Polymarket taker fills, but mostly since Polymarket cut its fee on 2026-11-20.** 19–24% of Polymarket prints in the three liquid buckets crossed Kalshi's quote by more than both venues' taker fees (corrected; was 23–28%). Across all five buckets that is about 5% of prints before the fee cut and 30% in the 11 days after it. Right now (live books, ~20 min of snapshots) it is essentially closed: one bucket shows a 0.4¢ gross edge worth ≈ $0.19 net. | Medium-high that the dislocations existed; low on how much *size* a new entrant could have taken (Kalshi historical depth is unknown). |
| Do prediction markets lead 2y Treasury futures? | **No.** Kalshi/Polymarket → ZT Granger p = 0.1–0.8, out-of-sample forecast gain ≤ 0. | High (n ≈ 10,700 five-minute obs; several lag orders). |
| Do Treasury futures lead prediction markets? | **Yes, ZT=F leads Kalshi's implied rate path by 5–30 min.** Survives Holm correction across 50 tests (p_Holm = 6×10⁻⁶ at 6 lags) and holds out-of-sample (OOS p = 0.002, OOS ΔR² = +0.85%). Weaker and not robust for Polymarket. | Medium-high for existence; the effect is small (ΔR² < 1%). Untested whether it's tradable after Kalshi's 1¢ tick + fees. |
| Which prediction venue discovers price first? | **Shared, Polymarket slightly larger.** Gonzalo–Granger share for Kalshi ≈ 0.38–0.43 (95% CI ≈ 0.28–0.50 at 1 min), Hasbrouck IS bounds straddle 0.5. Around data releases, Kalshi reacted first in 5 of 6 events at 1-min resolution (median 2 min), p = 0.06 unadjusted — not significant after correction. | Medium. Gaps between the venues close slowly: half-life ≈ 3.5 hours. |

## 1. Arbitrage

**Method.** Contracts matched bucket-by-bucket (`pair-catalog.md` lists the resolution differences: Polymarket rounds off-grid moves *up* to 25 bp, Kalshi has no off-grid rule; a postponed meeting resolves Kalshi to "maintain" immediately but Polymarket waits; Kalshi halts at 1:59 pm ET, Polymarket keeps trading; Polymarket settles through UMA, which can take hours to days). None are rated "identical"; all five Dec buckets are "equivalent with caveats" where the caveat states have tiny probability.

**Trade-confirmed historical edges** (corrected 2026-12-03; strict mode — a Kalshi minute-candle close within 60 s on each side of the Polymarket trade, and the edge must hold against both; fees: Kalshi 0.07·p(1−p), Polymarket 0.05·p(1−p) until 2026-11-20 23:59 UTC and 0.01·p(1−p) after, per contract):

| bucket | Polymarket prints | prints with net edge > 0 | contracts in those prints | Σ net edge | median edge | median annualized (hold to settlement) |
|---|---|---|---|---|---|---|
| Hike 25 bp | 21,557 | 24.3% | 1.44 M | $9.4k | 0.56¢ | **21%** |
| No change | 23,318 | 18.8% | 2.01 M | $8.9k | 0.57¢ | 11% |
| Hike 50+ bp | 17,591 | 23.3% | 1.20 M | $4.8k | 0.55¢ | 14% |
| Cut 25 bp | 9,776 | 0.2% | 13 k | $31 | 0.30¢ | 3% |
| Cut 50+ bp | 9,016 | 0% | — | — | — | — |

Before the fee cut (43,188 prints over 49 days): 2,203 prints with a net edge, 1.33 M contracts, $4.9k. After it (38,070 prints over 11 days): 11,537 prints, 3.35 M contracts, $18.2k. The first version of this table (0.01 throughout, and a Kalshi quote of any age before the trade) read: Hike 25 28.2% / $12.6k, No change 23.3% / $13.1k, Hike 50+ 28.1% / $7.6k, Cut 25 1.0% / $0.1k.

Interpretation:
- The ~$23k of net edge over 60 days (corrected from ~$33k) is an **upper bound on what was available at those prints**: Kalshi's size at the quote is unknown and several prints can sit on one Kalshi quote. It was all taken by someone. Large edges cluster around data releases: e.g. CPI on 2026-11-10 13:31 UTC, a 5.7¢ gross gap with Kalshi at 0.79/0.80 vs Polymarket printing 0.87. Long-lived 2–4¢ gaps also persisted for hours on 2026-10-08, 10-19/20 and 10-24.
- Held to settlement, a 0.5¢ edge on about $1 of capital is a thin return. The Hike-25 bucket's edges have a median of 21% annualized; No change and Hike 50+ are at 11–14%, a little above T-bills. The other use of the slow convergence (3.5 h half-life) is to **enter wide and exit both legs when the gap closes**. That pays fees twice; it is tested in "Round 2" below and adds little.
- **Not modelled:**
  - Kalshi's historical depth at the quote.
  - Latency, and the risk of being filled on only one leg.
  - Kalshi's per-order fee rounding: up to 1¢ per order, negligible at these sizes.
  - Interest Kalshi may pay on balances, and Polymarket holding rewards.
  - Transfer costs and time between venues.
- **Access:** the Polymarket books measured here are the international exchange. Whether you can legally trade it from your jurisdiction, or whether "Polymarket US" shares this liquidity, is unverified and **must be checked before acting on any of this.**

**Live scan across the 80-pair catalog** (`data/live-scan.txt`, 2026-12-01 ~23:00 UTC):
- Most net-positive fills are worth cents to a few dollars, and most annualize below 10%.
- The larger-looking ones are exactly the pairs where the catalog flagged a resolution difference:
  - **BTC "dip to $50k":** Kalshi settles on a CF Benchmarks index, Polymarket on a single Binance print. The "arb" loses on both legs if Binance wicks and the index doesn't.
  - **10Y-yield thresholds:** the two venues define the observation window differently.
- These are basis trades, not arbitrage.

## 2. Lead-lag vs traditional markets

5-minute grid; x = change in the venue's implied expected rate change (probability-weighted over the five buckets, bp); y = log return of ZT=F, ES=F or ZQ=F. Futures rows with a stale quote (market closed) are dropped. Chronological 2/3 vs 1/3 split.

- **Contemporaneous:** corr(ΔE[Δ], ZT return) = −0.17 (Kalshi), −0.19 (Polymarket). The sign is correct: hawkish repricing coincides with falling 2y note prices. With ES=F and ZQ=F, correlation is near zero or weak.
- **Prediction → futures:** no significant result in any of 18 tests. Out-of-sample ΔR² is ≤ 0.
- **Futures → prediction:** ZT=F → Kalshi E[Δ] is significant at lags 1, 3 and 6 after Holm, and out-of-sample (OOS p = 0.016, 0.037 and 0.002; OOS ΔR² = +0.41%, +0.52% and +0.85%).
  - ZT → Polymarket is weaker: it passes Holm in only one specification (1-min grid, 5 lags) and its OOS ΔR² there is negative.
  - ES → Polymarket passes Holm (p_Holm ≈ 0.03), but its OOS ΔR² is negative. Not a usable forecast.
- **Event study** (6–10 releases with fresh futures quotes: CPI, NFP, PPI, PCE, claims, GDP): ZT and Kalshi reach half their move in the same minute on most releases. Polymarket is typically 1–3 min behind on the 1-minute grid.

## Round 2 (same day): convergence trade, tradability of the ZT lead, January meeting

**Convergence backtest** (`convergence-KXFEDDECISION-26DEC-open*.md`, `src/arb/convergence.ts`):
- **Fill rule:** entries and exits happen only at prices a real Polymarket taker print or a Kalshi minute-close quote proves existed. The Kalshi side always gets the worse of the two neighbouring minute closes. Each print's size is shared between closing existing positions and opening a new one.
- **With unlimited concurrent positions** (each entry capped at 1,000 contracts):

| bucket | Σ P&L over 60 days | annualized on capital, hold to settlement | annualized, exit early once both legs lock in ≥ ½ the entry edge |
|---|---|---|---|
| Hike 25 bp | ≈ $3.1–3.2k | 17% | 20% |
| Hike 50+ bp | ≈ $1.9–2.1k | 14% | 19% |
| No change | ≈ $2.2–2.4k | 10% | 10% |

  (Corrected 2026-12-03 for the Polymarket fee before Nov 20. The first version read $3.6–3.7k / 17% / 24%, $2.1–2.2k / 13% / 22% and $2.5–2.8k / 10% / 11%.)
- **With few positions** (1–20 concurrent): the first version reported about 100% annualized on Hike 25 bp. **That was an artifact of the understated fee.** Corrected, Hike 25 makes 7–10% annualized on $4–35 of P&L; Hike 50+ 24–40% on $12–159; No change 6–31% on $18–49. These are a handful of round trips each and the totals are tens of dollars.
- **Takeaway:** the edge is real but **capacity-limited**, and early exit adds only a few points of annualized return. On this one meeting it is roughly $2–8k per 60 days across the three liquid buckets, at taker-print size, competing with whoever actually took those prints.

**Is "ZT leads Kalshi" tradable?** No (`zt-signal.md`). After large ZT moves (2–4σ over 5 min, σ from the trailing 5 days), the Kalshi contract does drift the predicted way: +0.3 to +0.7¢ gross over 30–60 min at 3–4σ. But a Kalshi round trip costs about 3.3¢ (1¢ minimum spread plus 2 × 0.07·p(1−p) in fees). The best variant still loses 2.2¢ per contract, consistently in both halves of the window.

**January 2027 FOMC** (`trade-confirmed-edges-KXFEDDECISION-27JAN-strict.md`, `convergence-KXFEDDECISION-27JAN-open100000.md`):
- Only 1–6% of Polymarket prints crossed Kalshi net of fees, but the median edge was larger (1.2–2.0¢ on No change and Hike 25). (Corrected; was 4–11% and 1.1–1.3¢.)
- About $0.9k of edge in total over 60 days across the five buckets (corrected from about $2k).
- Held to settlement (about 57 days out) it annualizes to 7–10%. Early exit lifts Hike 25 to 20% annualized, on about $190 of P&L (corrected from 44% on about $300).

**Collector:** now uses Kalshi's batch order-book endpoint. A full cycle (77 Kalshi + 74 Polymarket books) takes about 0.3 s instead of about 9 s, so cross-venue snapshots are within about 0.6 s of each other.

## Slice 2: BTC (Kalshi and Polymarket price ladders vs Coinbase spot, 30 days)

Full detail is in [`btc-slice.md`](btc-slice.md). **Prediction markets lag spot; they do not lead it.**

- **Spot → Kalshi** is significant at lags 1, 5 and 15, in both halves of the data. Spot also forecasts Kalshi out of sample (+3.8–5.0% of variance).
- **Kalshi → spot** is not significant (p = 0.25–0.60) and has no out-of-sample value.

How much of a 1-minute Coinbase move shows up in the implied BTC price:

| signal | same minute | after 1 min | after 5 min |
|---|---|---|---|
| Kalshi daily ladders | 83% | 93% | 97% |
| Kalshi hourly ladders | 94% | 95% | 95% |
| Polymarket noon ladders | 13–78% | ≥ 88% | ≈ 100% |

- **Polymarket's range is wide** because its price history is sampled about 17 seconds into each minute, so timing finer than a minute can't be resolved.
- **The one hint of a lead** is Kalshi hourly → spot (one-minute correlation 0.064). It does not survive the Holm correction across 42 tests, and the likeliest cause is that Kalshi settles on BRTI, a multi-exchange index that ticks a few seconds before Coinbase's 1-minute close.
- **Tradable edge:** none in the "prediction market predicts spot" direction. The reverse lag (prediction markets about 1 minute stale after a spot move) is real but small next to Kalshi's 1¢ tick and fees. I have not tested it as a trading rule.

## Executable arbitrage from synchronized order books (2026-12-01 22:37 → 12-02 ~05:20 UTC)

The collector snapshots all 77 Kalshi + 74 Polymarket books in the catalog every 20 s, with both venues within ~0.5 s of each other. `scan.ts --db --skew 3000` walks both full ladders at each snapshot, applying taker fees on both legs (`data/db-scan.txt`, 61 pairs, ~600–830 snapshots each). Materially-different pairs are excluded.

| pair | % of snapshots net > 0 | best single fill (net) | notes |
|---|---|---|---|
| Dec FOMC Hike 50+ (`fed-2026dec-h26`) | 73% | **$42.70** on 18.1k contracts ($18.0k capital, 0.24%, ≈ 11% annualized) | Kalshi NO at 0.95 + Polymarket YES at ≈ 0.044. Open for hours 23:00–02:03 UTC, then closed. |
| Venezuela leader – Maduro | 100% | $22.17 | standing gap ≈ 1.6¢ gross all session |
| ETH dip to $1,000 | 70% | $6.69 | |
| 10Y < 4.7% (Dec) | 77% | $6.27 | 5¢ gross, but rated *equivalent with caveats* on the observation window — likely basis, not arb |
| Jan FOMC cut 25 / cut 50+ | 100% / 55% | $5.79 / $4.73 | |
| everything else | — | < $4 | |

*Update after a further 2 h of overnight (US) snapshots: ~1,000 snapshots per pair. The same pairs lead and no new maximum appeared. The Dec Hike 50+ gap re-opened in 3 more short episodes (net > 0 in 59% of snapshots overall) but never above the $42.70 peak.*

*Update at ~12.7 h (to 12-02 11:11 UTC): Dec **Hike 25** (now ≈ 94% likely) opened a gap of up to $48.46 net, 10:23–11:xx UTC. It needed 91k contracts and $90.6k of capital (Kalshi YES at 0.94 + Polymarket NO at 0.055), so the return was only 0.05%, or ≈ 2.6% annualized — below T-bills. Deep books near certainty make the dollar figure look large while the return on capital stays negligible.*

*Update at ~14.7 h (to 12-02 ~13:10 UTC; the US morning session brought the largest gaps so far):*

| pair | peak net fill | capital | return | annualized |
|---|---|---|---|---|
| Dec Hike 50+ (11:35 UTC) | **$66.53** on 13.8k contracts | $13.7k | 0.48% | **23.5%** |
| Dec Hike 25 (13:06 UTC) | $73.76 on 41.8k | $41.5k | 0.18% | 8.7% |
| Jan cut 50+ (13:09 UTC) | $62.67 on 9.8k | $9.7k | 0.65% | 4.2% (≈ 57 days out) |
| BTC reaches $65k in Dec (13:05 UTC) | $24.88 on 1.5k | $1.5k | 1.7% | 20.5% |

*The Dec Hike 50+ fill is the best risk-free-style trade seen so far: Kalshi NO at 0.95 plus Polymarket YES at ≈ 0.041, held 7 days to the Dec 9 decision. The BTC trade buys Kalshi NO plus Polymarket YES. Polymarket triggers on any Binance 1-minute wick, while Kalshi uses the spike-resistant BRTI index, so the losing state (Kalshi YES, Polymarket NO) should be rare and the opposite state pays $2. That makes it near-dominance rather than arbitrage, and it depends on Kalshi's ambiguous trimmed-mean rule (see `pair-catalog.md`).*

*Update at ~16.7 h (to 12-02 ~15:10 UTC):*

- *Venezuela leader (Maduro), 14:59 UTC: $171.47 net on 20.9k contracts ($20.6k capital, 0.83%, ≈ 10% annualized to Dec 31). The trade is Kalshi NO at 0.06 plus Polymarket YES at 0.927. The two venues use different tests for who "officially" leads, and Maduro is in US custody: Kalshi counts directory listings, while Polymarket defers to the UN-recognized government and has a "No Head of State" outcome. The losing state (Kalshi YES, Polymarket NO) is therefore plausible. Treat it as basis risk, not arbitrage.*
- *Dec Hike 25 peaked at $93.31 on 61.8k contracts, but only 7.4% annualized. Jan cut 50+ reached $75.92 (5.2%). BTC $65k reached $37.51 (24.5%, near-dominance caveat as above). Dec Hike 50+ is unchanged at $66.53, 23.5%.*

*Update at ~27 h of snapshots (to 12-03 ~02:20 UTC; about 1–2 h lost to a container restart): the best clean trade by return on capital is now Dec Hike 25 at 22:09 UTC on 12-02. It made $33.00 net on 5.7k contracts, ≈ 30% annualized over the 7 days to the decision. The Dec Hike 50+ peak is unchanged ($66.53, 23.5%). Jan cut 25 reached $89.98 on $10.5k, but that is only 5.6% annualized given 57 days to settle. Maduro (basis risk) reached $229. The pattern holds: the high-return Dec gaps are a few thousand to ~14k contracts deep and open for minutes to hours, mostly during US hours.*

*Update at ~33 h (to 12-03 ~08:20 UTC): BTC's year-low ladder dislocated around 05:50–07:30 UTC, when Kalshi priced a 2026 dip below $50k at 0.40. Direction decides whether each gap is tradable:*
- *Dip to $50k: $132.93 net on 6.9k contracts (≈ 25–39% annualized). The trade is Kalshi YES + Polymarket NO, the **wick-exposed** direction. A Binance-only wick below $50k that BRTI doesn't confirm makes **both legs lose**. This is not arbitrage.*
- *Dip to $45k ($83.71, 15.8%) and $40k ($68.37, 17.6%): Kalshi NO + Polymarket YES, the **near-dominance** direction. It loses only if BRTI crosses while no Binance 1-minute low does, and pays $2 in the opposite case. Same caveat as before: Kalshi's trimmed-mean rule is ambiguous.*
- *Fed pairs are unchanged. The best clean returns are still Dec Hike 25 (≈ 30% annualized, $33) and Dec Hike 50+ (23.5%, $66.53).*

*Update at ~37 h (to 12-03 ~12:20 UTC). **BTC fell about 12% this morning**: Coinbase went from about $59.2k at 04:10 UTC to a $52.0k low at 09:55 UTC. The raw scan then showed huge BTC year-low "arbs": $3,050 net on the dip-to-$50k pair, with gross edges up to 32¢, and $684 on dip-to-$55k. **All of it was the wick-exposed direction** (Kalshi YES + Polymarket NO), which is the two venues pricing their different rules, not mispricing:*
- *Dip to $55k: Polymarket YES traded at about 0.999, since Binance had clearly gone through $55k, while Kalshi YES sat at 0.90–0.99. Buying Kalshi YES at 0.94 is a bet that Kalshi's trimmed-mean BRTI rule confirms the dip. Polymarket NO at 0.001 is worthless, so it is not a hedge.*
- *Dip to $50k, with spot 4% above the barrier: Polymarket YES should exceed Kalshi YES because it triggers on any Binance wick. Holding Kalshi YES + Polymarket NO loses both legs in exactly the state that just became plausible.*

*Fix: `ContractPair.unsafeDirections` now marks these directions on all 11 BTC/ETH barrier pairs, and `findArb` skips them unless `--all` is passed (tested). `scan --db` also clears a pair's old `arb_observations` before rewriting. With the fix, the barrier pairs' net-positive fills are near-dominance trades only: BTC dip $45k $83.71, dip $40k $68.37, Dec reach $65k $56.90, dip $50k $30.82. The gross-edge quantiles in `db-scan.txt` still include both directions.*

*Update at ~39 h (to 12-03 ~14:20 UTC). No pair beat its earlier peak. Two new fills, both small: French presidential (Lisnard), $39.42 on $6.3k (Kalshi NO 0.73 + Polymarket YES 0.24), only 1.3% annualized over ~6 months with UMA oracle risk; and 10y below 4.8% at Dec close, $9.77 on 125 contracts (8.5%, ~108% annualized, but capacity of about $114).*

What this adds to the trade-confirmed history: **real depth sits behind the Dec Hike 50+ gap.** It held about 18k contracts on the binding side, against the 1–2k typical of a single Polymarket print. Even so, it pays only about 0.24% over the 7 days to settlement. Capacity is real. Return on capital is T-bill-like unless you can exit early when the gap closes, as the convergence backtest does.

## Update from the local machine (snapshots to 2026-12-03 16:34 UTC)

The project moved from the cloud container to a local PC on Dec 3. The collector now runs there as a scheduled task
and also records **Polymarket US**, the separate US-regulated exchange (see [`access.md`](access.md): a US person
cannot use international Polymarket, and Polymarket US has its own books). `data/db-scan.txt` is the replay with
`--skew 5000` under the full Polymarket US API fee; `data/db-scan-pmus-rebate.txt` assumes the 70% API rebate that
runs through Dec 31, 2026.

**Kalshi vs Polymarket US: nothing tradable so far.** 27 pairs with matched books: December FOMC since Dec 2 21:23
UTC (~4,960 snapshots per bucket), November CPI, payrolls and unemployment since Dec 3 00:06 UTC (~950), BTC
year-end ranges and politics for the first 11 minutes only (32).
- The FOMC buckets quote the same 1¢ grid on both venues and never crossed: the best gross edge was 0.000.
- Payrolls and unemployment sat 1-4¢ apart the wrong way (median gross edge −1¢ to −4¢).
- The only net-positive fills were unemployment above 4.1% ($0.02; $0.45 with the rebate) and CPI YoY above 3.8%
  (under $0.01).
- The BTC year-end ranges 60-65k and 65-70k showed a standing gross edge of 1.3¢ and 0.8¢, but the fills net
  less than one cent at the displayed size. Too little history to say more.

**Kalshi vs international Polymarket (not reachable from the US), fills at or above $20 net and 15% annualized** (the first two rows are from the re-run after the per-level fee fix of 2026-12-03, which moved replay figures by cents; the other rows were not recomputed)**:**

| pair | best fill | when (UTC) | note |
|---|---|---|---|
| BTC dips to $45k in 2026 | $501.68 on 11.8k contracts, $11.3k capital, 4.45% (57% annualized to Jan 1) | Dec 3 14:21; above the thresholds 14:20-15:33 | Kalshi NO 0.68 + Polymarket YES 0.26, during the BTC sell-off. Near-dominance, not arbitrage: it loses both legs if Kalshi's index rule triggers without a Binance one-minute low at or below $45k, and Kalshi's trimmed-mean rule is ambiguous. |
| BTC dips to $40k in 2026 | $250.99 on 16.9k contracts, $16.5k capital, 1.51% (19%) | Dec 3 14:44 | same structure and caveat |
| Dec FOMC Hike 25 | $74.85 on 14.2k contracts, $14.2k capital (27%) | Dec 2 21:26; above the thresholds 21:22-22:09 | Kalshi YES 0.94 + Polymarket NO. The cloud collector was down at that minute; these books come from the local raw recorder. |
| Dec FOMC Hike 50+ | $66.53 (23.5%) | Dec 2 11:35 | unchanged |

**Single-venue basket on international Polymarket.** The new payoff-matrix evaluator ([`dominance.md`](dominance.md))
found that buying YES on all five December FOMC buckets on Polymarket alone cost less than $1 after fees in 222 of
10,855 snapshots, peaking at $36.69 on about 9,300 contracts (Dec 2 02:05 UTC; asks 0.002 + 0.002 + 0.016 + 0.93 +
0.043 = 0.993). Polymarket's bucket set is exhaustive, so this needs no second venue. The January basket peaked at
$0.48. Any basket that needs a Kalshi leg is not guaranteed, because Kalshi's rules do not place a 1-24bp move.

**Shutdown dominance trade** (Kalshi NO + Polymarket YES, floor $1): a positive guaranteed floor in 826 of 7,222
snapshots, best $5.99. Small.

**Resolution-rule audit** ([`catalog-candidates.md`](catalog-candidates.md)): 50 candidate pairs across the three
venues, none rated identical. Differences that matter most: a postponed FOMC meeting (Kalshi resolves "maintains"
at once, Polymarket US follows the rescheduled meeting, international Polymarket waits for the next scheduled
meeting); odd-sized moves (a 30bp hike is Kalshi "Hike >25", international "50+", but Polymarket US "25 bps" by
nearest-option rounding); payrolls of exactly 150k; and Kalshi closing before each release while Polymarket US
trades until 11:59 PM ET.

## Update: universe-wide scan, and the Polymarket US quote cache (2026-12-03, evening UTC)

Full write-up: [`structural-scan.md`](structural-scan.md).

- **No arbitrage above the alert thresholds in any structure tested across every open event on the three venues**
  (Kalshi 19,483 events, Polymarket US 4,361, international Polymarket 16,739): single-venue YES/NO sets and strike
  ladders, Kalshi vs Polymarket US game winners (839 matched contests) and multi-candidate events (196 matched
  events; largest live fill $12.00), Kalshi vs international Polymarket multi-candidate events (219 matched events;
  largest $127.84 at 2.62%, under 15% annualized).
- **Polymarket US serves its public order book through a 30-second cache.** Kalshi and Polymarket US list identical
  crypto strike contracts (715 matched pairs), and they looked crossed for $20-85 a fill. Over four hours, read at
  the moment the cache refreshes, they crossed in 81 of 25,383 samples for $386.49; the same pairs read 15 seconds
  later from the cache "crossed" in 761 of 25,147 samples for $5,652.14. Most of it was the age of the quote.
- **What remains on fresh quotes is a one-second speed race.** Eight fills of $20-56 in four hours, each with the
  Polymarket US book about a second behind a BTC or ETH jump that Kalshi had already priced, 250-1,000 contracts
  resting, and none left at the next sample 30 seconds later. Not a gap that waits. The venue's trade tape for the
  day shows that in the three largest a trade had already printed through the quote before the read (the public
  book is one to two seconds behind the exchange even on a fresh copy), and that only about 7 contracts traded at
  the stale prices across all eight.
- **The identical 15-minute "up or down" contracts trade inside the fees.** Compared on both venues' public trade
  tapes (24 BTC and 12 ETH windows of Dec 2): BTC had no one-second bucket crossed after fees, ETH 3 worth $0.18,
  and neither venue leads. Over 30 days (2,840 markets each) no price band of Kalshi's BTC or ETH contract pays a
  taker after fees.
- **Convergence backtest on stored depth** ([`convergence-book.md`](convergence-book.md), two days, 91 pairs,
  616,253 matched snapshots). Entering at a crossed book and unwinding when both legs can be sold for at least the
  locked profit: 18 of 57 positions closed early (median 6.1 hours), $73.07 in total against $29.48 for holding to
  settlement, 4.71% annualized on the capital tied up. Half of it is one BTC one-touch pair on one day, no entry
  locked $20, and all but $0.0026 needs international Polymarket.
- **Two more agents were asked for untested ideas** and found no trade above the thresholds either
  ([`ideas-codex.md`](ideas-codex.md), [`ideas-gemini.md`](ideas-gemini.md); both verified by re-computation
  before merging).
  - Codex, on Kalshi's short-dated crypto contracts: makers held to settlement earned +1.00¢ a contract on Dec 2
    and lost 0.99¢ on Dec 3; a same-fixing hedge between an hourly strike and a 15-minute contract was worth
    $24.95 in hindsight and $13.08 one second later; spot does not lead Kalshi; the final minute is priced.
  - Gemini, across the rest of both US venues: 0 of 250 series-by-band calibration cells beat fees (12 series,
    2,632 events); near-certain contracts at 0.93-0.99 earn −0.16¢; no parlay, cross-event, three-way soccer,
    zero-fee or decided-but-trading case survives. Long-shot buyers lose 2.2¢ a contract, which is the one
    consistent bias, and it accrues to whoever is resting on the other side.
- **Data consequence.** Polymarket US snapshots stored before 2026-12-03 18:51:53 UTC carry the receive time, so
  their quotes are up to 30 seconds older than the stamp. From then on the collector stores the time of the quote.
  The "nothing tradable" result for Kalshi vs Polymarket US above stands; a Polymarket US gap seen within seconds
  of a release before the cut-over is unconfirmed.

## Update: other venues, a delayed-reaction test, and two recordings (2026-12-04)

- **First pair above the alert thresholds on displayed prices.** Kalshi `KXGREENLAND-29-27` YES plus Gemini's
  `GEMI-BUYGREEN-B4Y2027` NO: 2,087 contracts, $58.02 net, 2.86% in 27.7 days (37.7% a year), still displayed at
  22:14 UTC. Identical payout sentence in both rulebooks; Gemini's definition is narrower. One resting order, and
  not riskless (each exchange rules separately). Details in [`venues-main.md`](venues-main.md).
- **Strongest lead: ForecastEx.** Its Bitcoin year-low contracts printed 4.5 to 8.5 cents below Kalshi's bid on each
  of Dec 1 to 4, with trades matched within 2 seconds (112 of 125 matched prints on Dec 4). ForecastEx publishes
  trades but not its book, so this is not yet executable evidence.
- **Sportsbooks are not a counterpart.** Kalshi's game prices sit within about a cent of DraftKings' no-vig line;
  the two-venue lock cost $1.010 to $1.063 per $1 on 142 team sides.
- **Options, swaps, Crypto.com binaries, on-chain venues:** nothing at verified executable prices
  ([`venues-codex.md`](venues-codex.md)). **Map of regulated venues:** [`venues-gemini.md`](venues-gemini.md).
- **Delayed reaction between related markets.** The gasoline future's move reaches AAA's retail average a week
  later (slope 0.325, t 5.9), and Kalshi's weekly gas contract has already priced about 90% of it; no lead under
  the pre-declared rule ([`leadlag-gas.md`](leadlag-gas.md)).
- **Dec 7 follow-up on ForecastEx:** the discount continued on Dec 5 to 7, and Kalshi's tape shows someone selling
  YES there in matching size within 2 seconds of the ForecastEx prints. It reads as a market maker's margin that is
  already hedged, not a price a newcomer can take (detail in [`venues-main.md`](venues-main.md)).
- **Dec 7, Gemini against Kalshi in full:** 421 twin contracts priced on live books (17 non-sports families and 44
  daily-temperature events). Only the Greenland pair clears the thresholds ($63.26 on 2,087 contracts at 19:43 UTC);
  the next largest is $32.78 at 4% a year.
- **Dec 7, long-shot resting orders, first scored run:** 136 settled markets, 1.33 cents per filled contract with
  t = 0.52 and 17 events; no finding, and one Denver event lost more than the sample earned.
- **Dec 7, hour-end hedge after 40 windows:** one candidate of $26.68 that was gone a second later; none counted.
- **Dec 7, following large bets in personnel markets:** no finding (30 events, +5.43 cents a contract, t = 0.89).
  [`informed-flow.md`](informed-flow.md).
- **Dec 7, can public sources match what Congress knows?** Yes on content, no on speed. The White House's public
  feed against Kalshi's weekly executive-order market, 29 orders: the market was at 90 cents or more before the post
  in 19, and in the 7 it surprised a program traded within 3 seconds in 6 ($7,608 in the trades after the post,
  $876 left after 2 seconds, $5 after a minute). Funds that copy members' disclosures do not beat a matching
  benchmark. A petition market had the answer in a public count and no trading at all. Eight forward tests are
  written down. Two are now recording (rules committed first): public pre-signals against the executive-order
  market, and the signature count of a live discharge petition against its market
  (`PredictionMarketPresignalRecorder`, `data/presignal/`). [`congress-info.md`](congress-info.md), with the two
  agents' reports beside it.
- **Dec 8, three delayed-reaction tests, all failed** (rules committed before the data in each case):
  - *Weather readings against daily temperature markets:* in 1,429 markets already decided by an hourly station
    report, the winning side was never bought below 95 cents afterwards except in one market, where the official
    figure contradicted the station and the rule lost $3,186. The market reaches 95 cents a median of 4.4 hours
    before the deciding report. [`weather-lag.md`](weather-lag.md).
  - *Game results against playoff contracts:* after a pro football game is decided, the team's playoff contract
    drifts a further 1.3 cents with the result over 24 hours (224 signals, 13 weeks), against 3.6 cents of fees and
    spread. [`game-lag.md`](game-lag.md).
  - *The Cleveland Fed's daily inflation nowcast against the CPI market:* 1.0 cent of drift after an update (86
    signals), and betting the final nowcast against the final price lost 1.7 cents a contract over 57 months. The
    market's last price is the better forecast (Brier score 0.143 against 0.192).
    [`nowcast-lag.md`](nowcast-lag.md).
- **Collection gaps:** the machine shut down unexpectedly at about 17:43 UTC on Dec 5 and came back at 19:27 UTC on
  Dec 7; nothing was recorded in between. The database passed a read-only integrity check afterwards. It restarted
  without a clean shutdown again at 03:23 UTC on Dec 8, and the recorders, which start at logon, resumed at 15:52
  UTC; that is a second gap of 12.5 hours. A third, of 13 minutes from 16:24 UTC on Dec 8, came from the recorders
  running at the task scheduler's default below-normal priority while other work used every processor; the four
  tasks now run at normal priority.
- **Two recordings started**, with the scoring rules committed first: Kalshi books around each hour-end for the
  same-fixing hedge, and long-shot books every 10 minutes for the resting-order study (`src/maker/`). The first
  full hour-end window had no hedge profitable after fees in 425 snapshots.

## Update: resting orders instead of taking (2026-12-08 to 12-09)

Every rule that takes displayed prices has failed on fees. This round tested resting orders, with the rules in
[`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md) committed before the data.

- **Kalshi's liquidity rewards (Tests L, L2, R1 to R4; forward tests L3, L3x, L5 recording): not confirmed.**
  Kalshi pays about $100,000 a day to resting orders in about 6,000 markets. For everyone resting orders together,
  the share of the reward kept after trading losses was 0.48, -0.64, -0.39 and 0.89 in four samples of 2,000
  markets; one market alone cost resting orders $631,695 against a $50 reward. Two narrower rules (days after a
  day with no trades; quiet markets more than 30 days from expiration) each looked good where found and failed on
  data pulled afterwards (0.28 and 0.32 kept, against a bar of 0.5). A snapshot implies $359 a day on $10,000 for a
  newcomer's small orders in thinly contested quiet markets; Codex reproduced it and found it already diluted to
  about $270 two and a half hours later, with a stress loss near $6,200. Whether a newcomer keeps any of it is what
  the forward tests measure: recording began 2026-12-09 (400 markets from 00:25 UTC, 1,600 from 01:38 UTC),
  interrupted from 06:29 to 20:53 UTC that day, scoring from December 15. The program is scheduled to end January 1, 2027.
  [`liquidity-rewards.md`](liquidity-rewards.md), [`review-liquidity-rewards.md`](review-liquidity-rewards.md),
  [`review-liquidity-rewards-portfolio.md`](review-liquidity-rewards-portfolio.md).
- **Rest on one US venue, hedge on the other (Test M, by Codex): fails.** $17.49 on 96 fills over four days
  against a $20 bar, with $13.19 of it from one pair quoted at 1–3 cents. If a resting order is filled only up to
  the size of the print that traded through it, the figure is $9.75. A re-run on December 9–10 data with nothing
  changed is still to do. [`maker-taker.md`](maker-taker.md).
- **Resting orders by price band at scale (Test S, by Gemini): fails on all 40 series.** 37 series-band cells
  looked profitable for resting orders in September and October (+8.5c a contract pooled, t 3.1); the same cells
  lost 0.30c a contract in November (t -0.21; 1,397 events, 27.8 million contracts). Over the whole tape of 350
  million contracts, resting orders came out $8,818 behind: break-even before queue position. The first run covered
  20 series because my request cap was too small; the rest was downloaded with the same script and the unchanged
  scorer re-run. I recomputed the verdict with separate code and re-downloaded a tape from each half; all match.
  One exploratory pattern came out of it (favourites in live esports map markets) and is now Test F.
  [`maker-scale.md`](maker-scale.md).
- **Favourites in live esports map markets (Test F, by Gemini): fails.** The one pattern left over from Test S.
  Buying the favourite at the quoted ask a minute after it enters 85 to 94 cents, on 1,000 events not seen before:
  665 entries, 87.1% wins at a mean price of 90.3c, -3.83c a contract after fees (t -3.10), negative in both
  series; -1.45c even with no delay. My own implementation, written before the result, gives the same figures,
  and two re-downloaded markets match. [`esports-favourites.md`](esports-favourites.md).
- **Selling Kalshi's combination (parlay) markets (Test P, by Codex): fails.** Any member may answer requests for
  a price on these markets, and the product is very large, so the question was whether buyers overpay as they do
  at sportsbooks. On four random 20-second slices of tape a day for 57 days (163,749 trades, $5.43 million of
  premium), buyers were paid back $5.49 million: sellers lost 1.3% of premium before fees and 5.5% after the
  taker fee (t -1.62), with both halves negative. My own scorer gives the same figures, and a re-downloaded
  window and eight market records match. [`parlay-feasibility.md`](parlay-feasibility.md),
  [`parlay-margin.md`](parlay-margin.md).
- **Contracts that settle on commodity, FX and rate prices against their underlying (Dec 9): cannot be tested
  from public data.** Kalshi's 15-minute, hourly and daily gold, oil, gas, metals, EUR/USD and 10-year-yield
  contracts settle on a Pyth index feed, not on a futures price, and that feed's prices need authorization (HTTP
  401 on both public hosts). The members quoting these markets see it several times a second; they trade over
  100,000 contracts per 15-minute window at a one-cent spread. Codex's wider study of futures-linked angles
  stopped at its usage limit; the rest is still to do. [`futures-angles.md`](futures-angles.md).
- **Markets less traditional than Kalshi and Polymarket (survey by Gemini, Dec 9).** Three things came out of it.
  Coinbase's US perpetual-style bitcoin future was paying 12.3% a year in funding on notional when checked (a
  carry with basis and margin risk, on about 1.5 times the notional in cash; needs forward recording to test).
  Novig, a US sports exchange, publishes its order books, trades and a daily archive without a key, but not its
  settled results, so only a forward comparison with Kalshi is possible, and on eight live games the two agreed to
  a quarter of a cent. Play-money forecasts as a signal on thin Kalshi contracts is testable and unlikely. Pick'em
  apps, on-chain books, PredictIt, the Iowa markets, horse-racing pools and collectibles are blocked, closed to US
  persons, capped or fee-bound. [`markets-beyond-gemini.md`](markets-beyond-gemini.md).
- **Traditional futures and the border with event markets (study by Gemini, Dec 9).** For a small account the
  textbook futures trades are either closed (micro against full-size, futures against funds: no gap at retail
  fees) or are risk premia with large drawdowns (calendar spreads, short volatility). The bitcoin basis on CME
  was worth about 2.75% a year after costs on the cash tied up, below Treasury bills. CME's own event contracts
  have no public prices; ForecastEx publishes trades but no order book. The one thing testable now is the
  funding on Coinbase's perpetual-style futures, whose history can be rebuilt from public minute prices: declared
  as Test C, not yet scored. [`futures-angles-gemini.md`](futures-angles-gemini.md).
- **Collecting funding on Coinbase's US perpetual-style futures (Test C, by Gemini): fails, provisionally.**
  Short the future, hold the coin, only while a week of funding has been high: 1.03 points a year *below* the
  funds rate on the cash tied up (t −2.53), 15 positions in bitcoin and ether over 62 weeks; my own scorer gives
  −1.07. Funding ran at 4% to 8% a year, and the position needs about 6% to match the funds rate before costs.
  Provisional until 72 hours of published funding are logged (about December 12); the correction would have to
  be about 20 points a year to change the verdict. [`funding-carry.md`](funding-carry.md).
- **Bitnomial's perpetual futures pay shorts a fixed 10.95% a year (Test B, mine): fails.** The published
  numbers hold: 0.01% every eight hours in all 288 intervals since September 4, and the index follows the coin
  to a few basis points. But the position ties up about one and a half times its value in cash that would earn
  3.9% anyway, so after assumed costs it left about 1.5 points a year over the funds rate (about $60 in 14 weeks
  on $15,000), against a bar of 4. Fees, margin and the order book are not public.
  [`bitnomial-fixed-funding.md`](bitnomial-fixed-funding.md).
- **Kalshi against Novig on the same games (Test N pilot, by Gemini): no signal.**
  Three hours on December 9 to 10, 58 games (college basketball and hockey), 95 sweeps: the two venues crossed
  before fees in 45 of 5,288 readings and never after fees (closest $1.001 to $1.003 for a $1.00 payout); my own
  re-score agrees. The recorder read only one of Kalshi's two tickers per game, and a spot check found the other
  cheaper in 23 of 150 comparisons. A both-ticker diagnostic on the 37 games still open (2,940 readings, mostly
  live) found 8 locks at a first reading, all in the middle of a price jump, and none still there 8 seconds
  later. Nothing argues for a longer recording. [`novig-kalshi-pilot.md`](novig-kalshi-pilot.md).
- **Rest-and-hedge in sports game markets (Test M2, by Codex): not run.** 1,042 games are listed on both US
  venues, but no pair passes the rule that settlement terms must be shown equal (each venue settles a cancelled
  game at its own fair price), and Polymarket US's public book is 14 to 24 seconds old.
  [`sports-maker-feasibility.md`](sports-maker-feasibility.md).
- **Other venues' maker rewards (survey by Gemini).** Gemini Predictions pays daily pools to two-sided quotes
  under a filed rule running to October 2027 and publishes pools, books and a tape with the taker side; Polymarket
  US and ForecastEx have programs that public data cannot fully test. Test G (a forward test of Gemini's program)
  is pre-declared and recording (scored from December 15). [`maker-incentives-survey.md`](maker-incentives-survey.md).

## Update: after the December 9 decision and the December 10 CPI (Task H, 2026-12-10)

Stored books from 2026-12-08 16:37 to 2026-12-10 16:00 UTC, replayed on a filtered copy of the database
(`scripts/filtered-db-copy.mjs`; about 5,900 snapshots a pair; output in `data/db-scan-task-h.txt` and
`data/db-scan-task-h-rebate.txt`). **The collector was down from 06:29 to 20:53 UTC on December 9, so the decision
itself at 19:00 UTC was not recorded.**

- **Kalshi against Polymarket US (reachable from the US): nothing above the alert thresholds.** The December FOMC
  buckets never crossed (largest gross edge 0.000) and neither did the November CPI contracts. The largest fill was
  $9.66 on the bitcoin year-end $60,000 to $65,000 range ($14.14 with the 70% rebate, 14.1% a year).
- **Kalshi against international Polymarket (closed to US persons): one pair above the thresholds, at very large
  size.** December "no change": Kalshi NO at 0.99 plus Polymarket YES at 0.008, above the thresholds in 216 snapshots
  from 01:45 to 05:35 UTC on December 9, the morning before the decision. The best fill was $276.89 on 239,482
  contracts and $239,020 of capital: 0.12% for under a day (51% a year). The recording stops at 06:29, so how long it
  lasted is not known. Everything else was below 15% a year: Melenchon $145.16 (1.6% a year), January hike 50+
  $103.28 (2.5%), January hike 25 $44.63 (3.1%), Maduro $40.11 (3.5%).
- **Baskets.** Buying every January FOMC bucket cost less than $1 after fees in 201 snapshots, best $56.43 (return on
  capital not computed; about seven weeks to settlement). The French-presidency figure of $3,581 in the scan output is
  conditional on one of the listed candidates winning and is not guaranteed.
- **What moved first** ([`task-h-fomc-event.md`](task-h-fomc-event.md), January 2027 buckets, one-minute grid). At
  the statement the two-year Treasury future made most of its move in the first minute, Kalshi's implied rate path
  reached half its move in 2 minutes and Polymarket's in 3. At the CPI release the future moved in the first minute
  and both prediction venues took 5 to 6 minutes to move about one basis point. This is the same order as before
  (futures, then Kalshi, then Polymarket), and the earlier test of trading it still applies: the move is smaller
  than Kalshi's tick and fees. Kalshi's January "hike 25" bucket had only 22 one-minute bars, so its weight in the
  Kalshi series is thin.
- **The macro-release event study was re-run** ([`fed-events.md`](fed-events.md)): it now includes the December 3
  claims and December 4 payrolls releases; the conclusions are unchanged.

## Update: promotions, Kalshi's perpetual futures, and a forecast test (2026-12-10, later)

Coming at the question from who pays rather than from price gaps. Three lines of work.

- **Promotions ([`promotions-survey-gemini.md`](promotions-survey-gemini.md), Gemini; checked by me).**
  One-time offers to a new account add up to about $575 across ten venues, and $350 of that is from
  ordinary brokerage offers (Webull's 2% transfer match, paid over 36 months, and referral bonuses at
  tastytrade and Interactive Brokers) rather than prediction markets. Every prediction-market sign-up
  bonus that needs trading volume has a clause against volume with no real market risk, so earning them
  with hedged trades is barred by their terms. I re-added the totals from the rows and confirmed the six
  largest rows against the saved venue pages. The one recurring item above the 3.9% cash rate is
  Kalshi's 7% on funds behind perpetual-futures positions, which led to the next test.
- **Test K, Kalshi's perpetual futures ([`kalshi-perps-carry.md`](kalshi-perps-carry.md)): fails as
  declared.** Kalshi lists 150 perpetuals with a public funding history. Short bitcoin on Kalshi against
  the coin earned 4.55 points a year over the funds rate (t 3.53) once the 7% is counted, but the same
  trade in ether lost 2.86 points and the rule required both. Long Kalshi against short Bitnomial failed
  for both coins. A separate Python check reproduces the dollar totals.
- **Test K3, gold (declared, forward).** Longs in Kalshi's gold perpetual paid shorts 9.3% a year from
  September to December, against a cost of about 4% a year to hold gold in a future. A look at those
  twelve weeks gives +5.5 points a year over the funds rate on the cash tied up (t 1.98), almost all of
  it Kalshi's 7% promotion. Because I had seen gold's funding before writing the rule, that period
  cannot decide. The deciding run is December 15, 2026 to February 23, 2027. Gemini is establishing
  whether the two legs could be put on at small size (order-book depth, fees, the one-ounce future).
- **Test W, weather forecasts: fails** ([`weather-forecast-test-codex.md`](weather-forecast-test-codex.md)).
  NOAA's probabilistic forecast, calibrated on earlier errors, against Kalshi's 10:00 UTC prices for the
  24 daily high-temperature series, October 1 to December 9: 5,427 trades lost 3.9 cents a contract after
  fees (t −8.3), and both halves lost. The rules were committed before any forecast was compared with a
  price. My own scorer, written from the declaration before I read Codex's result, gives the same
  figures apart from three trades in six markets Kalshi settled at a fractional value, which I skipped
  and Codex scored. The forecast itself is sound (its median misses the high by 1.7 °F on average). The
  market is simply better: after the fact I counted that the outcome landed in the market's
  highest-priced bucket on 59% of city-days and in the bucket holding NOAA's median on 39%. Whoever
  sets these prices before dawn has a sharper forecast than NOAA's public blend, so this forecast is
  not an edge.
- **Rule reading: nothing** ([`rule-reading-codex.md`](rule-reading-codex.md)). Codex read the rule
  text and filed terms of the 1,751 most active Kalshi markets closing within 90 days, looking for
  markets priced on the headline where the rule says something else. None survived. Where rule and title
  differ in a way that matters (67 politics markets, and the two families of Venezuela contracts), the
  price already follows the rule. No ladder or basket inside an event pays after fees; my own check of
  217 priced pairs agrees. The survey says nothing about thin markets, which cannot carry a useful
  position anyway.
- **Test K4, an index pair held entirely on Kalshi: declared, unpromising.** Short the US 500 perpetual,
  long the SPY perpetual, so all the cash earns the 7%. Over the four weeks the SPY perpetual has existed
  the funding ran the wrong way (−2.75 points a year after costs). The forward run is scored with K3.

## Update: a cold review by a newer model (2026-12-11)

Codex on `gpt-6.3-astra` was asked to attack the whole question from first principles and to check the work so
far ([`first-principles-codex.md`](first-principles-codex.md)). Its conclusion: no repeatable trading profit is
established, and the clearest money on offer to a small account is one-time bank bonuses for new customers with
payroll to move.

- **It found an error of mine.** The Kalshi-against-Bitnomial scorer (K2) started and ended the two legs four hours
  apart, so its "price result" was the coin's move across the gap. With that removed bitcoin still fails (−2.26 points
  a year) and ether shows +6.46, which is exploratory. I recomputed the gap with separate code and it matches.
- **Gold (K3) is weaker than I reported.** The 20% I assumed at the futures broker would have been exhausted on
  November 25, when gold was 21% below entry. With 30% set aside and the promotion counted only from its start, the
  look at the past is about +3.6 points (t 1.33), not +5.5. The declared forward test is unchanged.
- **Test M** stays a fail: a quarter of its fills were credited at more than the triggering print, and three quarters of
  its $17.49 came from one bitcoin pair.
- **New ideas.** Of fifteen, the one I will take forward is odd-lot priority in issuer tender offers (small, capped per
  holder, cheap to screen). A synchronized ether carry test is blocked: Bitnomial's terms bar automated collection of
  its data for strategy work, so this project has stopped requesting it.

## What I'd do next (in order)

1. **Keep the order-book collector running across the Dec 9 FOMC.** Executable, depth-aware evidence is the only thing that settles the arbitrage question, and the Dec 8–9 window is when gaps should be largest. This container stops background jobs after 2 hours, so it needs a scheduled task or your own machine.
2. **Backtest the convergence trade.** Enter when the trade-confirmed gap exceeds fees plus X; exit both legs when it closes; include round-trip fees; size against collected depth.
3. **Test "ZT leads Kalshi" as a trading rule**, net of the 1¢ tick and the 0.07·p(1−p) fee.
4. **Extend the analysis:**
   - the same pipeline on the Jan/Mar 2027 FOMC buckets
   - Kalshi hourly BTC vs Coinbase spot (same 5pm ET fixing time, so lead-lag is clean even though the arb isn't)
   - the Dec 12 shutdown "dominance" trade the catalog flagged
5. **Confirm legal access** to each venue from your jurisdiction before anything else.
