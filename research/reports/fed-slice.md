# Slice 1 — December 2026 FOMC: Kalshi vs Polymarket vs 2y T-note futures

Generated 2026-12-01T22:44:24.312Z from 60 days of data. All times UTC. Settlement 2026-12-09T19:00:00.000Z.

## Data

| series | obs in window | first | last |
|---|---|---|---|
| Kalshi 0bp | 26339 | 2026-10-02T22:48 | 2026-12-01T22:38 |
| Kalshi 25bp | 22713 | 2026-10-02T23:11 | 2026-12-01T22:38 |
| Kalshi 50bp | 17195 | 2026-10-02T23:01 | 2026-12-01T22:37 |
| Kalshi -25bp | 2659 | 2026-10-02T23:01 | 2026-12-01T19:57 |
| Kalshi -50bp | 151 | 2026-10-06T01:55 | 2026-12-01T21:53 |
| Polymarket 0bp | 84654 | 2026-10-02T22:45 | 2026-12-01T22:38 |
| Polymarket 25bp | 84653 | 2026-10-02T22:45 | 2026-12-01T22:38 |
| Polymarket 50bp | 84652 | 2026-10-02T22:45 | 2026-12-01T22:39 |
| Polymarket -50bp | 84652 | 2026-10-02T22:45 | 2026-12-01T22:38 |
| Polymarket -25bp | 84651 | 2026-10-02T22:45 | 2026-12-01T22:38 |

Kalshi 1-minute candles are sparse (emitted only when something changes), so they are forward-filled as-of. Polymarket history is one point per minute (the venue's displayed price; no bid/ask).

Latest aligned: Kalshi P(hike 25)=0.945, Polymarket=0.939; implied E[Δ] Kalshi=24.51bp, Polymarket=25.53bp.

## 1. Which venue leads price discovery?

VECM with cointegrating vector (1, −1) on the same quantity across venues. α near 0 ⇒ that venue does not adjust to the gap ⇒ it leads. GG = Gonzalo–Granger component share of Kalshi; IS = Hasbrouck information share bounds for Kalshi; ILS = Putniņš information leadership share for Kalshi. 95% CIs for GG from a moving-block bootstrap (block = 4h of grid steps, 199 reps).

| quantity | grid | k | n | α Kalshi (t) | α Poly (t) | GG Kalshi [95% CI] | IS Kalshi [lo, hi] | ILS Kalshi | basis half-life |
|---|---|---|---|---|---|---|---|---|---|
| P(hike 25bp) | 1m | 5 | 86201 | -0.0019 (-5.5) | 0.0014 (4.3) | 0.43 [0.29, 0.58] | [0.39, 0.47] | 0.50 | 207 min |
| P(hike 25bp) | 5m | 3 | 17237 | -0.0073 (-4.6) | 0.0041 (2.6) | 0.36 [0.12, 0.61] | [0.16, 0.53] | 0.47 | 301 min |
| P(hike 25bp) | 15m | 3 | 5743 | -0.0158 (-3.5) | 0.0099 (2.2) | 0.38 [0.09, 0.71] | [0.14, 0.65] | 0.52 | 399 min |
| E[Δ rate] bp | 1m | 5 | 81717 | -0.0021 (-7.1) | 0.0013 (5.5) | 0.38 [0.28, 0.50] | [0.40, 0.51] | 0.65 | 201 min |
| E[Δ rate] bp | 5m | 3 | 16341 | -0.0072 (-5.7) | 0.0049 (4.2) | 0.40 [0.28, 0.56] | [0.22, 0.62] | 0.53 | 284 min |
| E[Δ rate] bp | 15m | 3 | 5444 | -0.0154 (-5.0) | 0.0117 (3.6) | 0.43 [0.25, 0.63] | [0.18, 0.70] | 0.52 | 379 min |

## 2. Do prediction markets lead 2y Treasury futures (or vice versa)?

5-minute grid, 16345 grid points, 10780 with a fresh ZT=F quote (futures open). x = change in implied expected rate change (bp); y = log return of the futures price. A hawkish move (E[Δ] up) should coincide with ZT **down** (yields up), i.e. negative correlation; ZQ=F (fed funds futures) price falls when expected rates rise.

### Cross-correlation (r(k) = corr(x_t, y_{t+k}); k > 0 ⇒ prediction market leads)

| x → y | n | r(0) | peak lag (×5m) | peak r | Bartlett band | lead-lag ratio (>1 ⇒ x leads) | r(−3..−1) | r(+1..+3) |
|---|---|---|---|---|---|---|---|---|
| Kalshi E[Δ] → ZT=F | 10780 | -0.167 | 0 | -0.167 | ±0.019 | 0.31 | -0.017, -0.015, -0.066 | 0.020, 0.001, 0.006 |
| Kalshi E[Δ] → ES=F | 10794 | 0.016 | -1 | 0.047 | ±0.019 | 0.16 | 0.015, 0.027, 0.047 | 0.012, -0.016, 0.011 |
| Kalshi E[Δ] → ZQ=F | 6510 | -0.052 | 0 | -0.052 | ±0.024 | 0.38 | -0.002, 0.008, -0.029 | 0.002, 0.005, -0.008 |
| Polymarket E[Δ] → ZT=F | 10780 | -0.185 | 0 | -0.185 | ±0.019 | 0.21 | -0.020, -0.033, -0.062 | -0.001, 0.002, 0.015 |
| Polymarket E[Δ] → ES=F | 10794 | -0.001 | -1 | 0.075 | ±0.019 | 0.14 | 0.028, 0.022, 0.075 | -0.016, 0.001, 0.023 |
| Polymarket E[Δ] → ZQ=F | 6510 | -0.043 | 0 | -0.043 | ±0.024 | 0.37 | 0.004, -0.026, -0.002 | -0.006, 0.016, -0.003 |

### Granger causality (HAC Wald), whole family Holm-adjusted (m = 50 tests)

Chronological split at 2/3: "IS p" / "OOS p" are the HAC p-values on each part separately; "OOS ΔR²" is the out-of-sample forecast improvement over the own-lags model (positive = the cause actually helps forecast out of sample).

| cause → effect | grid | lags | n | p (HAC) | p (Holm) | Σ coef | IS p | OOS p | OOS ΔR² |
|---|---|---|---|---|---|---|---|---|---|
| Kalshi E[Δ] → ZT=F | 5m | 1 | 10734 | 0.4635 | 1.0000 | 1.58e-5 | 0.5290 | 0.6222 | 0.00% |
| ZT=F → Kalshi E[Δ] | 5m | 1 | 10779 | 4.5e-5 | 0.0019 | -7.75e+1 | 0.0004 | 0.0162 | 0.41% |
| Polymarket E[Δ] → ZT=F | 5m | 1 | 10734 | 0.7264 | 1.0000 | -6.68e-6 | 0.5505 | 0.3495 | -0.04% |
| ZT=F → Polymarket E[Δ] | 5m | 1 | 10779 | 0.0224 | 0.7176 | -5.38e+1 | 0.0637 | 0.0478 | 0.31% |
| Kalshi E[Δ] → ES=F | 5m | 1 | 10753 | 0.3276 | 1.0000 | 1.14e-4 | 0.8301 | 0.2567 | 0.01% |
| ES=F → Kalshi E[Δ] | 5m | 1 | 10793 | 0.0049 | 0.1826 | 5.16e+0 | 0.1627 | 0.0014 | 0.42% |
| Polymarket E[Δ] → ES=F | 5m | 1 | 10753 | 0.2141 | 1.0000 | -1.64e-4 | 0.4370 | 0.2783 | 0.02% |
| ES=F → Polymarket E[Δ] | 5m | 1 | 10793 | 0.0006 | 0.0250 | 7.38e+0 | 0.0139 | 0.0026 | -1.05% |
| Kalshi E[Δ] → ZQ=F | 5m | 1 | 5677 | 0.7136 | 1.0000 | 4.15e-6 | 0.4890 | 0.8100 | -0.01% |
| ZQ=F → Kalshi E[Δ] | 5m | 1 | 6509 | 0.0069 | 0.2501 | -2.17e+1 | 0.0218 | 0.0809 | 0.19% |
| Polymarket E[Δ] → ZQ=F | 5m | 1 | 5677 | 0.2363 | 1.0000 | -9.39e-6 | 0.5427 | 0.2308 | 0.00% |
| ZQ=F → Polymarket E[Δ] | 5m | 1 | 6509 | 0.9896 | 1.0000 | -7.83e-2 | 0.1599 | 0.1864 | -0.25% |
| Kalshi E[Δ] → ZT=F | 5m | 3 | 10642 | 0.7671 | 1.0000 | 2.54e-5 | 0.3253 | 0.2367 | -0.18% |
| ZT=F → Kalshi E[Δ] | 5m | 3 | 10687 | 1.3e-5 | 0.0006 | -1.36e+2 | 0.0001 | 0.0374 | 0.52% |
| Polymarket E[Δ] → ZT=F | 5m | 3 | 10642 | 0.8269 | 1.0000 | 9.87e-6 | 0.6812 | 0.1211 | -0.13% |
| ZT=F → Polymarket E[Δ] | 5m | 3 | 10687 | 0.1122 | 1.0000 | -1.02e+2 | 0.2777 | 0.1071 | 0.47% |
| Kalshi E[Δ] → ES=F | 5m | 3 | 10671 | 0.3135 | 1.0000 | 7.60e-5 | 0.7276 | 0.1533 | -0.05% |
| ES=F → Kalshi E[Δ] | 5m | 3 | 10711 | 0.0086 | 0.3019 | 1.05e+1 | 0.0299 | 0.0041 | -0.19% |
| Polymarket E[Δ] → ES=F | 5m | 3 | 10671 | 0.0858 | 1.0000 | 9.48e-5 | 0.2770 | 0.4792 | 0.05% |
| ES=F → Polymarket E[Δ] | 5m | 3 | 10711 | 0.0007 | 0.0299 | 1.19e+1 | 0.0237 | 0.0063 | -1.21% |
| Kalshi E[Δ] → ZQ=F | 5m | 3 | 4730 | 0.7888 | 1.0000 | -1.57e-7 | 0.7556 | 0.7390 | 0.00% |
| ZQ=F → Kalshi E[Δ] | 5m | 3 | 5152 | 0.0273 | 0.8469 | -3.13e+1 | 0.1521 | 0.1500 | 0.29% |
| Polymarket E[Δ] → ZQ=F | 5m | 3 | 4730 | 0.3361 | 1.0000 | 9.01e-6 | 0.6723 | 0.4881 | 0.04% |
| ZQ=F → Polymarket E[Δ] | 5m | 3 | 5152 | 0.0171 | 0.5648 | -1.78e+1 | 0.3690 | 0.0228 | -0.24% |
| Kalshi E[Δ] → ZT=F | 5m | 6 | 10504 | 0.5010 | 1.0000 | 1.94e-5 | 0.1634 | 0.5562 | -0.56% |
| ZT=F → Kalshi E[Δ] | 5m | 6 | 10549 | 1.3e-7 | 6.1e-6 | -2.20e+2 | 6.7e-5 | 0.0020 | 0.85% |
| Polymarket E[Δ] → ZT=F | 5m | 6 | 10504 | 0.1082 | 1.0000 | 6.19e-6 | 0.1079 | 0.3821 | -0.15% |
| ZT=F → Polymarket E[Δ] | 5m | 6 | 10549 | 0.0048 | 0.1809 | -1.46e+2 | 0.0049 | 0.0191 | 0.27% |
| Kalshi E[Δ] → ES=F | 5m | 6 | 10548 | 0.5376 | 1.0000 | -1.06e-5 | 0.4367 | 0.4540 | -0.10% |
| ES=F → Kalshi E[Δ] | 5m | 6 | 10588 | 0.0387 | 1.0000 | 1.57e+1 | 0.1271 | 0.0063 | -0.17% |
| Polymarket E[Δ] → ES=F | 5m | 6 | 10548 | 0.1495 | 1.0000 | 7.06e-5 | 0.5991 | 0.5102 | 0.07% |
| ES=F → Polymarket E[Δ] | 5m | 6 | 10588 | 0.0040 | 0.1568 | 1.64e+1 | 0.0911 | 0.0045 | -1.86% |
| Kalshi E[Δ] → ZQ=F | 5m | 6 | 3894 | 0.7549 | 1.0000 | -4.27e-6 | 0.5562 | 0.4353 | -0.10% |
| ZQ=F → Kalshi E[Δ] | 5m | 6 | 4128 | 0.1045 | 1.0000 | -6.43e+0 | 0.4894 | 0.1771 | -0.00% |
| Polymarket E[Δ] → ZQ=F | 5m | 6 | 3894 | 0.4167 | 1.0000 | -1.10e-5 | 0.6149 | 0.4591 | 0.08% |
| ZQ=F → Polymarket E[Δ] | 5m | 6 | 4128 | 0.1235 | 1.0000 | -3.05e+1 | 0.4184 | 0.0189 | -1.66% |
| Kalshi E[Δ] → Polymarket E[Δ] | 1m | 1 | 81721 | 8.8e-6 | 0.0004 | 1.03e-1 | 0.0007 | 0.0002 | 1.15% |
| Polymarket E[Δ] → Kalshi E[Δ] | 1m | 1 | 81721 | 0.0465 | 1.0000 | 5.40e-2 | 0.1896 | 0.0034 | 0.16% |
| Kalshi E[Δ] → Polymarket E[Δ] | 1m | 5 | 81717 | 9.8e-9 | 4.6e-7 | 2.22e-1 | 1.2e-6 | 0.0008 | -0.79% |
| Polymarket E[Δ] → Kalshi E[Δ] | 1m | 5 | 81717 | 4.2e-9 | 2.0e-7 | 2.32e-1 | 3.7e-6 | 3.9e-6 | 0.46% |
| Kalshi E[Δ] → Polymarket E[Δ] | 1m | 15 | 81707 | 5.1e-9 | 2.4e-7 | 3.04e-1 | 9.0e-7 | 0.0013 | -0.75% |
| Polymarket E[Δ] → Kalshi E[Δ] | 1m | 15 | 81707 | 3.2e-10 | 1.6e-8 | 3.61e-1 | 1.5e-5 | 3.0e-6 | 0.48% |
| Kalshi E[Δ] → ZT=F | 1m | 1 | 26236 | 0.1836 | 1.0000 | 1.04e-5 | 0.1477 | 0.8996 | -0.02% |
| ZT=F → Kalshi E[Δ] | 1m | 1 | 26730 | 0.2632 | 1.0000 | -2.44e+1 | 0.3276 | 0.4344 | 0.01% |
| Polymarket E[Δ] → ZT=F | 1m | 1 | 26236 | 0.7514 | 1.0000 | -4.53e-6 | 0.6639 | 0.6071 | -0.01% |
| ZT=F → Polymarket E[Δ] | 1m | 1 | 26730 | 0.2197 | 1.0000 | -3.48e+1 | 0.2627 | 0.3437 | -0.17% |
| Kalshi E[Δ] → ZT=F | 1m | 5 | 24624 | 0.6025 | 1.0000 | -1.22e-5 | 0.5182 | 0.1493 | -0.03% |
| ZT=F → Kalshi E[Δ] | 1m | 5 | 24984 | 0.0120 | 0.4078 | -1.13e+2 | 0.0087 | 0.3782 | -0.54% |
| Polymarket E[Δ] → ZT=F | 1m | 5 | 24624 | 0.2732 | 1.0000 | 6.18e-7 | 0.1746 | 0.9775 | -0.08% |
| ZT=F → Polymarket E[Δ] | 1m | 5 | 24984 | 6.9e-5 | 0.0029 | -1.72e+2 | 0.0001 | 0.1394 | -2.20% |

## 3. Indicative historical cross-venue gaps (NOT executable)

Kalshi 1-minute bid/ask closes vs the Polymarket 1-minute displayed price, for each bucket. Polymarket's historical spread is unknown, so a half-spread is assumed (live books on these markets show 0.1¢ spreads on the liquid buckets; 0.5¢ is used as the conservative case). Fees use current schedules: Kalshi taker 0.07·p(1−p) per contract, Polymarket taker 0.01·p(1−p) (economics markets, since 2026-11-20; earlier fees were lower or zero, so this is conservative). "Net > 0" counts minutes where buying the cheap side and selling the rich side would have cleared fees at top of book; it ignores depth, latency and whether the minute's prices were simultaneous.

| bucket | minutes with both | gross gap > 0 | net > 0 (0.1¢ half-spread) | net > 0 (0.5¢) | max net edge (¢, 0.5¢ case) | median |Kalshi mid − Poly| (¢) |
|---|---|---|---|---|---|---|
| 0bp | 85282 | 75.9% | 36.36% | 23.81% | 3.41 | 1.10 |
| +25bp | 85256 | 72.3% | 19.21% | 16.19% | 5.26 | 1.00 |
| +50bp | 83167 | 62.5% | 44.45% | 24.69% | 3.98 | 0.75 |
| -25bp | 40395 | 69.2% | 60.95% | 7.50% | 0.60 | 0.85 |
| -50bp | 0 | —% | —% | —% | — | — |

