# Prediction-market research: start here

This file is the entry point for any coding agent (Codex, Gemini, Claude) working in `research/`.
It says what the project is, the rules that bind every agent, and where every result, script and
data file lives. The list of every test run so far, with its verdict, is
[`reports/TEST-LEDGER.md`](reports/TEST-LEDGER.md). Read that before proposing a test.

## What this is

Read-only research into arbitrage and other inefficiencies between Kalshi, Polymarket (the
international exchange and the separate US exchange, "Polymarket US"), other event and futures
venues, and lead-lag against traditional markets. The owner wants to know whether anything here
could make money for a small account, and wants negative results reported plainly.

Status on 2026-12-10: **no strategy has passed on fresh, independent data.** Four forward tests of venue
reward programs are still recording (see "Open items").

## Rules for every agent

1. Read-only. Never place orders, never authenticate to a trading API, never move money, never
   create accounts or accept terms. Public unauthenticated endpoints only, with the user-agent
   `research-readonly/1.0`. Do not read key files anywhere on the machine.
   Exception, for the main agent only and with the owner's say each time: registering for free public-data API keys.
   On 2026-12-11 keys were requested from the Energy Information Administration and api.data.gov (which covers
   congress.gov). Keys are never written into the repository; scripts read them from the environment variables
   `EIA_API_KEY` and `DATA_GOV_API_KEY` and must run without them. A subagent never registers for anything.
   Second exception, also for the main agent only: sec.gov. The SEC asks automated readers to name a contact in the User-Agent, and on
   2026-12-12 the owner approved sending theirs. `scripts/edgar/fetch-earnings.py` reads it from the user environment variable
   `SEC_CONTACT_EMAIL`, which the owner sets by hand, sends it only to www.sec.gov and data.sec.gov, and never prints, logs or stores it.
   Subagents do not request sec.gov and are never given the address; they read what the fetcher saved under
   `research-ideas-data\edge-search\inputs\edgar\`.
2. Never fabricate or simulate data. If a source fails, say so and skip it.
3. No secrets in files or commits. The GitHub repository is public.
4. Work on branch `claude/kalshi-arbitrage-prediction-8tdl52`. No pull request unless the owner asks.
   A subagent does not run git commands that change state (no add, commit, checkout, stash, reset);
   the main agent commits.
5. Only the collector writes `data/research.db`. Everything else opens it read-only, or works on a
   copy (`VACUUM INTO` a second file and point `RESEARCH_DB` at it). `scripts/confirm-gaps.ts --fetch`
   and `npm run arb -- --db` write to the database they are given: give them a copy.
6. A subagent's result is a claim to check. Before relying on one, the main agent reads the diff,
   runs `npm run typecheck` and `npm test`, and re-computes the headline numbers with separate code.
7. Alert thresholds: net at least $20 and at least 15% annualized. They trigger a report to the
   owner. Nothing is ever traded.
8. No automated requests to Bitnomial (website, REST or WebSocket): its terms list automated collection and strategy
   development among prohibited uses (noticed 2026-12-11; Tests B and K2 predate this).
9. Do not stop or disturb the scheduled recorders, or processes belonging to other projects on
   this machine. Keep at least 10 GB free on C:.

## How a test is run

1. **Say who pays, and how much.** State who would be on the other side of the profit and the most
   the idea could plausibly earn a month for a small account. If that is trivial, stop.
2. **Pre-declare.** Write the hypothesis, data, sample, scoring rule, fees and pass bar into
   [`reports/predeclared-2026-12-08-makers.md`](reports/predeclared-2026-12-08-makers.md) (new tests
   are appended as new sections) and commit it **before** pulling outcome data.
3. **Fetch and score** with scripts under `scripts/<test>/` and pure, tested functions under
   `src/<test>/`. Raw downloads go outside the repo (see "Data").
4. **Check independently.** The main agent writes its own scorer before reading the agent's result.
5. **Report** in `reports/<test>.md`, add a bullet to `reports/SLICE1-SUMMARY.md` and a row to
   `reports/TEST-LEDGER.md`. Anything noticed after the data was seen is labelled exploratory and
   tested on data pulled later.

Fees: Kalshi's taker fee is `0.07·p·(1−p)` per contract, rounded up to the cent per order; the
others are in `src/venues/fees.ts`. Each test's declaration says exactly how it applied fees and
governs for that test (Test P, for example, used the unrounded fee).

## Commands (run from `research/`)

```bash
npm ci
npm run typecheck          # tsc --noEmit over src/**; scripts/ are not typechecked
npm test                   # node:test over src/**/*.test.ts; 367 tests pass after edge-search round 5
node --import tsx --test src/<dir>/*.test.ts     # one area
npm run arb -- --live      # one live pass over the pair catalog
RESEARCH_DB=<copy> npm run arb -- --db --skew 5000   # replay stored books (writes arb_observations in that file)
npm run watch              # alert-only watcher
```

Node 24, TypeScript run through `tsx`, SQLite through `node:sqlite`. Imports end in `.js`.

## Where things are

| Path | What |
|---|---|
| `reports/TEST-LEDGER.md` | every test, its verdict, its report, code and data |
| `reports/SLICE1-SUMMARY.md` | the running write-up, in date order |
| `reports/predeclared-2026-12-08-makers.md` | rules of every pre-declared test, committed before its data |
| `reports/*.md` | one report per study; agents' own reports end in `-codex.md` or `-gemini.md` |
| `src/collector.ts`, `src/venues/`, `src/pairs/` | the order-book collector, venue clients and fees, the audited pair catalog |
| `src/arb/` | fee-aware depth-walking engine, scan, watcher, dominance and convergence evaluators |
| `src/<test>/` | pure functions and unit tests for each test |
| `scripts/<test>/` | fetchers, recorders and scorers for each test |
| `scripts/checks/` | the main agent's independent check scripts, as run (see its README) |
| `agent-briefs/` | the briefs and prompts given to Codex and Gemini for each delegated task |
| `HANDOFF.md` | the move from the cloud session to this PC on 2026-12-03 (historical) |

## Data (on this PC; none of it is in git)

| Path | What |
|---|---|
| `research/data/research.db` | collector database: order books every 20 s for the pair catalog (Kalshi, both Polymarkets), trades, bars. 6.1 GB on Dec 11, growing about 0.7 GB a day |
| `research/data/lip-books/` | forward recording for Tests L3, L3x, L5 (Kalshi reward markets). **Not to be read before scoring** |
| `research/data/longshot-books/`, `data/hour-end/` | recordings for the long-shot resting-order and hour-end hedge studies |
| `research/data/presignal/` | executive-order and discharge-petition pre-signal recordings |
| `research/data/universe/`, `universe-pm/`, `crypto-cross/`, `crypto-fresh/`, `pmus-tape/`, `kalshi-15m/` | downloads behind the structural scan (NTFS-compressed in place on 2026-12-11; they read as before) |
| `C:\Users\Ryanp\Projects\research-ideas-data\<test>\` | score files and small outputs for each test; the folder name for each test is in the ledger. The bulk raw downloads of finished tests (1.8 GB) were deleted on 2026-12-11 to free disk: the list is `deleted-2026-12-11.txt` in that directory and the rule is `scripts/free-space.ps1`. Re-run a test's fetch script to get its history back; snapshots taken on the day (order books, listings, web pages) cannot be fetched again as they were |
| `C:\Users\Ryanp\Projects\research-ideas-data\gemini-rewards\test-g\` | forward recording for Test G. **Not to be read before scoring** |
| `.holding/` at the repo root | untracked scratch: agents' raw output (`codex-*.out`, `gemini-*.out`), progress logs, the macro raw recorder's books (`stopgap-macro/data`) |

Known gaps in the collector's books (UTC): Dec 5 17:43 to Dec 7 19:27; Dec 8 03:23 to 15:52;
Dec 8 16:24 to 16:37; Dec 9 06:29 to 20:53; Dec 11 17:14 to 17:21. Polymarket US snapshots stored before
2026-12-03 18:51:53 carry the receive time, so those quotes are up to 30 seconds older than the stamp.

## What runs on this PC

Windows scheduled tasks, all starting at logon and re-checked every 5 minutes:

| Task | Writes |
|---|---|
| `PredictionMarketResearchCollector` | `data/research.db` |
| `PredictionMarketMacroCollector` | `.holding/stopgap-macro/data` (its purpose ended with the Dec 10 CPI release; still registered) |
| `PredictionMarketMakerStudyRecorder` | `data/longshot-books/`, `data/hour-end/` |
| `PredictionMarketPresignalRecorder` | `data/presignal/` |
| `PredictionMarketRewardBookRecorder` | `data/lip-books/` |
| `PredictionMarketGeminiRewardRecorder` | `research-ideas-data\gemini-rewards\test-g\` |

Registration scripts are `scripts/register-*.ps1` (each takes `-Unregister`); the macro collector
was registered by hand on 2026-12-03 and has no script (it runs `scripts/raw-book-recorder.mjs`).
The recorders stop themselves when the disk is low: the Gemini and Kalshi reward recorders below 9 GB free, the maker-study recorder below 8 GB (decimal GB; Windows shows 9 GB as 8.4). On 2026-12-11 free space fell to 3.6 GB at about 17:15 UTC and to 6.5 GB at about 19:40 UTC and came back within minutes both times; every recorder stopped for 5 to 19 minutes. The cause (found the same evening with the watcher) is Windows' page file: it is system-managed and grows from about 2 GB to 6 GB or more whenever memory is nearly all committed, which happens when other projects on this PC run their test suites, and shrinks again afterwards. No process writes those gigabytes. From 21:21 UTC on 2026-12-11 the Kalshi and Gemini reward recorders are run as ordinary processes of the main agent's session with `--min-free-gb 5` (the collector's own level) so they ride through these dips; the scheduled tasks are unchanged, find the lock held and exit, and take over again if the session's processes die. `scripts/disk-watch.ps1` (an ordinary process, log in `data/logs/disk-watch.log`) records free space and the processes writing when it moves. Watch the disk. A separate hourly
logger of Coinbase's published funding (`scripts/funding-carry/log-published.ts`, writing
`research-ideas-data\funding-carry\published.jsonl`) runs as an ordinary process and stops at reboot.

## Open items (2026-12-11)

- **Disk.** 12.1 GB free (11.2 as Windows shows it) on Dec 11 after deleting finished tests' raw downloads and compressing older files in place. The project adds about 1 GB a day, and a temporary drop like the two described above (about 6 GB) still reaches the recorders' stop levels from here. Nothing more of size can be freed inside the project without deleting the phase-1 downloads (1.2 GB on disk) or touching the collector database.
- **Tests L3, L3x, L5 and G** (reward programs, forward): score from December 15, once five full
  days are recorded. Commands are in `reports/liquidity-rewards.md` and
  `reports/gemini-rewards-feasibility.md`. Gemini keeps about seven days of tape, so score promptly.
- **Test C correction:** needs 72 distinct hours in `published.jsonl` (about December 12), then
  re-fetch, re-score and re-check; steps are in `reports/funding-carry.md`. `scripts/funding-carry/score.ts`
  loads candles only through December 9, so the window it uses for the correction has to be extended
  without moving the frozen 62-week backtest window.
- **Test M re-run** on December 9 to 10 data with nothing changed.
- **Tests K3, K1b and K4** (gold, bitcoin and index-pair perpetual carry, forward): score after February 23, 2027 with
  `scripts/kalshi-perps/` as declared. Do not change the contract, dates or costs.
- **Scoring K3:** also report the futures leg's cash hour by hour and the result with 30% set aside; check every
  scheduled Tuesday row and hedge bar is present first (see the main agent's check in `reports/first-principles-codex.md`).
  `k2` in `scripts/kalshi-perps/score.mjs` marks its two legs four hours apart; do not reuse it without fixing that.
- **E043** (the opposite side of the volume-burst screen, on untouched bitcoin and ether contracts) was run once in round 3 and failed; it is closed. The declaration is in commit 26ed993.
- **E056** (forward test: the opposite side of the hockey-overtime screen on games from 2026-12-12 to 2027-04-10) is declared in `reports/TEST-LEDGER.md` under "Not yet tested"; score once after 2027-04-10 and do not look at those games' overtime prices before then.
- **E080** (forward test: the opposite side of the S&P 500 15-minute session-edge screen E075, contracts opening 2027-01-04 to 2027-06-30) is declared in `reports/TEST-LEDGER.md` under "Not yet tested"; score once after 2027-06-30 and do not look at those contracts before then.
- **Edge search** (the owner's direction since 2026-12-11: repeatable statistical edges from joining public sources, like counting cards; no sign-up
  offers). Codex runs it in rounds from `agent-briefs/prompt-codex-edge-search.txt`; its memory is `reports/edge-register.md`. After each round the main
  agent runs `scripts/checks/edge-search-check.py` and `scripts/checks/edge-search-info-check.py`, rebuilds the round's signals with a check of its own
  (`scripts/checks/edge-search-r4-check.py` is the pattern), commits, and starts the next round until the register says the search is exhausted.
  After round 4 (2026-12-12 UTC): 68 ids, 41 screened, no survivor. The idea ranked highest (E052, earnings release text against the word contracts on
  the call) could be scored on two later calls only: it needs release text with a first-publication time, which most issuer and wire sites do not
  allow scripts to collect. The SEC's site allows it but asks for a contact address in each request; the owner approved that on 2026-12-12 (rule 1).
  After round 5 (2026-12-12 UTC): 79 ids, 52 screened, no survivor, and Codex's progress log ends "ROUND DONE, EXHAUSTED": what is left needs filings
  (sec.gov), first-seen histories that only a recorder can build, or paid data. `scripts/checks/edge-search-r5-check.py` is the main agent's rebuild of
  round 5. Do not start a sixth round on the same brief; it needs new mechanisms or new access first.
  Next step (2026-12-12): once the owner has set `SEC_CONTACT_EMAIL`, the main agent runs `scripts/edgar/fetch-earnings.py` (544 dated calls of
  171 issuers; it saves each filing's EDGAR acceptance time and the text of its EX-99 exhibits), spot-checks the result against EDGAR's pages,
  and then gives Codex a sixth round whose one job is the earnings-release screen (E052) on those inputs.
- **FP3** (odd-lot priority in issuer tender offers): review and declare before January 4, 2027, or drop it.
- **Kalshi perpetuals** have a public, unauthenticated API (`/trade-api/v2/margin/...`): markets, funding
  history, order books, candles. See `reports/kalshi-perps-carry.md`.
- **Not started:** fair value from option-implied volatility on Kalshi's daily price ladders; the
  PAU/US5/TEK carry; whether Bitnomial takes the coin as margin; a Polymarket US incentive test.

## Delegating to another agent

Give each agent its own `scripts/<name>/`, `src/<name>/` and data folder, a cap on HTTP requests
sized from the sample it must pull, and a progress log that ends in `DONE`. Briefs used so far are
in `agent-briefs/`; they are the pattern to follow.
