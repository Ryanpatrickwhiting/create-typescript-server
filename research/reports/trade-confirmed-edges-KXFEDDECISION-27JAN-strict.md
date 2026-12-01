# Trade-confirmed Kalshi ↔ Polymarket edges, KXFEDDECISION-27JAN buckets (last 60 days)

Generated 2026-12-01T23:49:57.359Z. Fees: Kalshi taker 0.07·p(1−p), Polymarket taker 0.01·p(1−p) per contract.

Mode: STRICT (Kalshi candle must exist in the trade's minute). "Ann. return" = net edge ÷ capital (both legs' premium + fees) × 365 ÷ days to settlement, i.e. holding to settlement with no early exit; contract-weighted.

| bucket | Poly trades | trades with net edge > 0 | contracts | $ net edge (sum) | max edge (¢) | median edge when > 0 (¢) | days with any | median ann. return | share of edge contracts ≥ 10% ann. |
|---|---|---|---|---|---|---|---|---|---|
| C26 | 1894 | 4 (0.2%) | 3506 | $7 | 0.22 | 0.22 | 2 | 1.1% | 0.0% |
| C25 | 2176 | 235 (10.8%) | 154206 | $429 | 0.78 | 0.37 | 20 | 1.1% | 0.0% |
| H0 | 3198 | 203 (6.3%) | 44403 | $535 | 4.11 | 1.07 | 18 | 4.0% | 23.7% |
| H25 | 2893 | 251 (8.7%) | 57782 | $696 | 5.43 | 1.28 | 23 | 0.4% | 26.8% |
| H26 | 1913 | 74 (3.9%) | 93327 | $523 | 1.36 | 0.65 | 18 | 2.5% | 0.0% |

Caveats: Kalshi quotes are 1-minute candle closes (edge must hold at both neighbouring closes); Kalshi displayed size at the ask is not known historically, so "contracts" is capped only by the Polymarket print. Every edge here was taken by someone — it shows the dislocation was real and takeable, not that it would be available to a new entrant at that size.
