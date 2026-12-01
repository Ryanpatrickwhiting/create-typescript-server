# Convergence backtest — KXFEDDECISION-26DEC (θ = 0.00¢, max 1000 contracts/entry, <= 20 concurrent positions, last 60 days)

Generated 2026-12-01T23:47:22.543Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 20 | 0 | 4032 | $9 | 0.02 | — | 2% |
| C25 | exit when P&L ≥ entry edge | 20 | 0 | 4032 | $9 | 0.02 | — | 2% |
| C25 | exit when P&L ≥ ½ entry edge | 20 | 0 | 4032 | $9 | 0.02 | — | 2% |
| C25 | exit when P&L ≥ 0 | 20 | 0 | 4032 | $9 | 0.02 | — | 2% |
| H0 | hold to settlement | 20 | 0 | 2384 | $23 | 0.59 | — | 6% |
| H0 | exit when P&L ≥ entry edge | 133 | 113 | 16225 | $114 | 0.52 | 119.8 | 22% |
| H0 | exit when P&L ≥ ½ entry edge | 268 | 248 | 30967 | $156 | 0.52 | 89.4 | 21% |
| H0 | exit when P&L ≥ 0 | 338 | 318 | 32625 | $111 | 0.29 | 52.1 | 19% |
| H25 | hold to settlement | 20 | 0 | 4896 | $34 | 0.71 | — | 4% |
| H25 | exit when P&L ≥ entry edge | 238 | 229 | 30487 | $377 | 1.32 | 50.3 | 98% |
| H25 | exit when P&L ≥ ½ entry edge | 265 | 258 | 33144 | $359 | 1.07 | 39.6 | 98% |
| H25 | exit when P&L ≥ 0 | 381 | 374 | 37205 | $237 | 0.33 | 90.5 | 78% |
| H26 | hold to settlement | 20 | 0 | 3421 | $16 | 0.44 | — | 3% |
| H26 | exit when P&L ≥ entry edge | 220 | 200 | 32323 | $213 | 0.53 | 149.5 | 42% |
| H26 | exit when P&L ≥ ½ entry edge | 254 | 246 | 38553 | $214 | 0.46 | 43.6 | 50% |
| H26 | exit when P&L ≥ 0 | 343 | 343 | 45628 | $131 | 0.21 | 36.7 | 32% |

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fee schedules are today's (Polymarket's economics-market fee started 2026-11-20 — earlier trades were cheaper, so this is conservative); capital needs funding on both venues simultaneously.
