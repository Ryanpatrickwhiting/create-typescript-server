# Brief G: independent cold review of the arbitrage engine, fee models and gap-confirmation script

You are a review subagent. You cannot see any prior conversation; everything you need is in this file.
Today is 2026-12-03. Platform: Windows 11, Node 24.

- Your worktree: `C:\Users\Ryanp\Projects\wt-review`, branch `task/engine-review`. The project is in `research/`
  inside it; dependencies are installed and `npm test` passes there (65 tests).

## Goal

Find defects in these three files. Review the code, not anyone's conclusions:

1. `research/src/arb/engine.ts` (depth-walking cross-venue arbitrage evaluation)
2. `research/src/venues/fees.ts` (Kalshi and Polymarket fee models)
3. `research/scripts/confirm-gaps.ts` (matches Polymarket taker trades against Kalshi minute quotes)

You may read whatever else in `research/src` you need to understand them (`types.ts`, `venues/*.ts`, `lib/*.ts`,
the existing tests). Do NOT read anything under `research/reports/` or `research/HANDOFF.md`: the point is an
opinion that is not anchored on the authors' findings.

Look for, at least:

- Arithmetic and sign errors: YES/NO conversion, `inverted` pairs, the two directions, cost, fees, net profit,
  net return, annualization, days to settlement.
- Depth walking: level consumption, partial levels, `step`, `maxContracts`, the stopping rule, whether the reported
  optimum can be missed or overstated, floating-point accumulation.
- Fees: formula versus each venue's published schedule, rounding (per order versus per contract), maker versus
  taker, fee applied to the right price (the price of the side actually bought), fees on the NO leg, multiplier and
  exponent handling. Where you can reach a primary source (Kalshi fee schedule, Polymarket fee docs), check the
  formula against it and cite the URL; otherwise write "unverified".
- Time handling: snapshot skew, bar timestamps (bar END time convention), as-of joins, look-ahead bias, time zones,
  stale forward-filled quotes being treated as live.
- `confirm-gaps.ts`: whether a counted "edge" could be an artifact (trade side inference, Kalshi quote staleness,
  double counting of trades, fee constants that differ from `fees.ts`, annualization, size).
- Anything that would make a reported profit larger than what was actually obtainable.

## How to report a finding

Write `research/reports/review-engine-fees.md` with one section per finding, most severe first:

- Location: `file:line`.
- Severity: `wrong-number` (changes a reported figure), `edge-case` (wrong only on unusual input), or `clarity`.
- Claim: what is wrong, in one or two sentences.
- Failing scenario: concrete inputs and the wrong output versus the correct one. Wherever possible, demonstrate it
  with a small script or test that you actually ran, and paste the command and its real output. Put such scratch
  scripts in `research/scratch-review/` (create it) and leave the source files unmodified.
- Confidence: high / medium / low, and what would settle it.

End with: a list of things you checked and found correct, and a list of things you could not check.
If you find nothing wrong in an area, say so plainly. Do not pad the report with style remarks.

## Ground rules (mandatory)

- Read-only research. Never place orders, never authenticate to Kalshi or Polymarket trading APIs, never move money.
- Never fabricate or simulate data or outputs. Every output you paste must come from a command you ran. Synthetic
  books are fine inside your scratch tests, labelled as synthetic.
- Do not use the SQLite database at all, and do not run `confirm-gaps.ts` or the collector.
- No secrets in files or commits. Do not read any key files, credential stores or `.keys` folders on this machine.
- Do not modify any file under `research/src` or `research/scripts`. You may create only
  `research/reports/review-engine-fees.md` and files under `research/scratch-review/`.
- Git: commit those files on `task/engine-review` in this worktree only. Do not push, do not open a PR, do not
  touch other branches or worktrees. Do not install packages.

## Definition of done

- The report exists, every finding has a location, a scenario and a confidence, and demonstrated findings include
  the real command output.
- Progress log: append one line per step as `HH:MM:SS <step> <status>` to
  `C:\Users\Ryanp\Projects\wt-review\PROGRESS.log` (do not commit it) and write `DONE` as its last line.
- Your final printed message lists the findings by severity and the three you are most confident in.
