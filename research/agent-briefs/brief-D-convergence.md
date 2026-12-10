# Brief D: convergence (early-exit) backtest on real order-book depth snapshots

You are a coding subagent. You cannot see any prior conversation; everything you need is in this file.
Platform: Windows 11, Node 24, Git Bash and PowerShell available.

- Your worktree (work only here): `C:\Users\Ryanp\Projects\wt-convergence`, branch `task/convergence-book`
  (already created, dependencies installed, `npm test` passes).
- The project lives in `research/` inside the worktree. Run all npm commands from `research/`.
- Database: a read copy is at `C:\Users\Ryanp\Projects\research-db-copy\research.db` (over 2 GB). Set
  `RESEARCH_DB` to that path for every run. Treat it as read-only: your code must not insert, update or delete.
  Never open `C:\Users\Ryanp\Projects\create-typescript-server\research\data\research.db`: a collector is writing it.

## Background

`research/` is a read-only research project measuring price gaps between matched binary contracts on Kalshi,
international Polymarket and Polymarket US. Read these first:

- `research/src/types.ts`
- `research/src/arb/engine.ts` (`findArb`, `evaluateDirection`, `buyLadder`, `ArbFill`): depth-walked, fee-aware entry
- `research/src/arb/scan.ts` (`scanDb` shows how snapshots of the two legs are matched by nearest timestamp within a
  skew limit; `feeModelFor` gives each leg's fee model; `eligible` is the default pair filter)
- `research/src/arb/convergence.ts`: the EXISTING convergence backtest. It uses Polymarket trade prints and Kalshi
  one-minute candle quotes because no depth history existed then. Your job is the depth-based version.
- `research/src/pairs/all.ts` (`ALL_PAIRS`), `research/src/lib/db.ts` (`loadBooks`; table `book_snapshots` holds
  YES-side books per venue and market every ~20 s since 2026-12-01 22:37 UTC, with gaps)

Known data limitation, measured 2026-12-03 (state it in your report's limitations; do not try to correct for it):
Polymarket US serves its public order book through a CDN cache with `max-age=30`. Every `polymarket_us` snapshot
stored before 2026-12-03 18:51:53 UTC shows quotes up to 30 seconds OLDER than its `ts` (which was the local receive
time). From that moment on, `ts` of a `polymarket_us` row is the time the CDN stored the copy (a whole second; such rows
have `ts % 1000 = 0`), so it is the time of the quotes, and two reads of the same cached copy are one row. Kalshi and
international Polymarket snapshots are live throughout. For `us-*` pairs a "crossed" book can therefore be a stale Polymarket US
quote against a Kalshi price that has already moved, most of all in the minutes after a data release. Report `us-*`
results separately from the others, as the brief already requires, and say this next to them.

The idea being tested: open a two-leg position when the two venues' books cross by more than fees (so holding to
settlement already locks a profit), then close BOTH legs early when the gap has closed enough, freeing the capital
days or weeks before settlement.

## Goal

Add `research/src/arb/convergenceBook.ts`, a backtest that only ever trades against displayed depth in the stored
snapshots.

Replay, per pair, the matched snapshots in time order (same matching as `scanDb`, `--skew` default 5000 ms).

- **Entry.** At a matched snapshot, take the best fill from `findArb` (so unsafe directions are never traded) with
  `maxContracts` = `--max` (default 1000). Enter if its net profit per contract is at least `--theta` (dollars per
  contract, default 0). Fill model `--fill same|next` (run and report both):
  - `same`: fill at this snapshot's books.
  - `next`: the signal is this snapshot, but the fill is recomputed with `evaluateDirection` in the same direction
    against the NEXT matched snapshot's books (skip the entry if it is no longer at least theta). This approximates
    latency of one collection interval.
- **No double counting of standing liquidity.** After an entry in a direction, do not enter that direction again
  for the pair until at least one later matched snapshot shows no net-positive fill in that direction. Also cap
  concurrent open positions per pair with `--max-open` (default 1; also report 5).
- **Exit.** At each later matched snapshot, compute what unwinding the whole position would realize by walking
  displayed depth: a held YES is sold into that venue's YES bids; a held NO is sold at 1 minus the YES asks it has
  to lift (selling NO is buying YES back). Charge taker fees on both exit legs with the same fee models. Venues
  charge every fill at its own price: when a leg walks several price levels, compute its fee with `orderFee(model,
  fills)` from `research/src/venues/fees.js` (one `{ price, size }` per level; `LadderWalker.fills()` in `engine.ts`
  gives them for entries), not `model.fee` at the average price. If the
  displayed depth cannot absorb the whole position, there is no exit at that snapshot (no partial exits).
  Realized P&L = exit proceeds - exit fees - entry premium - entry fees. Exit policies (report each):
  hold to settlement; exit when realized P&L >= 1.0 x, 0.5 x, or 0 x the locked-in entry profit.
- **Positions still open at the end of the data** are treated as held to settlement: P&L = the entry's net profit,
  capital tied up until `pair.settlesAt`. Report how many there are; do not hide them.
- **Metrics** per pair and policy, and in total: entries, early exits, contracts, sum of P&L, capital-days
  (capital = entry premium + entry fees), annualized return = sum P&L / sum(capital x days held) x 365, median
  holding time of early exits, plus data coverage (first and last matched snapshot, number matched, number of gaps
  longer than 5 minutes).
- **Universe.** `--pairs <regex on pair id>`; default: every pair `eligible` in `scan.ts` terms that has matched
  snapshots. The report must cover at least the December 2026 and January 2027 FOMC pairs (`fed-2026dec-*`,
  `fed-2027jan-*`) and all Kalshi vs Polymarket US pairs (`us-*`). Polymarket US legs use the fee scenario from the
  `PMUS_FEE_SCENARIO` environment variable (see `scan.ts`); run the `us-*` pairs under both `api` and `api-rebate`.
- Write the report to `research/reports/convergence-book.md` from the program's real output.

Unit tests in `research/src/arb/convergenceBook.test.ts` (node:test; synthetic books are fine there): entry
accounting equals the engine's fill; exit proceeds and fees computed by hand for YES and NO legs, including a
multi-level walk and the insufficient-depth case; the re-arm rule; the `next` fill model; open positions at the end
counted as held; annualization arithmetic.

Keep the simulation in exported pure functions that take arrays of matched books, so tests need no database.
Guard the entry point with `pathToFileURL(process.argv[1]).href` as `scan.ts` does.

## Ground rules (mandatory)

- Read-only research. Never place orders, never authenticate to Kalshi or Polymarket trading APIs, never move money.
- Never fabricate or simulate market data. Synthetic books are allowed only inside unit tests. Every number in the
  report must come from a real run on the database copy. If something cannot be computed, say so.
- The history is short (a few days). State the coverage plainly and do not present the annualized figures as
  forecasts.
- No secrets in files or commits. Do not read any key files, credential stores or `.keys` folders on this machine.
- Do not weaken or delete existing tests. Do not add dependencies.
- File ownership: you may create or edit ONLY `research/src/arb/convergenceBook.ts`,
  `research/src/arb/convergenceBook.test.ts` and `research/reports/convergence-book.md`. Touch nothing else.
- Git: commit on `task/convergence-book` in this worktree only. Do not push, do not open a PR, do not touch other
  branches or worktrees.

## Deliverables and definition of done

1. `npm run typecheck` and `npm test` pass in `research/`.
2. The backtest has been run on the database copy for the universe above, both fill models, `--max-open` 1 and 5.
3. `research/reports/convergence-book.md`: method, fill and exit rules, data coverage, result tables, a short reading
   of the results, and limitations (legging risk, queue position and competition for displayed size, 20 s sampling,
   Polymarket US books trailing Kalshi by up to ~3 s, fees as modelled, short history).
4. Everything committed on `task/convergence-book`.
5. Progress log: append one line per step as `HH:MM:SS <step> <status>` to
   `C:\Users\Ryanp\Projects\wt-convergence\PROGRESS.log` (do not commit it) and write `DONE` as its last line.
6. Your final message lists: files changed, test counts, the headline numbers, and anything you are unsure of.
