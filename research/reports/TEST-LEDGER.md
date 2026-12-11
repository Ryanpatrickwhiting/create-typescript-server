# Test ledger

Every study and test run in this project, one row each, with its verdict and where its report,
code and data are. Last updated 2026-12-10. Figures are copied from the reports; the report is the
authority. Rules for pre-declared tests are in
[`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md). Paths under "Code" are
relative to `research/`; "Data" folders are under `C:\Users\Ryanp\Projects\research-ideas-data\`
unless they start with `data/` (then `research/data/`). None of the data is in git.

**Bottom line: no strategy has passed on fresh, independent data.** Two reward rules passed on the
sample they were first scored on (R2, and one cut by series) and failed on data not used to find
them. Displayed prices cleared the alert thresholds in two places: one pair a US person could reach
(Greenland on Kalshi and Gemini, a single resting order, each venue ruling separately), and several
pairs that need international Polymarket, which is closed to US persons (December FOMC buckets at
$66 to $277 a fill, bitcoin year-low pairs that are near-dominance and not arbitrage).

Verdicts: **fail** = scored against a pre-declared bar and missed it; **no finding** = measured,
nothing above fees or thresholds; **blocked** = public data cannot test it; **recording** = forward
test, not yet scored; **descriptive** = a survey or audit with no pass bar.

## 1. Taking displayed prices across venues

| Study | Question | Verdict | Headline | Report | Code | Data |
|---|---|---|---|---|---|---|
| Fed slice, trade-confirmed | Did Polymarket prints cross Kalshi's quote after both fees on the Dec FOMC buckets? | no finding at usable size | about $23k of edge in 60 days at print size, four fifths after Polymarket's fee cut on Nov 20; needs international Polymarket, closed to US persons | `fed-slice.md`, `trade-confirmed-edges-*.md`, `review-engine-fees.md` | `scripts/confirm-gaps.ts`, `src/arb/` | `data/research.db` |
| Convergence, trade-based | Enter wide, exit when the gap closes | no finding | 10% to 20% annualized, capacity a few thousand dollars per 60 days | `convergence-KXFEDDECISION-*.md` | `src/arb/convergence.ts` | `data/research.db` |
| Convergence, stored books | Same, on recorded depth | no finding | $73.07 on 57 positions, 4.71% annualized | `convergence-book.md` | `src/arb/convergenceBook.ts` | `data/research.db` |
| Stored-book scan | Fee-aware fills across the pair catalog every 20 s | no finding in the US | Kalshi against Polymarket US never crossed on FOMC; best international fills $66 to $75 at 23% to 27% annualized for minutes to hours | `SLICE1-SUMMARY.md` | `src/arb/scan.ts`, `src/arb/engine.ts` | `data/research.db`, `data/db-scan*.txt` |
| Task H rescan (Dec 8 to 10) | The same scan across the December decision and the November CPI release | no finding in the US | Kalshi against Polymarket US: best $9.66. International: December "no change" paid $276.89 on $239,020 for under a day on the morning of the decision. The decision minute itself was not recorded (collector down) | `SLICE1-SUMMARY.md`, `task-h-fomc-event.md` | `scripts/filtered-db-copy.mjs`, `scripts/alert-rows.mjs`, `scripts/task-h-fomc-event.ts` | `task-h`, `data/db-scan-task-h*.txt` |
| Dominance and bucket sets | Guaranteed floors from payoff matrices | no finding | five-bucket basket on international Polymarket peaked at $36.69; shutdown floor $5.99 | `dominance.md` | `src/arb/dominance.ts`, `scripts/shutdown-dominance.ts` | `data/research.db` |
| Universe-wide structural scan | Any arbitrage structure across every open event on three venues | no finding | nothing above thresholds; Polymarket US's public book is a 30-second cache and most apparent crosses were quote age | `structural-scan.md` | `scripts/structural-screen.mjs`, `scripts/universe.mjs`, `scripts/cross-crypto.ts`, `scripts/cross-games.mjs`, `scripts/book-freshness.mjs`, `scripts/stale-quote-tape.mjs`, `scripts/updown-tape.ts`, `scripts/updown-calibration.ts` | `data/universe*`, `data/crypto-*`, `data/pmus-tape`, `data/kalshi-15m` |
| Other venues (main) | Gemini, ForecastEx, sportsbooks against Kalshi | one alert, otherwise no finding | Kalshi `KXGREENLAND-29-27` YES plus Gemini `GEMI-BUYGREEN-B4Y2027` NO: $58 to $63 on 2,087 contracts, about 38% annualized, one resting order. ForecastEx's discount is a market maker's hedged margin. Kalshi sits within a cent of DraftKings' no-vig line | `venues-main.md` | `scripts/venues-main/` | `main-venues` |
| Other venues (Codex, Gemini) | Options, swaps, Crypto.com, on-chain; map of regulated venues | no finding / descriptive | nothing at verified executable prices | `venues-codex.md`, `venues-gemini.md` | `scripts/venues-codex/`, `scripts/venues-gemini/`, `src/venues-gemini/` | `codex-venues`, `gemini-venues` |
| Test N pilot and diagnostic | Do Kalshi and Novig cross on the same game after fees? | no signal | 0 locks in 5,288 readings; with both Kalshi tickers, 8 first-reading locks in live games, none present 8 seconds later | `novig-kalshi-pilot.md` | `scripts/novig-kalshi/`, `src/novig/` | `novig-kalshi` |
| Untested ideas (Codex) | Short-dated crypto on Kalshi: maker returns, same-fixing hedge, final minute | no finding | makers +1.00c one day, −0.99c the next; hedge worth $24.95 in hindsight, $13.08 a second later | `ideas-codex.md` | `scripts/ideas-codex/` | `codex` |
| Untested ideas (Gemini) | Calibration by series and band, near-certain contracts, parlays, soccer, zero-fee, decided-but-trading | no finding | 0 of 250 calibration cells beat fees; long-shot buyers lose 2.2c a contract | `ideas-gemini.md` | `scripts/ideas-gemini/`, `src/ideas-gemini/` | `gemini` |

## 2. Lead-lag and delayed reaction

| Study | Question | Verdict | Headline | Report | Code | Data |
|---|---|---|---|---|---|---|
| Fed lead-lag | Do prediction markets lead 2-year Treasury futures, or the reverse? | no tradable finding | futures lead Kalshi by 5 to 30 minutes (out-of-sample ΔR² under 1%); the best rule loses 2.2c a contract after the tick and fees | `fed-slice.md`, `zt-signal.md`, `fed-events.md` | `src/leadlag/` | `data/research.db` |
| BTC slice | Do Kalshi and Polymarket ladders lead Coinbase spot? | no finding | they lag spot by about a minute; smaller than tick and fees | `btc-slice.md` | `src/leadlag/` | `data/research.db` |
| Gasoline | Does the gasoline future lead Kalshi's weekly gas contract? | fail | future reaches AAA's average a week later (slope 0.325, t 5.9); the contract has already priced about 90% | `leadlag-gas.md` | `scripts/leadlag-gas/`, `src/leadlag/` | `leadlag-gas` |
| Weather | Hourly station reports against daily temperature markets | fail | winner never bought under 95c after the deciding report, except one market where the rule lost $3,186 | `weather-lag.md` | `scripts/weather-lag/`, `src/weather/` | `weather-lag` |
| Game results | Decided NFL games against playoff contracts | fail | 1.3c of drift against 3.6c of fees and spread | `game-lag.md` | `scripts/game-lag/`, `src/gamelag/` | `game-lag` |
| Inflation nowcast | Cleveland Fed nowcast against the CPI market | fail | 1.0c drift; betting the nowcast against the price lost 1.7c a contract over 57 months | `nowcast-lag.md` | `scripts/nowcast-lag/`, `src/nowcast/` | `nowcast-lag` |
| Following large bets | Large bets in personnel markets | no finding | +5.43c a contract, t 0.89, 30 events | `informed-flow.md` | `scripts/informed-flow/`, `src/informed/` | `informed-flow` |
| Public sources against Congress | Can public feeds match what insiders know? | no finding on speed | executive-order market: a program trades within 3 seconds of the post; $5 left after a minute | `congress-info.md`, `congress-codex.md`, `congress-gemini.md` | `scripts/congress-*/` | `congress-main`, `congress-codex`, `congress-gemini` |
| Pre-signal forward tests | Public pre-signals against the executive-order market; petition signature count against its market | recording | no scorable events yet | `congress-info.md` | `src/presignal/` | `data/presignal` |
| W | NOAA's blended forecast (NBP percentiles, calibrated walk-forward) against Kalshi's daily high-temperature prices at 10:00 UTC | fail | 5,427 trades lost 3.9c a contract after fees, t −8.3, both halves negative. The market's mid has the better Brier score (0.089 against 0.128); its top bucket holds the outcome on 59% of city-days against 39% for NOAA's median | `weather-forecast-test-codex.md`, `weather-forecast-feasibility.md` | `scripts/weather-forecast/`, `src/weatherforecast/`, `scripts/checks/testw-score.py`, `scripts/checks/testw-explore.py` | `weather-forecast` |

## 3. Resting orders and venue incentives

| Test | Question | Verdict | Headline | Report | Code | Data |
|---|---|---|---|---|---|---|
| L and R1 (all rewarded markets; four samples) | Do Kalshi's liquidity rewards exceed what resting orders lose to takers, for everyone together? | fail | share of reward kept: 0.48, −0.64, −0.39, 0.89 in four samples of 2,000 markets; R1d (the replication's new events only) −5.92; one market cost $631,695 against a $50 reward | `liquidity-rewards.md`, `review-liquidity-rewards.md` | `scripts/lip/`, `src/lip/`, `scripts/lip-review/` | `liquidity-rewards`, `liquidity-rewards-rep` |
| R2, R2d, R3 | Quiet-day rule (previous day had no trades) | fail on fresh data | 0.72 where found; 0.46 on events not shared with it and 0.28 on an earlier fortnight | `liquidity-rewards.md` | same | `liquidity-rewards-rep`, `liquidity-rewards-r3` |
| R4 | Quiet markets more than 30 days from expiration | fail | 0.32 kept against a bar of 0.5 | `liquidity-rewards.md` | same | `liquidity-rewards-r4` |
| L2 | A newcomer's share on a snapshot | descriptive | $359 a day implied on $10,000, diluted to about $270 within 2.5 hours; stress loss near $6,200 | `liquidity-rewards.md`, `review-liquidity-rewards-portfolio.md` | `scripts/lip/snapshot.ts`, `scripts/lip-review-l5/` | `liquidity-rewards` |
| **L3, L3x, L5** | The same, measured forward on 400 and 1,600 markets and as a $10,000 portfolio | **recording** | score from December 15; do not read the books before then. Recorder down Dec 11 17:09 to 17:18 and 21:19 to 21:21 UTC (low disk). Kalshi's program is scheduled to end January 1, 2027 | `liquidity-rewards.md` | `scripts/lip/forward.ts`, `src/lip/forward.ts`, `src/lip/recorder.ts` | `data/lip-books` |
| **G** | Gemini Predictions' liquidity rewards, measured forward | **recording** | 114 pools worth $3,845 a day on Dec 9; score from December 15, promptly (seven days of tape). Recorder stopped five times on Dec 11 (about 57 minutes in all; page-file growth pushed free disk under its stop level, since lowered) | `gemini-rewards-feasibility.md`, `maker-incentives-survey.md` | `scripts/gem-rewards/score.ts`, `src/gemrewards/` | `gemini-rewards\test-g` |
| M | Rest on one US venue, hedge on the other | fail | $17.49 on 96 fills in four days against a $20 bar; $9.75 if fills are capped at print size. Re-run on Dec 9 to 10 data still to do | `maker-taker.md` | `scripts/maker-taker/`, `src/makertaker/` | `maker-taker` |
| M2 | The same in sports game markets | not run | no pair has settlement terms shown equal; Polymarket US's book is 14 to 24 seconds old | `sports-maker-feasibility.md` | `scripts/sports-maker/`, `src/sportsmaker/` | `sports-maker` |
| S | Who profits from long shots, by series and price band, discovery then confirmation | fail on all 40 series | +8.5c a contract where found, −0.30c on the confirmation month; resting orders $8,818 behind over 350 million contracts | `maker-scale.md` | `scripts/maker-scale/`, `src/makerscale/` | `maker-scale` |
| F | Buying favourites in live esports map markets | fail | −3.83c a contract after fees (t −3.10), 665 entries | `esports-favourites.md` | `scripts/esports-fav/`, `src/esportsfav/` | `esports-fav` |
| P | Selling Kalshi's combination (parlay) markets | fail | sellers lost 1.3% of premium before fees, 5.5% after (t −1.62), 163,749 trades | `parlay-feasibility.md`, `parlay-margin.md` | `scripts/parlay/`, `scripts/parlay-test/`, `src/parlay/` | `parlay`, `parlay-test` |
| Long-shot resting orders, recorded | Resting orders on long shots, from 10-minute books | no finding | 1.33c per filled contract, t 0.52, 136 markets | `SLICE1-SUMMARY.md` | `src/maker/longshot.ts`, `src/maker/longshotAnalysis.ts` | `data/longshot-books` |
| Hour-end hedge | Same-fixing hedge between hourly strikes and 15-minute contracts | no finding | one $26.68 candidate in 40 windows, gone a second later | `SLICE1-SUMMARY.md` | `src/maker/hourEnd.ts`, `src/maker/hourEndAnalysis.ts` | `data/hour-end` |
| Promotions | How many dollars do venues pay one new account, and can hedged trading unlock them? | survey | About $575 one-time across ten venues, $350 of it ordinary brokerage offers. Every prediction-market bonus that needs volume bars volume without real market risk. Recurring: only Kalshi's 7% on perpetual positions beats the cash rate (see Test K) | `promotions-survey-gemini.md` | `scripts/promos-gemini/` | `promos-gemini` |
| Rule reading | Do Kalshi's most active markets trade on the headline where the rule text says otherwise? (Codex) | survey, no finding | 1,751 markets read (910 standard, 841 combinations), 0 candidates. Prices follow the rule: 67 politics markets have a rule materially different from the title and are priced on the rule. No ladder or basket pays after fees (my own check: 0 of 217 priced pairs). Thin markets not covered | `rule-reading-codex.md` | `scripts/rule-reading/`, `scripts/checks/rule-reading-check.py` | `rule-reading` |
| First-principles review | A newer model (Codex, `gpt-6.3-astra`) reviews the whole project cold and proposes ideas | review | No repeatable trading profit established. Found that the K2 scorer priced its two legs four hours apart (verdict unchanged) and that K3's broker cash would have run out on Nov 25 (the look at the past drops to about +3.6 points with 30% set aside). Fifteen ideas, mostly one-time bank and card bonuses; one market idea kept (odd-lot priority in issuer tenders, FP3, to be declared before Jan 4, 2027) | `first-principles-codex.md` | `scripts/first-principles/`, `src/firstprinciples/`, `scripts/checks/first-principles-check.py` | `first-principles` |
| Edge search (rounds) | Repeatable edges from joining two or more public sources to a contract's price (Codex, `gpt-6.3-astra`, in rounds; sign-up offers excluded) | in progress, no survivor | Round 1 (Dec 11): 25 hypotheses registered, 9 screened on history split by date, 0 survive. Seven of the eight with later bets lost 6 to 14c a contract after costs; the best was +1.4c (t 0.27). All nine recomputed by the main agent; 17 settlements re-fetched and matched. Round 2 (Dec 11): 42 hypotheses in the register, 11 more screened, 0 survive. Each screen now first measures whether the joined signal improves on the quote midpoint (Brier score, weight fitted on earlier dates): none did; five made it worse and three got zero weight. All nine with later bets lost 4 to 20c a contract after costs. Two bitcoin 15-minute screens lost more than costs explain (volume burst E042: -20.5c, t -3.64, n 65; round-number pull E027: -12.2c, t -3.19, n 138); the opposite side would have made +14.4c and +6.1c later but lost about 3c in the earlier period in both, so no reverse rule was scored on that sample. Declared instead as E043 (under "Not yet tested") on contracts neither screen touched. All 20 screens recomputed by the main agent (money and information measures), 33 settlements re-fetched and matched | `edge-search-codex.md`, `edge-register.md` | `scripts/edge-search/`, `src/edgesearch/`, `scripts/checks/edge-search-check.py`, `scripts/checks/edge-search-info-check.py` | `edge-search` |

## 4. Futures, funding and markets beyond event contracts

| Test | Question | Verdict | Headline | Report | Code | Data |
|---|---|---|---|---|---|---|
| C | Collecting funding on Coinbase's US perpetual-style futures while holding the coin | fail, provisional | 1.03 points a year below the funds rate on cash tied up (t −2.53). Final once 72 hours of published funding are logged, about December 12 | `funding-carry.md` | `scripts/funding-carry/`, `src/fundingcarry/` | `funding-carry` |
| B | Bitnomial's perpetuals pay shorts a fixed 10.95% a year | fail | about 1.5 points a year over the funds rate against a bar of 4. Open: whether the coin itself is accepted as margin | `bitnomial-fixed-funding.md` | `scripts/bitnomial-funding/` | `bitnomial-funding` |
| K | Kalshi's perpetual futures, hedged, with the 7% Kalshi pays on funds behind positions | fail | Short bitcoin against the coin: +4.55 points a year over the funds rate (t 3.53), but ether −2.86, and the rule needed both. Long Kalshi against short Bitnomial: fails for both coins (its price result was a scorer error, the two legs marked four hours apart; with that removed bitcoin is −2.26 and ether +6.46, exploratory). First look across all 139 markets: gold's longs paid shorts 9.84% a year | `kalshi-perps-carry.md` | `scripts/kalshi-perps/`, `scripts/checks/testk-handcheck.py` | `kalshi-perps` |
| K3 | Short Kalshi's gold perpetual against a gold future | declared, forward | Runs December 15, 2026 to February 23, 2027. The look at September to December (not deciding): +5.5 points a year over the funds rate, t 1.98 (about +3.6, t 1.33, once the futures leg is given the 30% cash it needed on Nov 25: see `first-principles-codex.md`), nearly all of it the 7% promotion. Execution study: a $100,000 short fills within 2 basis points; metals fee 0.72 basis points; one-ounce future available | `kalshi-perps-carry.md`, `kalshi-perps-execution-gemini.md`, `predeclared-2026-12-08-makers.md` | `scripts/kalshi-perps/` | `kalshi-perps` |
| K1b | Test K's bitcoin structure alone, on fresh data | declared, forward | Ten weeks from December 15, 2026. Declared because picking bitcoin after Test K was a selection | `predeclared-2026-12-08-makers.md` | `scripts/kalshi-perps/` | `kalshi-perps` |
| K4 | Short Kalshi's US 500 perpetual against a long in its SPY perpetual, all cash earning the 7% | declared, forward | Ten weeks from December 15, 2026. The four weeks of history (not deciding): −2.75 points a year; funding ran the wrong way | `kalshi-perps-carry.md`, `predeclared-2026-12-08-makers.md` | `scripts/kalshi-perps/` | `kalshi-perps` |
| Futures-linked event contracts | Kalshi's commodity, FX and rate contracts against their underlying | blocked | they settle on a Pyth feed that needs authorization | `futures-angles.md` | `scripts/futures-angles/` | `futures-angles` |
| Traditional futures (Gemini) | Textbook futures trades for a small account | descriptive | closed at retail fees, or risk premia with drawdowns; CME bitcoin basis about 2.75% a year after costs | `futures-angles-gemini.md` | `scripts/futures-angles-gemini/` | `futures-angles-gemini` |
| Markets beyond (Gemini) | Venues less traditional than Kalshi and Polymarket | descriptive | led to Tests C and N; the rest blocked, closed to US persons, capped or fee-bound | `markets-beyond-gemini.md` | `scripts/markets-beyond/` | `markets-beyond` |
| Other venues' maker rewards (Gemini) | Which reward programs can public data test? | descriptive | Gemini's can (Test G); Polymarket US's and ForecastEx's cannot fully | `maker-incentives-survey.md` | — | — |

## 5. Audits and infrastructure

| Item | What | Report |
|---|---|---|
| Resolution-rule audit | 50 candidate pairs across three venues, none identical; the differences that matter | `catalog-candidates.md`, `pair-catalog.md` |
| Access | Which venue a US person may trade | `access.md` |
| Engine and fee review | Independent review that found the Polymarket fee error of 2026-12-03 | `review-engine-fees.md` |
| Live watcher | Alert-only watcher at $20 net and 15% annualized | `watch.md` |

## Not yet tested

- Fair value from option-implied volatility on Kalshi's daily price ladders.
- Carry on the PAU, US5 and TEK perpetual-style futures.
- Whether Bitnomial accepts the coin as margin, and its fees (would change Test B). Blocked: Bitnomial's terms bar automated collection of its data for strategy work.
- Odd-lot priority in issuer cash tender offers (FP3 in `first-principles-codex.md`), to be declared before January 4, 2027.
- Ether carry, long Kalshi against short Bitnomial, measured at the same instant (FP2). Blocked for the same reason.
- A Polymarket US liquidity-incentive test.
- E043, declared by the main agent on 2026-12-11 before any of its data was read. Question: was the loss on E042 (betting WITH the close location after a spot-volume burst, bitcoin 15-minute contracts, -20.5c a contract later, t -3.64) a real overreaction in the price, or chance among twenty looks? On E042's own bets the opposite side made +14.4c a contract after costs in the later period (t 2.57, n 65) but lost 3.2c in the earlier period (n 54), so that sample cannot answer it. Rule: the signal is `burst()` in `src/edgesearch/volume.ts` exactly as committed with round 2 (65 complete one-minute Coinbase candles ending one minute before the contract opens; the last five minutes' volume at least 2.5 times the median of the twelve five-minute blocks before it; x = 0.08 x (2 x (last - low) / (high - low) - 1) over those five minutes), acted on when |x| >= 0.02, two minutes after the open, buying the side AGAINST the sign of x (NO when x > 0, YES when x < 0) at E042's quote rule and costs (ask plus one cent, rounded taker fee, cash charge to settlement). Contracts: (a) KXBTC15M contracts that open at half past an hour UTC, except the four openings E042 used (01:30, 07:30, 13:30, 19:30), with BTC-USD candles; (b) KXETH15M contracts that open at half past any hour UTC, with ETH-USD candles from `funding-carry/ETH-USD`. Opens from 2025-10-01 to 2026-12-08, or from the series' first listing if later. Nothing is fitted, so every date counts; report the periods before and from 2026-07-01 separately and together, (a) and (b) separately. Pass, for each of (a) and (b) on its own: mean net after costs above zero in both periods, and over the whole span a t of 2 or more computed on daily sums, on 50 or more days with a bet. A pass earns a forward test on dates after 2026-12-11 and nothing else; anything short of it is recorded as chance and the idea is closed. Run once.
- Play-money forecasts as a signal on thin Kalshi contracts (low prior).
- ForecastEx's ether contracts; wallet-level flow on international Polymarket.

## What the failures have in common

Almost every failed test took a public price gap at full taker fees, which is the most contested
edge there is. What a small account has that a fast firm does not: venue incentives sized too small
for a firm (Tests L3, L5, G), patience in thin markets, a narrow forecasting niche, and time to read
resolution rules. Read-only research cannot measure fill quality for resting orders; only real
fills at trivial size could, and that is the owner's decision.
