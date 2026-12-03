# Convergence backtest — KXFEDDECISION-26DEC (θ = 0.00¢, max 1000 contracts/entry, <= 20 concurrent positions, last 62 days)

Generated 2026-12-03T16:54:38.656Z. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.

| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |
|---|---|---|---|---|---|---|---|---|
| C26 | hold to settlement | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ ½ entry edge | 0 | 0 | 0 | $0 | — | — | — |
| C26 | exit when P&L ≥ 0 | 0 | 0 | 0 | $0 | — | — | — |
| C25 | hold to settlement | 20 | 0 | 8869 | $23 | 0.30 | — | 2% |
| C25 | exit when P&L ≥ entry edge | 20 | 0 | 8869 | $23 | 0.30 | — | 2% |
| C25 | exit when P&L ≥ ½ entry edge | 20 | 0 | 8869 | $23 | 0.30 | — | 2% |
| C25 | exit when P&L ≥ 0 | 20 | 0 | 8869 | $23 | 0.30 | — | 2% |
| H0 | hold to settlement | 20 | 0 | 2003 | $10 | 0.89 | — | 3% |
| H0 | exit when P&L ≥ entry edge | 98 | 78 | 9893 | $49 | 0.63 | 89.5 | 14% |
| H0 | exit when P&L ≥ ½ entry edge | 145 | 125 | 18504 | $49 | 0.30 | 211.8 | 8% |
| H0 | exit when P&L ≥ 0 | 195 | 175 | 22668 | $38 | 0.16 | 116.2 | 6% |
| H25 | hold to settlement | 20 | 0 | 5128 | $8 | 0.14 | — | 1% |
| H25 | exit when P&L ≥ entry edge | 110 | 107 | 9675 | $31 | 0.16 | 171.4 | 9% |
| H25 | exit when P&L ≥ ½ entry edge | 147 | 136 | 14947 | $35 | 0.16 | 171.4 | 9% |
| H25 | exit when P&L ≥ 0 | 163 | 163 | 15147 | $34 | 0.16 | 171.4 | 10% |
| H26 | hold to settlement | 20 | 0 | 3410 | $28 | 0.48 | — | 6% |
| H26 | exit when P&L ≥ entry edge | 158 | 146 | 19935 | $134 | 0.51 | 244.8 | 24% |
| H26 | exit when P&L ≥ ½ entry edge | 226 | 225 | 29062 | $159 | 0.34 | 107.8 | 40% |
| H26 | exit when P&L ≥ 0 | 288 | 287 | 34043 | $100 | 0.19 | 51.9 | 27% |

Polymarket trades stored for these buckets in the window run from 2026-10-02T23:24:21.000Z to 2026-12-01T22:52:07.000Z; nothing outside that range is covered.

Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fees are those in force at each trade (Polymarket's category rate before 2026-11-20T23:59:00.000Z, from the fee page archived 2026-11-03, and the market's live rate after; Kalshi 0.07·p(1−p) before cent rounding); capital needs funding on both venues simultaneously.
