# Convergence backtest — KXFEDDECISION-27JAN (θ = 0.00¢, max 1000 contracts/entry, <= 100000 concurrent positions, last 62 days)

Generated 2026-12-03T16:54:53.495Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 120 | 0 | 9265 | $33 | 0.37 | — | 2% |
| C25 | exit when P&L ≥ entry edge | 120 | 0 | 9265 | $33 | 0.37 | — | 2% |
| C25 | exit when P&L ≥ ½ entry edge | 120 | 0 | 9265 | $33 | 0.37 | — | 2% |
| C25 | exit when P&L ≥ 0 | 127 | 8 | 9265 | $33 | 0.37 | 582.6 | 2% |
| H0 | hold to settlement | 106 | 0 | 17658 | $278 | 1.17 | — | 7% |
| H0 | exit when P&L ≥ entry edge | 106 | 11 | 15848 | $278 | 1.19 | 95.8 | 9% |
| H0 | exit when P&L ≥ ½ entry edge | 114 | 37 | 15848 | $241 | 1.12 | 352.9 | 10% |
| H0 | exit when P&L ≥ 0 | 130 | 91 | 15848 | $165 | 0.30 | 352.8 | 10% |
| H25 | hold to settlement | 120 | 0 | 10449 | $223 | 1.99 | — | 10% |
| H25 | exit when P&L ≥ entry edge | 120 | 30 | 8927 | $223 | 3.07 | 554.3 | 13% |
| H25 | exit when P&L ≥ ½ entry edge | 134 | 82 | 8927 | $190 | 1.87 | 317.0 | 20% |
| H25 | exit when P&L ≥ 0 | 142 | 91 | 9027 | $138 | 0.95 | 285.7 | 17% |
| H26 | hold to settlement | 21 | 0 | 5493 | $46 | 0.92 | — | 4% |
| H26 | exit when P&L ≥ entry edge | 21 | 0 | 5493 | $46 | 0.92 | — | 4% |
| H26 | exit when P&L ≥ ½ entry edge | 28 | 8 | 5493 | $46 | 0.30 | 418.2 | 4% |
| H26 | exit when P&L ≥ 0 | 38 | 24 | 5493 | $36 | 0.30 | 418.2 | 4% |

Polymarket trades stored for these buckets in the window run from 2026-10-02T23:52:23.000Z to 2026-12-01T23:04:52.000Z; nothing outside that range is covered.

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fees are those in force at each trade (Polymarket's category rate before 2026-11-20T23:59:00.000Z, from the fee page archived 2026-11-03, and the market's live rate after; Kalshi 0.07·p(1−p) before cent rounding); capital needs funding on both venues simultaneously.
