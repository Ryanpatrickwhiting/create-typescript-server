# Convergence backtest — KXFEDDECISION-27JAN (θ = 0.00¢, max 1000 contracts/entry, <= 100000 concurrent positions, last 60 days)

Generated 2026-12-01T23:50:07.781Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 121 | 0 | 9415 | $35 | 0.37 | — | 2% |
| C25 | exit when P&L ≥ entry edge | 121 | 0 | 9415 | $35 | 0.37 | — | 2% |
| C25 | exit when P&L ≥ ½ entry edge | 121 | 0 | 9415 | $35 | 0.37 | — | 2% |
| C25 | exit when P&L ≥ 0 | 130 | 11 | 9415 | $33 | 0.37 | 473.0 | 2% |
| H0 | hold to settlement | 121 | 0 | 19137 | $380 | 2.06 | — | 9% |
| H0 | exit when P&L ≥ entry edge | 121 | 89 | 16058 | $387 | 2.09 | 352.8 | 24% |
| H0 | exit when P&L ≥ ½ entry edge | 141 | 115 | 16058 | $304 | 1.27 | 352.8 | 24% |
| H0 | exit when P&L ≥ 0 | 193 | 169 | 16297 | $216 | 0.72 | 359.1 | 19% |
| H25 | hold to settlement | 142 | 0 | 15465 | $295 | 2.61 | — | 9% |
| H25 | exit when P&L ≥ entry edge | 142 | 59 | 9893 | $295 | 3.07 | 367.1 | 26% |
| H25 | exit when P&L ≥ ½ entry edge | 162 | 138 | 12157 | $313 | 2.30 | 245.3 | 44% |
| H25 | exit when P&L ≥ 0 | 193 | 169 | 13317 | $266 | 1.72 | 199.1 | 48% |
| H26 | hold to settlement | 21 | 0 | 5493 | $48 | 0.95 | — | 4% |
| H26 | exit when P&L ≥ entry edge | 21 | 0 | 5493 | $48 | 0.95 | — | 4% |
| H26 | exit when P&L ≥ ½ entry edge | 28 | 8 | 5493 | $48 | 0.32 | 418.2 | 4% |
| H26 | exit when P&L ≥ 0 | 34 | 24 | 5493 | $12 | 0.17 | 417.7 | 3% |

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fee schedules are today's (Polymarket's economics-market fee started 2026-11-20 — earlier trades were cheaper, so this is conservative); capital needs funding on both venues simultaneously.
