# Convergence backtest — KXFEDDECISION-26DEC (θ = 0.00¢, max 1000 contracts/entry, <= 1 concurrent positions, last 60 days)

Generated 2026-12-01T23:47:21.049Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 1 | 0 | 266 | $2 | 0.85 | — | 5% |
| C25 | exit when P&L ≥ entry edge | 1 | 0 | 266 | $2 | 0.85 | — | 5% |
| C25 | exit when P&L ≥ ½ entry edge | 1 | 0 | 266 | $2 | 0.85 | — | 5% |
| C25 | exit when P&L ≥ 0 | 1 | 0 | 266 | $2 | 0.85 | — | 5% |
| H0 | hold to settlement | 1 | 0 | 43 | $0 | 0.51 | — | 3% |
| H0 | exit when P&L ≥ entry edge | 20 | 19 | 1984 | $9 | 0.46 | 32.2 | 19% |
| H0 | exit when P&L ≥ ½ entry edge | 30 | 29 | 2870 | $13 | 0.36 | 43.2 | 28% |
| H0 | exit when P&L ≥ 0 | 41 | 40 | 3758 | $12 | 0.19 | 28.4 | 24% |
| H25 | hold to settlement | 1 | 0 | 110 | $0 | 0.40 | — | 2% |
| H25 | exit when P&L ≥ entry edge | 34 | 33 | 4403 | $55 | 1.30 | 91.4 | 103% |
| H25 | exit when P&L ≥ ½ entry edge | 35 | 34 | 4237 | $50 | 1.04 | 91.4 | 95% |
| H25 | exit when P&L ≥ 0 | 45 | 44 | 5823 | $43 | 0.39 | 22.8 | 71% |
| H26 | hold to settlement | 1 | 0 | 40 | $0 | 0.44 | — | 3% |
| H26 | exit when P&L ≥ entry edge | 37 | 36 | 6736 | $35 | 0.55 | 113.7 | 38% |
| H26 | exit when P&L ≥ ½ entry edge | 31 | 31 | 4987 | $21 | 0.51 | 68.8 | 27% |
| H26 | exit when P&L ≥ 0 | 41 | 41 | 5376 | $15 | 0.20 | 36.7 | 22% |

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fee schedules are today's (Polymarket's economics-market fee started 2026-11-20 — earlier trades were cheaper, so this is conservative); capital needs funding on both venues simultaneously.
