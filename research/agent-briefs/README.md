# Briefs given to Codex and Gemini

The text each subagent was started with, unedited except for one line in `brief-ideas-common.md`
that named where key files sit on the research PC. `brief-*.md` are the first round (December 3
to 7); `prompt-*.txt` are the later tests. Each brief names the agent's own directories, its request
cap and its acceptance criteria. The agent's report is in `reports/`, and its raw console output is
in `.holding/` at the repo root (untracked, on the research PC only).

| Brief | Agent | Result |
|---|---|---|
| `brief-B-watch.md` | Codex | `reports/watch.md` |
| `brief-C-dominance.md` | Codex | `reports/dominance.md` |
| `brief-D-convergence.md` | Codex | `reports/convergence-book.md` |
| `brief-E-catalog.md` | Gemini | `reports/catalog-candidates.md` |
| `brief-F-access.md` | Gemini | `reports/access.md` |
| `brief-G-review.md` | Gemini | `reports/review-engine-fees.md` |
| `brief-I-ideas-codex.md`, `brief-J-ideas-gemini.md`, `brief-ideas-common.md` | both | `reports/ideas-codex.md`, `ideas-gemini.md` |
| `brief-K-venues-codex.md`, `brief-L-venues-gemini.md`, `brief-venues-common.md` | both | `reports/venues-codex.md`, `venues-gemini.md` |
| `brief-M-congress-codex.md`, `brief-N-congress-gemini.md`, `brief-congress-common.md` | both | `reports/congress-codex.md`, `congress-gemini.md` |
| `prompt-codex-review-lip.txt`, `prompt-codex-review-l5.txt` | Codex | `reports/review-liquidity-rewards.md`, `review-liquidity-rewards-portfolio.md` |
| `prompt-codex-makertaker.txt` | Codex | Test M, `reports/maker-taker.md` |
| `prompt-codex-sportsmaker.txt` | Codex | Test M2, `reports/sports-maker-feasibility.md` |
| `prompt-codex-gemrewards.txt` | Codex | Test G recorder and scorer, `reports/gemini-rewards-feasibility.md` |
| `prompt-codex-parlay.txt`, `prompt-codex-parlay-test.txt` | Codex | Test P, `reports/parlay-feasibility.md`, `parlay-margin.md` |
| `prompt-codex-futures.txt` | Codex | `reports/futures-angles.md` (stopped at Codex's usage limit) |
| `prompt-gemini-makerscale.txt` | Gemini | Test S, `reports/maker-scale.md` |
| `prompt-gemini-esportsfav.txt` | Gemini | Test F, `reports/esports-favourites.md` |
| `prompt-gemini-incentives.txt` | Gemini | `reports/maker-incentives-survey.md` |
| `prompt-gemini-beyond.txt` | Gemini | `reports/markets-beyond-gemini.md` |
| `prompt-gemini-futures.txt` | Gemini | `reports/futures-angles-gemini.md` |
| `prompt-gemini-fundingcarry.txt` | Gemini | Test C, `reports/funding-carry.md` |
| `prompt-gemini-novig.txt` | Gemini | Test N pilot, `reports/novig-kalshi-pilot.md` |
| `prompt-codex-readback.txt` | Codex | cold read-back of `AGENTS.md` and the ledger (its findings were fixed in commit 4de061b) |
| `prompt-gemini-promos.txt` | Gemini | `reports/promotions-survey-gemini.md` |
| `prompt-codex-weather-feas.txt` | Codex | `reports/weather-forecast-feasibility.md` |
| `prompt-codex-weather-test.txt` | Codex | Test W, `reports/weather-forecast-test-codex.md` |
| `prompt-gemini-perps-exec.txt` | Gemini | `reports/kalshi-perps-execution-gemini.md` (execution facts for Test K3) |
| `prompt-codex-rule-reading.txt` | Codex | `reports/rule-reading-codex.md` (survey of rule text against titles and prices) |
| `prompt-codex-first-principles.txt` | Codex (gpt-6.3-astra, extra-high effort) | `reports/first-principles-codex.md` (a cold first-principles review of the whole project and new ideas) |
| `prompt-codex-edge-search.txt` | Codex (gpt-6.3-astra, extra-high effort), run in rounds | `reports/edge-register.md` and `reports/edge-search-codex.md` (search for repeatable edges from joining public sources; sign-up offers excluded) |
