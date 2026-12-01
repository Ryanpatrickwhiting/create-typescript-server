# Is "ZT leads Kalshi" tradable? (Dec-2026 FOMC contracts, last 60 days)

Generated 2026-12-01T23:48:07.373Z. Signal = 5-min ZT=F log return vs trailing 5-day σ (no look-ahead). Entry 1 min after the signal at Kalshi ask, exit at bid h min later, Kalshi taker fee both ways. Non-overlapping per contract. "Control" = same round trip at every eligible 5-min bar regardless of signal. Split = first vs second half of the window (by time).

| contract | k (σ) | h (min) | trades | mean P&L/contract (¢) | t-stat | hit rate | mean gross move in our favour (¢) | control mean P&L (¢) | 1st half mean (¢) | 2nd half mean (¢) |
|---|---|---|---|---|---|---|---|---|---|---|
| Hike 25bp | 2 | 5 | 509 | -3.38 | -66.23 | 0% | 0.02 | -3.35 | -3.99 | -2.58 |
| Hike 25bp | 2 | 15 | 383 | -3.41 | -54.41 | 0% | -0.01 | -3.36 | -4.04 | -2.61 |
| Hike 25bp | 2 | 30 | 299 | -3.36 | -44.79 | 1% | 0.02 | -3.34 | -4.00 | -2.55 |
| Hike 25bp | 2 | 60 | 232 | -3.41 | -33.63 | 1% | -0.01 | -3.33 | -4.13 | -2.51 |
| Hike 25bp | 3 | 5 | 155 | -3.37 | -38.50 | 0% | 0.03 | -3.35 | -3.84 | -2.81 |
| Hike 25bp | 3 | 15 | 119 | -3.26 | -26.96 | 2% | 0.11 | -3.36 | -3.76 | -2.72 |
| Hike 25bp | 3 | 30 | 104 | -3.08 | -25.09 | 2% | 0.22 | -3.34 | -3.64 | -2.52 |
| Hike 25bp | 3 | 60 | 93 | -3.07 | -15.96 | 4% | 0.29 | -3.33 | -3.85 | -2.30 |
| Hike 25bp | 4 | 5 | 64 | -3.19 | -23.23 | 0% | 0.14 | -3.35 | -3.63 | -2.58 |
| Hike 25bp | 4 | 15 | 56 | -2.95 | -14.80 | 4% | 0.37 | -3.36 | -3.63 | -2.17 |
| Hike 25bp | 4 | 30 | 50 | -2.73 | -13.35 | 4% | 0.51 | -3.34 | -3.38 | -2.08 |
| Hike 25bp | 4 | 60 | 48 | -2.61 | -8.94 | 6% | 0.70 | -3.33 | -3.31 | -1.91 |
| Fed maintains | 2 | 5 | 509 | -3.14 | -52.85 | 0% | 0.05 | -3.07 | -3.88 | -2.16 |
| Fed maintains | 2 | 15 | 383 | -3.10 | -44.92 | 0% | 0.08 | -3.07 | -3.85 | -2.15 |
| Fed maintains | 2 | 30 | 299 | -3.10 | -35.60 | 1% | 0.09 | -3.05 | -3.89 | -2.11 |
| Fed maintains | 2 | 60 | 232 | -3.15 | -28.72 | 1% | 0.04 | -3.04 | -3.99 | -2.10 |
| Fed maintains | 3 | 5 | 155 | -3.14 | -28.95 | 1% | 0.03 | -3.07 | -3.75 | -2.39 |
| Fed maintains | 3 | 15 | 119 | -3.09 | -20.62 | 1% | 0.09 | -3.07 | -3.77 | -2.36 |
| Fed maintains | 3 | 30 | 104 | -2.85 | -18.70 | 5% | 0.28 | -3.05 | -3.63 | -2.06 |
| Fed maintains | 3 | 60 | 93 | -2.75 | -14.37 | 4% | 0.39 | -3.04 | -3.69 | -1.84 |
| Fed maintains | 4 | 5 | 64 | -2.86 | -18.10 | 2% | 0.09 | -3.07 | -3.60 | -1.84 |
| Fed maintains | 4 | 15 | 56 | -2.58 | -12.97 | 2% | 0.29 | -3.07 | -3.50 | -1.52 |
| Fed maintains | 4 | 30 | 50 | -2.25 | -11.09 | 8% | 0.55 | -3.05 | -3.15 | -1.36 |
| Fed maintains | 4 | 60 | 48 | -2.22 | -8.07 | 6% | 0.66 | -3.04 | -3.29 | -1.15 |

A tradable signal needs a mean P&L clearly > 0 with |t| ≳ 2 in both halves. The gross-move column shows whether the predicted direction is right before costs: Kalshi's 1¢ tick means the round-trip spread is ≥ 1¢, plus 2 × 0.07·p(1−p) in fees.
