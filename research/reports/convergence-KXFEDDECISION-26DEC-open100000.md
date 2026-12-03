# Convergence backtest — KXFEDDECISION-26DEC (θ = 0.00¢, max 1000 contracts/entry, <= 100000 concurrent positions, last 62 days)

Generated 2026-12-03T16:54:42.436Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 22 | 0 | 9938 | $25 | 0.30 | — | 2% |
| C25 | exit when P&L ≥ entry edge | 22 | 0 | 9938 | $25 | 0.30 | — | 2% |
| C25 | exit when P&L ≥ ½ entry edge | 22 | 0 | 9938 | $25 | 0.30 | — | 2% |
| C25 | exit when P&L ≥ 0 | 22 | 0 | 9938 | $25 | 0.30 | — | 2% |
| H0 | hold to settlement | 4369 | 0 | 506823 | $2365 | 0.57 | — | 10% |
| H0 | exit when P&L ≥ entry edge | 4369 | 258 | 499856 | $2365 | 0.57 | 332.9 | 10% |
| H0 | exit when P&L ≥ ½ entry edge | 4491 | 723 | 499856 | $2173 | 0.55 | 211.8 | 10% |
| H0 | exit when P&L ≥ 0 | 4772 | 2017 | 499856 | $1398 | 0.27 | 24.8 | 9% |
| H25 | hold to settlement | 5227 | 0 | 490148 | $3186 | 0.56 | — | 17% |
| H25 | exit when P&L ≥ entry edge | 5227 | 107 | 482207 | $3187 | 0.56 | 171.4 | 19% |
| H25 | exit when P&L ≥ ½ entry edge | 5386 | 433 | 482207 | $3118 | 0.56 | 341.6 | 20% |
| H25 | exit when P&L ≥ 0 | 5473 | 815 | 482207 | $2477 | 0.56 | 199.1 | 19% |
| H26 | hold to settlement | 4103 | 0 | 416907 | $2073 | 0.55 | — | 14% |
| H26 | exit when P&L ≥ entry edge | 4103 | 218 | 395448 | $2082 | 0.55 | 429.9 | 16% |
| H26 | exit when P&L ≥ ½ entry edge | 4228 | 866 | 395973 | $1945 | 0.55 | 80.5 | 19% |
| H26 | exit when P&L ≥ 0 | 4289 | 947 | 397326 | $1815 | 0.55 | 80.5 | 20% |

Polymarket trades stored for these buckets in the window run from 2026-10-02T23:24:21.000Z to 2026-12-01T22:52:07.000Z; nothing outside that range is covered.

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fees are those in force at each trade (Polymarket's category rate before 2026-11-20T23:59:00.000Z, from the fee page archived 2026-11-03, and the market's live rate after; Kalshi 0.07·p(1−p) before cent rounding); capital needs funding on both venues simultaneously.
