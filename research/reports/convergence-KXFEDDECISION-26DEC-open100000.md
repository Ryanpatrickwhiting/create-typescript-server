# Convergence backtest — KXFEDDECISION-26DEC (θ = 0.00¢, max 1000 contracts/entry, <= 100000 concurrent positions, last 60 days)

Generated 2026-12-01T23:47:23.992Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 35 | 0 | 10509 | $28 | 0.22 | — | 2% |
| C25 | exit when P&L ≥ entry edge | 35 | 0 | 10509 | $28 | 0.22 | — | 2% |
| C25 | exit when P&L ≥ ½ entry edge | 35 | 0 | 10509 | $28 | 0.22 | — | 2% |
| C25 | exit when P&L ≥ 0 | 35 | 0 | 10509 | $28 | 0.22 | — | 2% |
| H0 | hold to settlement | 4555 | 0 | 566604 | $2789 | 0.57 | — | 10% |
| H0 | exit when P&L ≥ entry edge | 4555 | 357 | 554785 | $2792 | 0.57 | 212.8 | 11% |
| H0 | exit when P&L ≥ ½ entry edge | 4763 | 1203 | 556738 | $2503 | 0.57 | 28.9 | 11% |
| H0 | exit when P&L ≥ 0 | 5084 | 2458 | 558347 | $1613 | 0.39 | 31.2 | 10% |
| H25 | hold to settlement | 5392 | 0 | 518792 | $3676 | 0.56 | — | 17% |
| H25 | exit when P&L ≥ entry edge | 5392 | 281 | 499241 | $3716 | 0.56 | 51.8 | 23% |
| H25 | exit when P&L ≥ ½ entry edge | 5558 | 585 | 500332 | $3632 | 0.56 | 188.4 | 24% |
| H25 | exit when P&L ≥ 0 | 5651 | 1127 | 502485 | $2953 | 0.56 | 55.0 | 27% |
| H26 | hold to settlement | 4199 | 0 | 441529 | $2220 | 0.55 | — | 13% |
| H26 | exit when P&L ≥ entry edge | 4199 | 327 | 410959 | $2245 | 0.57 | 305.2 | 18% |
| H26 | exit when P&L ≥ ½ entry edge | 4330 | 1094 | 410959 | $2073 | 0.55 | 65.4 | 22% |
| H26 | exit when P&L ≥ 0 | 4386 | 1204 | 412307 | $1902 | 0.55 | 51.9 | 22% |

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fee schedules are today's (Polymarket's economics-market fee started 2026-11-20 — earlier trades were cheaper, so this is conservative); capital needs funding on both venues simultaneously.
