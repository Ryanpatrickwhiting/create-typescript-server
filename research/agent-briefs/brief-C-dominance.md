# Brief C: payoff-matrix ("dominance") evaluator

You are a coding subagent. You cannot see any prior conversation; everything you need is in this file.
Today is 2026-12-03. Platform: Windows 11, Node 24, Git Bash and PowerShell available.

- Your worktree (work only here): `C:\Users\Ryanp\Projects\wt-dominance`, branch `task/dominance` (already created,
  dependencies installed, `npm test` passes with 65 tests).
- The project lives in `research/` inside the worktree. Run all npm commands from `research/`.
- Database: a read copy is at `C:\Users\Ryanp\Projects\research-db-copy\research.db` (about 2 GB, order-book
  snapshots since 2026-12-01). For any `--db` run set `RESEARCH_DB` to that path. Never open
  `C:\Users\Ryanp\Projects\create-typescript-server\research\data\research.db`: a collector is writing it.

## Background

`research/` is a read-only research project measuring price gaps between matched binary contracts on Kalshi and
Polymarket. Read these first:

- `research/src/types.ts`
- `research/src/arb/engine.ts` and `engine.test.ts` (`evaluateDirection`, `findArb`, `bucketSetYesArb`, `LadderWalker`)
- `research/src/arb/scan.ts`
- `research/scripts/shutdown-dominance.ts`
- `research/src/pairs/catalog.ts`: the header comment, the `shutdown-2026dec12` pair, and `PAIR_GROUPS` at the bottom

Today the engine assumes every structure is "two legs that pay exactly $1 between them". Two real cases do not fit:

1. **Dominance pairs.** `shutdown-2026dec12` is rated `materially_different`: Kalshi YES (shut down at 10am Dec 12)
   implies Polymarket YES (a shutdown starts by Dec 12), but not the reverse. Buying Kalshi NO + Polymarket YES pays
   $1 if both are YES, $1 if both are NO, $2 if Kalshi NO and Polymarket YES. The only losing state (Kalshi YES,
   Polymarket NO) is judged essentially impossible. `scripts/shutdown-dominance.ts` approximates this by calling
   `evaluateDirection` and adding a sentence about the $2 state.
2. **Bucket sets.** For a mutually exclusive, exhaustive set of outcomes (`PAIR_GROUPS`), buying YES on every bucket
   (choosing the cheaper venue per bucket) pays $1. `bucketSetYesArb` handles this top-of-book only, with no depth.

## Goal

Add `research/src/arb/dominance.ts`: a general evaluator over an explicit payoff matrix, with depth walking and fees.

- A **structure** is a list of legs (each: a contract ref, side YES or NO to buy, its book, its fee model) and a list
  of **states of the world**. Each state gives, for every leg, whether that leg pays $1 or $0, and is marked either
  possible or excluded (with the reason it is judged impossible). All legs are bought in equal quantity.
- The **guaranteed payoff** per unit is the minimum, over possible states, of the sum of leg payoffs.
- The evaluator walks all legs' ladders together and returns the size with the highest guaranteed net profit
  (guaranteed payoff x size - premium - fees), or null if none is positive. Keep the engine's semantics exactly:
  walk in whole price levels (or `step`), continue while the marginal gross edge is positive, evaluate fees on the
  cumulative fill at each leg's VWAP with the fee model's own rounding, never stop early on a non-improving chunk,
  honour `maxContracts`.
- The result reports: contracts, premium, fees, guaranteed net profit, net return, annualized return (same
  convention as `ArbFill`), per-leg VWAP and levels used, and the payoff and net profit in EVERY state (so upside
  states such as the $2 shutdown state, and excluded states with their loss, are visible).

Builders (names are suggestions):

- `pairStructure(pair, direction)`: the ordinary equivalent-pair trade. For any books and fee models,
  `evaluateStructure(pairStructure(...))` must return the same contracts, cost, fees and net profit as
  `evaluateDirection` (including `b.inverted` pairs). Prove it with tests.
- `dominanceStructure(pair)`: for a pair declaring an implication. Add an optional field to `ContractPair` in
  `types.ts`, for example `dominance?: { implies: "a_implies_b" | "b_implies_a"; excludedState: string }`, and set it
  ONLY on `shutdown-2026dec12` (a = Kalshi implies b = Polymarket; take the wording of the excluded state from that
  pair's existing `resolutionDifferences`). Do not reclassify or annotate any other pair.
- `bucketSetStructure(...)`: buy YES on every bucket of a group, cheapest venue per bucket at each step of the walk
  or, simpler and acceptable, per-bucket venue chosen from the merged ladder of both venues. One state per bucket
  (that bucket YES, all others NO). If a venue used for some leg is not exhaustive for the group
  (`PairGroup.exhaustive[venue] === false`) or the group has `allBucketsIncluded === false`, add the possible state
  "no listed bucket resolves YES" so the guaranteed payoff is $0 and the evaluator reports no guaranteed fill. Do not
  hide that case; the report should show what the fill would be if that state were excluded, clearly labelled.

Then:

- `scan.ts`: in `--live` and `--db`, additionally evaluate (a) pairs with a `dominance` declaration and (b) every
  `PAIR_GROUPS` bucket set, and print them in clearly separated sections labelled DOMINANCE and BUCKET SET. Output
  and numbers for ordinary pairs must not change. For `--db`, bucket sets need books for all legs within the skew
  window of one another; skip snapshots where any leg is missing. Printing is enough; do not add database tables.
- `scripts/shutdown-dominance.ts`: use `dominanceStructure` and print the guaranteed floor and each state's payoff.
- Tests in `research/src/arb/dominance.test.ts` (node:test): parity with `evaluateDirection` on several synthetic
  books including an inverted pair and multi-level depth; a dominance structure (floor $1, upside $2, excluded state
  shown with its loss); a three-bucket set with depth where the optimum is in the middle of the ladders; a
  non-exhaustive set returning no guaranteed fill; fee rounding parity using `kalshiFeeModel`.

## Ground rules (mandatory)

- Read-only research. Never place orders, never authenticate to Kalshi or Polymarket trading APIs, never move money.
- Never fabricate or simulate data. Synthetic books are allowed only inside unit tests. Anything you present as
  market output in the report must be pasted from a real run. If a source fails, say so and skip it.
- No secrets in files or commits. Do not read any key files, credential stores or `.keys` folders on this machine.
- Do not weaken or delete existing tests; `engine.test.ts` must pass unchanged. Do not add dependencies.
- File ownership: you may create or edit ONLY `research/src/arb/dominance.ts`, `research/src/arb/dominance.test.ts`,
  `research/src/arb/scan.ts`, `research/src/arb/engine.ts` (only to export or reuse helpers; behaviour unchanged),
  `research/src/types.ts` (the one optional field), `research/src/pairs/catalog.ts` (the one field on
  `shutdown-2026dec12`), `research/scripts/shutdown-dominance.ts`, `research/reports/dominance.md`. Not `package.json`.
- Git: commit on `task/dominance` in this worktree only. Do not push, do not open a PR, do not touch other branches
  or worktrees.

## Deliverables and definition of done

1. `npm run typecheck` and `npm test` pass in `research/`.
2. `npx tsx src/arb/scan.ts --live` and `npx tsx scripts/shutdown-dominance.ts` run against the live public APIs.
   A `--db --skew 3000` run with `RESEARCH_DB` set to the copy completes (it takes several minutes; that run rewrites
   `arb_observations` in the copy, which is fine).
3. `research/reports/dominance.md`: the payoff-matrix model, how each builder maps to it, the parity argument, the
   verbatim DOMINANCE and BUCKET SET sections from the live run and the summary lines from the `--db` run, and
   limitations (equal-size legs only, legging risk, excluded-state judgement).
4. Everything committed on `task/dominance`.
5. Progress log: append one line per step as `HH:MM:SS <step> <status>` to
   `C:\Users\Ryanp\Projects\wt-dominance\PROGRESS.log` (do not commit it) and write `DONE` as its last line.
6. Your final message lists: files changed, test counts, the headline numbers from the real runs, and anything you
   are unsure of.
