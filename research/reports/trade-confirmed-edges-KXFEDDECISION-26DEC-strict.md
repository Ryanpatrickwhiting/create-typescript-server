# Trade-confirmed Kalshi ↔ Polymarket edges, KXFEDDECISION-26DEC buckets (last 62 days)

Generated 2026-12-03T16:54:28.113Z. Fees are those in force at each trade: Kalshi taker multiplier × 0.07·p(1−p) per contract (before per-order cent rounding); Polymarket taker rate·p(1−p), with the category rate that applied before 2026-11-20T23:59:00.000Z and the market's live rate after (rates per bucket below the table).

Mode: STRICT (a Kalshi candle close within 60 s on each side of the trade). "Ann. return" = net edge ÷ capital (both legs' premium + fees) × 365 ÷ days to settlement, i.e. holding to settlement with no early exit; contract-weighted; trades within an hour of settlement are left out of the annualized columns.

| bucket | Poly trades | trades with net edge > 0 | contracts | $ net edge (sum) | max edge (¢) | median edge when > 0 (¢) | days with any | median ann. return | share of edge contracts ≥ 10% ann. |
|---|---|---|---|---|---|---|---|---|---|
| C26 | 9016 | 0 (0.0%) | 0 | $0 | 0.00 | — | 0 | — | — |
| C25 | 9776 | 24 (0.2%) | 12625 | $31 | 0.81 | 0.30 | 9 | 2.6% | 0.0% |
| H0 | 23318 | 4376 (18.8%) | 2012857 | $8944 | 2.00 | 0.57 | 28 | 11.0% | 51.8% |
| H25 | 21557 | 5235 (24.3%) | 1444653 | $9377 | 1.30 | 0.56 | 19 | 20.8% | 72.0% |
| H26 | 17591 | 4105 (23.3%) | 1203233 | $4786 | 1.73 | 0.55 | 27 | 14.0% | 60.1% |

Polymarket trades stored for these buckets in the window run from 2026-10-02T23:24:21.000Z to 2026-12-01T22:52:07.000Z; nothing outside that range is covered.

Net edge > 0 before the Polymarket fee change: 2203 of 43188 trades, 1327278 contracts, $4906. After it: 11537 of 38070 trades, 3346090 contracts, $18232.

- C26: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 8992 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- C25: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 9290 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- H0: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 9638 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- H25: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 10121 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.
- H26: Polymarket rate 0.05 before the change, 0.01 now (feeType economics_fees); Kalshi quadratic_with_maker_fees × 1; trades skipped: 7466 without a fresh enough Kalshi quote, 0 at or after settlement, 0 in a direction the pair marks unsafe; 0 counted trades within an hour of settlement left out of the annualized columns.

Caveats: Kalshi quotes are 1-minute candle closes (the edge must hold at both neighbouring closes; a quote move that reverses inside the minute is not seen). Kalshi displayed size at the quote is not known historically, so "contracts" and "$ net edge" are capped only by the Polymarket prints and are an upper bound on the Kalshi side. Every edge here was taken by someone on Polymarket: it shows the dislocation was real, not that it would be available to a new entrant at that size. Polymarket rates before 2026-11-20 come from the archived fee page of 2026-11-03.
