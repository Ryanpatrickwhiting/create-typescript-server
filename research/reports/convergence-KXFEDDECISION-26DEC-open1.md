# Convergence backtest — KXFEDDECISION-26DEC (θ = 0.00¢, max 1000 contracts/entry, <= 1 concurrent positions, last 62 days)

Generated 2026-12-03T16:54:35.097Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 1 | 0 | 266 | $2 | 0.81 | — | 5% |
| C25 | exit when P&L ≥ entry edge | 1 | 0 | 266 | $2 | 0.81 | — | 5% |
| C25 | exit when P&L ≥ ½ entry edge | 1 | 0 | 266 | $2 | 0.81 | — | 5% |
| C25 | exit when P&L ≥ 0 | 1 | 0 | 266 | $2 | 0.81 | — | 5% |
| H0 | hold to settlement | 1 | 0 | 302 | $2 | 0.77 | — | 4% |
| H0 | exit when P&L ≥ entry edge | 22 | 21 | 4602 | $25 | 0.60 | 29.9 | 31% |
| H0 | exit when P&L ≥ ½ entry edge | 26 | 25 | 4635 | $21 | 0.54 | 29.7 | 29% |
| H0 | exit when P&L ≥ 0 | 39 | 38 | 5783 | $18 | 0.20 | 23.1 | 22% |
| H25 | hold to settlement | 1 | 0 | 49 | $0 | 0.02 | — | 0% |
| H25 | exit when P&L ≥ entry edge | 7 | 6 | 1849 | $4 | 0.11 | 210.8 | 7% |
| H25 | exit when P&L ≥ ½ entry edge | 9 | 8 | 2049 | $4 | 0.09 | 205.5 | 8% |
| H25 | exit when P&L ≥ 0 | 9 | 8 | 2049 | $4 | 0.09 | 205.5 | 8% |
| H26 | hold to settlement | 1 | 0 | 40 | $0 | 0.34 | — | 2% |
| H26 | exit when P&L ≥ entry edge | 34 | 33 | 4261 | $18 | 0.34 | 68.8 | 36% |
| H26 | exit when P&L ≥ ½ entry edge | 45 | 44 | 5706 | $16 | 0.25 | 47.7 | 34% |
| H26 | exit when P&L ≥ 0 | 40 | 39 | 4975 | $12 | 0.23 | 36.7 | 32% |

Polymarket trades stored for these buckets in the window run from 2026-10-02T23:24:21.000Z to 2026-12-01T22:52:07.000Z; nothing outside that range is covered.

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fees are those in force at each trade (Polymarket's category rate before 2026-11-20T23:59:00.000Z, from the fee page archived 2026-11-03, and the market's live rate after; Kalshi 0.07·p(1−p) before cent rounding); capital needs funding on both venues simultaneously.
