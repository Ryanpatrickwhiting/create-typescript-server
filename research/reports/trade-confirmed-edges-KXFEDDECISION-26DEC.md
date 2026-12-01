# Trade-confirmed Kalshi ↔ Polymarket edges, Dec 2026 FOMC buckets (last 60 days)

Generated 2026-12-01T22:55:38.076Z. Fees: Kalshi taker 0.07·p(1−p), Polymarket taker 0.01·p(1−p) per contract.

Mode: as-of (Kalshi quote forward-filled). "Ann. return" = net edge ÷ capital (both legs' premium + fees) × 365 ÷ days to settlement, i.e. holding to settlement with no early exit; contract-weighted.

| bucket | Poly trades | trades with net edge > 0 | contracts | $ net edge (sum) | max edge (¢) | median edge when > 0 (¢) | days with any | median ann. return | share of edge contracts ≥ 10% ann. |
|---|---|---|---|---|---|---|---|---|---|
| C26 | 9016 | 0 (0.0%) | 0 | $0 | 0.00 | — | 0 | — | — |
| C25 | 9776 | 466 (4.8%) | 269779 | $657 | 0.95 | 0.22 | 27 | 1.7% | 0.0% |
| H0 | 23318 | 6181 (26.5%) | 3636884 | $14777 | 2.56 | 0.57 | 48 | 6.2% | 36.4% |
| H25 | 21557 | 6928 (32.1%) | 2009953 | $13373 | 3.34 | 0.56 | 33 | 21.0% | 67.8% |
| H26 | 17591 | 5582 (31.7%) | 2545023 | $9344 | 2.04 | 0.55 | 47 | 7.6% | 45.7% |

Caveats: Kalshi quotes are 1-minute candle closes (edge must hold at both neighbouring closes); Kalshi displayed size at the ask is not known historically, so "contracts" is capped only by the Polymarket print. Every edge here was taken by someone — it shows the dislocation was real and takeable, not that it would be available to a new entrant at that size.
