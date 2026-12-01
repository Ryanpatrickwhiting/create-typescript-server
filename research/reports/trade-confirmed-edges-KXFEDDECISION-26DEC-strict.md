# Trade-confirmed Kalshi ↔ Polymarket edges, Dec 2026 FOMC buckets (last 60 days)

Generated 2026-12-01T22:55:39.440Z. Fees: Kalshi taker 0.07·p(1−p), Polymarket taker 0.01·p(1−p) per contract.

Mode: STRICT (Kalshi candle must exist in the trade's minute). "Ann. return" = net edge ÷ capital (both legs' premium + fees) × 365 ÷ days to settlement, i.e. holding to settlement with no early exit; contract-weighted.

| bucket | Poly trades | trades with net edge > 0 | contracts | $ net edge (sum) | max edge (¢) | median edge when > 0 (¢) | days with any | median ann. return | share of edge contracts ≥ 10% ann. |
|---|---|---|---|---|---|---|---|---|---|
| C26 | 9016 | 0 (0.0%) | 0 | $0 | 0.00 | — | 0 | — | — |
| C25 | 9776 | 96 (1.0%) | 38890 | $147 | 0.85 | 0.22 | 17 | 2.8% | 0.0% |
| H0 | 23318 | 5434 (23.3%) | 3095138 | $13130 | 2.52 | 0.57 | 44 | 7.0% | 39.7% |
| H25 | 21557 | 6078 (28.2%) | 1845698 | $12606 | 3.34 | 0.56 | 32 | 21.3% | 70.9% |
| H26 | 17591 | 4948 (28.1%) | 2111001 | $7567 | 2.00 | 0.55 | 43 | 8.2% | 48.0% |

Caveats: Kalshi quotes are 1-minute candle closes (edge must hold at both neighbouring closes); Kalshi displayed size at the ask is not known historically, so "contracts" is capped only by the Polymarket print. Every edge here was taken by someone — it shows the dislocation was real and takeable, not that it would be available to a new entrant at that size.
