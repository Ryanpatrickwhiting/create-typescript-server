# Independent check scripts

These are the main agent's own re-computations of subagents' results, kept exactly as they were
run. They were written in a temporary folder, so paths to data are hard-coded
(`C:/Users/Ryanp/Projects/research-ideas-data/...`) and a few read a file from the current
directory. They are a record of how each result was checked, not maintained tools. All are read-only
and call public endpoints only.

| Script | Checks |
|---|---|
| `verify-codex.mjs`, `verify-gemini.mjs` | spot-checks of the two "untested ideas" reports against their sources (`reports/ideas-codex.md`, `ideas-gemini.md`) |
| `weather-crosscheck.mjs` | Test: weather readings against temperature markets (`reports/weather-lag.md`) |
| `gamelag-check.mjs` | Test: game results against playoff contracts (`reports/game-lag.md`) |
| `nowcast-handcheck.mjs` | Test: inflation nowcast against the CPI market (`reports/nowcast-lag.md`) |
| `mt-check.mjs`, `mt-check2.mjs`, `mt-check3.mjs` | Test M (`reports/maker-taker.md`) |
| `ms-check.mjs`, `ms-check2.mjs`, `ms-cells.mjs` | Test S; the two `ms-check` files differ only in which tape is re-downloaded (`reports/maker-scale.md`) |
| `testf-check.mjs`, `testf-fresh.mjs` | Test F: own implementation, and re-download of two markets (`reports/esports-favourites.md`) |
| `testp-check.mjs`, `testp-fresh.mjs` | Test P: own scorer, and re-download of one window (`reports/parlay-margin.md`) |
| `cb-funding-check.mjs` | that Coinbase's published funding can be rebuilt from public minute candles (Test C) |
| `testb-score.mjs`, `testb-score-offset.mjs` | Test B, first scorers; the final ones are `scripts/bitnomial-funding/score.mjs` and `offset.mjs` |
| `testn-shape.mjs` | shape of Test N's recorded sweeps; the check itself is `scripts/novig-kalshi/check-main.mjs` |
| `testk-handcheck.py` | Test K: independent totals for both structures (`reports/kalshi-perps-carry.md`) |
| `perps-exec-check.py` | Gemini's execution study of the gold perpetual: spread, depth and fill slippage recomputed from the raw order-book samples |
| `testw-score.py`, `testw-explore.py` | Test W: own scorer written before reading Codex's result, and the exploratory bucket comparison |
| `rule-reading-check.py`, `kalshi-event.py` | Rule-reading survey: recount, own ladder price check, and a live print of one event's rules and books |
| `first-principles-check.py` | recomputes three claims in `reports/first-principles-codex.md`: K3's futures-leg cash, the K2 clock gap, Test M's fill tallies |
| `edge-search-check.py` | recomputes every screen in the edge search from its saved bets (entry, fee, cash charge, net, later-period mean and t) and can re-fetch settlements from Kalshi (`--spot N`) |
| `edge-search-info-check.py` | recomputes each screen's information measure (weight fitted on earlier rows, later Brier gain with its paired standard error) and counts fit rows paid after the split |
| `e043-check.py` | rebuilds the declared E043 test (the opposite side of the volume-burst screen) from the raw one-minute candles: signal, eligibility, side, costs, halves and the t on daily sums |
| `edge-search-r4-check.py` | rebuilds the round-4 signals from the inputs stored beside them (E052, E058, E060, E062, E063, a seeded sample of E068) and the resting-order summaries |
| `edge-search-r5-check.py` | rebuilds round 5: the word-contract price-band table (E069), the group residuals (E071), the session-edge flags and residuals (E075) and the three metals position tables with their prices, fees and cash charge (E076 to E078) |

Checks for Test C and Test N live beside their tests: `scripts/funding-carry/check-main.mjs`,
`scripts/novig-kalshi/check-main.mjs`, `complement-spotcheck.mjs`, `diagnostic-both-tickers.mjs`.
