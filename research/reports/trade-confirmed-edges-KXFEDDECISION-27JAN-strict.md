# Trade-confirmed Kalshi ↔ Polymarket edges, KXFEDDECISION-27JAN buckets (last 62 days)

Generated 2026-12-03T16:54:31.837Z. Fees are those in force at each trade: Kalshi taker multiplier × 0.07·p(1−p) per contract (before per-order cent rounding); Polymarket taker rate·p(1−p), with the category rate that applied before 2026-11-20T23:59:00.000Z and the market's live rate after (rates per bucket below the table).

Mode: STRICT (a Kalshi candle close within 60 s on each side of the trade). "Ann. return" = net edge ÷ capital (both legs' premium + fees) × 365 ÷ days to settlement, i.e. holding to settlement with no early exit; contract-weighted; trades within an hour of settlement are left out of the annualized columns.

| bucket | Poly trades | trades with net edge > 0 | contracts | $ net edge (sum) | max edge (¢) | median edge when > 0 (¢) | days with any | median ann. return | share of edge contracts ≥ 10% ann. |
|---|---|---|---|---|---|---|---|---|---|
| C26 | 1894 | 0 (0.0%) | 0 | $0 | 0.00 | — | 0 | — | — |
| C25 | 2176 | 120 (5.5%) | 35329 | $136 | 0.78 | 0.37 | 10 | 1.9% | 0.0% |
| H0 | 3198 | 106 (3.3%) | 17658 | $278 | 3.23 | 1.17 | 6 | 8.0% | 30.4% |
| H25 | 2893 | 120 (4.1%) | 18059 | $462 | 4.55 | 1.99 | 13 | 12.1% | 72.3% |
| H26 | 1913 | 23 (1.2%) | 7728 | $60 | 1.23 | 0.85 | 5 | 4.4% | 0.0% |

Polymarket trades stored for these buckets in the window run from 2026-10-02T23:52:23.000Z to 2026-12-01T23:04:52.000Z; nothing outside that range is covered.

Net edge > 0 before the Polymarket fee change: 158 of 7809 trades, 60248 contracts, $607. After it: 211 of 4265 trades, 18527 contracts, $330.

- C26: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 1819 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- C25: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 1781 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- H0: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 2250 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- H25: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 2083 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- H26: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 1713 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.

Caveats: Kalshi quotes are 1-minute candle closes (the edge must hold at both neighbouring closes; a quote move that reverses inside the minute is not seen). Kalshi displayed size at the quote is not known historically, so "contracts" and "$ net edge" are capped only by the Polymarket prints and are an upper bound on the Kalshi side. Every edge here was taken by someone on Polymarket: it shows the dislocation was real, not that it would be available to a new entrant at that size. Polymarket rates before 2026-11-20 come from the archived fee page of 2026-11-03.
