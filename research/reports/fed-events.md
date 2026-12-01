# Event study — macro releases vs Dec-2026 FOMC pricing

Generated 2026-12-01T22:57:06.446Z. Events from the Kalshi-derived calendar (releases at 08:30 ET). Window −30/+60 min. "t50" = minutes after the release until the series first covers 50% of its move over the window (negative ⇒ moved before the release). ZT=F returns are sign-flipped (×−1) so that "hawkish" is positive for all series.

## 1m grid — 7 releases with fresh ZT quotes (CLAIMS, NFP, CPI, PPI, CLAIMS+PCE)

| release | time (UTC) | Kalshi move (bp) | t50 | Poly move (bp) | t50 | ZT move (−log px ×1e4) | t50 |
|---|---|---|---|---|---|---|---|
| CLAIMS | 2026-11-05T13:30 | -0.21 | -19 | 0.00 | — | 3.8 | -16 |
| NFP | 2026-11-06T13:30 | 1.76 | 1 | 1.97 | 2 | 4.6 | 1 |
| CPI | 2026-11-10T13:30 | 2.46 | 1 | 3.22 | 3 | 15.3 | 1 |
| CLAIMS | 2026-11-12T13:30 | -0.98 | 33 | -0.95 | 33 | 5.7 | -21 |
| PPI | 2026-11-13T13:30 | -0.72 | 2 | -0.53 | 4 | 0.4 | 53 |
| CLAIMS | 2026-11-19T13:30 | 0.24 | -27 | 0.07 | -23 | -1.2 | -11 |
| CLAIMS+PCE | 2026-11-25T13:30 | 0.20 | -4 | 0.64 | 4 | -0.4 | -9 |

## 5m grid — 12 releases with fresh ZT quotes (CLAIMS, CPI, CLAIMS+PPI, CLAIMS+GDP+PCE, NFP, PPI, CLAIMS+PCE)

| release | time (UTC) | Kalshi move (bp) | t50 | Poly move (bp) | t50 | ZT move (−log px ×1e4) | t50 |
|---|---|---|---|---|---|---|---|
| CLAIMS | 2026-10-08T12:30 | 0.32 | 45 | 0.00 | — | -1.5 | -20 |
| CPI | 2026-10-14T12:30 | 1.26 | 5 | 0.73 | 5 | 25.0 | 5 |
| CLAIMS+PPI | 2026-10-15T12:30 | 0.00 | — | 0.15 | 5 | -7.3 | 30 |
| CLAIMS | 2026-10-22T12:30 | 0.00 | — | 0.04 | — | -1.5 | -5 |
| CLAIMS+GDP+PCE | 2026-10-29T12:30 | -0.24 | 10 | -0.11 | -15 | -3.8 | 10 |
| CLAIMS | 2026-11-05T13:30 | -0.21 | -15 | 0.00 | — | 3.8 | -15 |
| NFP | 2026-11-06T13:30 | 1.76 | 5 | 1.97 | 5 | 4.6 | 5 |
| CPI | 2026-11-10T13:30 | 2.46 | 5 | 3.22 | 5 | 15.3 | 5 |
| CLAIMS | 2026-11-12T13:30 | -0.98 | 35 | -0.95 | 35 | 5.7 | -20 |
| PPI | 2026-11-13T13:30 | -0.72 | 5 | -0.53 | 5 | 0.4 | 60 |
| CLAIMS | 2026-11-19T13:30 | 0.24 | -25 | 0.07 | -20 | -1.2 | 5 |
| CLAIMS+PCE | 2026-11-25T13:30 | 0.20 | 0 | 0.64 | 5 | -0.4 | 5 |

## Who moves first? (paired t50 differences; Holm across 6 comparisons)

| grid | a vs b | events | a first | b first | ties | median (t_a − t_b) min | sign p | Wilcoxon p | Holm p |
|---|---|---|---|---|---|---|---|---|---|
| 1m | kalshi vs polymarket | 6 | 5 | 0 | 1 | -2.0 | 0.063 | 0.063 | 0.375 |
| 1m | kalshi vs zt | 7 | 3 | 2 | 2 | 0.0 | 1.000 | 1.000 | 1.000 |
| 1m | polymarket vs zt | 6 | 2 | 4 | 0 | 1.5 | 0.688 | 0.688 | 1.000 |
| 5m | kalshi vs polymarket | 8 | 2 | 1 | 5 | 0.0 | 1.000 | 1.000 | 1.000 |
| 5m | kalshi vs zt | 10 | 3 | 2 | 5 | 0.0 | 1.000 | 0.875 | 1.000 |
| 5m | polymarket vs zt | 9 | 4 | 1 | 4 | 0.0 | 0.375 | 0.563 | 1.000 |
