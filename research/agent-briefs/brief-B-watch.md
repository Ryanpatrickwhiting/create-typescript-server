# Brief B: live opportunity alerts (`src/arb/watch.ts`)

You are a coding subagent. You cannot see any prior conversation; everything you need is in this file.
Today is 2026-12-03. Platform: Windows 11, Node 24, Git Bash and PowerShell available.

- Your worktree (work only here): `C:\Users\Ryanp\Projects\wt-watch`, branch `task/watch-alerts` (already created,
  dependencies installed, `npm test` passes with 65 tests).
- The project lives in `research/` inside the worktree. Run all npm commands from `research/`.

## Background

`research/` is a read-only research project measuring price gaps between matched binary contracts on Kalshi and
Polymarket. Read these first (they are short):

- `research/src/types.ts` (BinaryBook, ContractPair, FeeModel)
- `research/src/arb/engine.ts` (`findArb`, `evaluateDirection`, `ArbFill`: depth-walked, fee-aware fills)
- `research/src/arb/scan.ts` (`feeModelFor`, the `eligible` rule, `scanLive`)
- `research/src/collector.ts` (how books are fetched in batches: `kalshi.getBooks(tickers)`, `polymarket.getBooks(tokenIds)`)
- `research/src/pairs/catalog.ts` (only the header comment and one or two entries; `PAIRS` has 80 pairs)

## Goal

Add `research/src/arb/watch.ts`: a long-running, alert-only watcher. It never trades.

Each cycle (default every 30 s, `--interval <seconds>`):

1. Take every pair that `scan.ts` would scan by default: both legs on `kalshi` or `polymarket`, and
   `resolution !== "materially_different"`. Never evaluate a pair's `unsafeDirections` (`findArb` already skips them).
2. Fetch all needed books with the two batch calls (one Kalshi batch, one Polymarket batch), in parallel.
3. For each pair with both books present, call `findArb` with the fee models from `feeModelFor` (cache them; do not
   refetch fee models every cycle) and `maxSkewMs` from `--max-skew` (default 5000).
4. A fill is an alert candidate when `netProfit >= --min-profit` (default 20, dollars) AND
   `annualizedReturn >= --min-annualized` (default 0.15). A fill whose `annualizedReturn` is null never qualifies.
5. De-duplicate: do not alert the same pair + direction again within `--cooldown` minutes (default 15) unless its
   net profit is at least 1.5 times the profit of the last alert for that key.
6. For each alert:
   - Append one JSON line to the log file (`--log`, default `data/alerts.log`, which is gitignored) containing: ISO
     time, pair id, topic, direction, a plain-words description of both legs (venue, market id, side, label), both
     VWAPs, contracts, capital (cost + fees), fees, net profit, net return, annualized return, days to settlement,
     settlement date (ISO), the pair's `resolution` rating and its full `resolutionDifferences` array (the caveats).
   - Print a readable multi-line version to the console.
   - Show a Windows desktop notification with a one-line summary (pair, net profit, annualized, capital). Best
     effort only: no new npm dependencies; spawn PowerShell (for example a `System.Windows.Forms.NotifyIcon` balloon
     or a toast) without blocking the loop, with a timeout, and never let a notification failure stop the watcher.
     Skip silently on non-Windows. `--no-notify` disables it.
7. Print one summary line per cycle (time, pairs evaluated, books fetched per venue, candidates, alerts sent, errors).
   Individual fetch errors are logged and skipped; the loop keeps running. `--once` runs one cycle and exits.

Also add `"watch": "tsx src/arb/watch.ts"` to the scripts in `research/package.json`.

Design requirements:

- Keep the decision logic in exported pure functions and unit-test them in `research/src/arb/watch.test.ts`
  (node:test, same style as `engine.test.ts`): threshold logic (both conditions, boundaries, null annualized),
  cooldown / 1.5x re-alert logic, and the alert record builder (all required fields present, capital = cost + fees).
- Guard the entry point the way `collector.ts` does (`pathToFileURL(process.argv[1]).href`), so importing the module
  in tests does not start the loop.
- The watcher must not open or write the SQLite database.
- Polymarket US is out of scope.

## Ground rules (mandatory)

- Read-only research. Never place orders, never authenticate to Kalshi or Polymarket trading APIs, never move money.
  Public, unauthenticated GET/POST market-data endpoints only (the ones the existing venue clients already use).
- Never fabricate or simulate data. Synthetic books are allowed only inside unit tests. Anything you present as
  market output in the report must be pasted from a real run. If a source fails, say so and skip it.
- No secrets in files or commits. Do not read any key files, credential stores or `.keys` folders on this machine.
- Do not weaken or delete existing tests. Do not add dependencies.
- File ownership: you may create or edit ONLY `research/src/arb/watch.ts`, `research/src/arb/watch.test.ts`,
  `research/package.json` (scripts section only) and `research/reports/watch.md`. Touch nothing else.
- Git: commit on `task/watch-alerts` in this worktree only. Do not push, do not open a PR, do not touch other
  branches or worktrees.

## Deliverables and definition of done

1. `npm run typecheck` and `npm test` both pass in `research/` (paste the final test summary in the report).
2. `npx tsx src/arb/watch.ts --once --no-notify` completes against the live public APIs and prints its cycle summary.
3. `research/reports/watch.md`: usage, the alert record format, how thresholds and de-duplication work, the verbatim
   output of the live `--once` run, and known limitations (legging risk, unmodelled costs, what was not tested).
4. Everything committed on `task/watch-alerts`.
5. Progress log: append one line per step as `HH:MM:SS <step> <status>` to
   `C:\Users\Ryanp\Projects\wt-watch\PROGRESS.log` (do not commit it) and write `DONE` as its last line.
6. Your final message lists: files changed, test counts, what the live run printed, and anything you are unsure of.
