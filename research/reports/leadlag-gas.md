# Does the gasoline future lead Kalshi's weekly gas-price contract?

Run on 2026-12-04. This is the first test of a "related market moves first, the other follows later" idea, as
opposed to the same contract quoted in two places.

## Result

**The delayed link is real, and Kalshi has already priced about 90% of it.** Over 41 weeks (March to November
2026), each $1.00 move in the front-month gasoline future over ten trading days was followed by a $0.325 move in
AAA's national average over the contract's week (t = 5.9, R² 0.48). Five days before the contract closed, Kalshi's
ladder had already moved $0.292 of that (t = 7.1). What was left for someone trading on the future was $0.033 per
$1.00, with t = 1.31. The rule fixed before the data was read required |t| of 2.5 or more and agreement in both
halves of the sample, so this is **no lead**.

| Regression on the future's 10-day change, t = 120 hours before the close | Slope | Newey-West t | R² | Weeks |
|---|---|---|---|---|
| AAA's change over the week | 0.325 | 5.89 | 0.475 | 41 |
| Kalshi's implied median minus last Monday's AAA | 0.292 | 7.09 | 0.564 | 41 |
| AAA's Monday figure minus Kalshi's implied median (what is left) | 0.033 | 1.31 | 0.038 | 41 |
| the same, first half | 0.061 | 1.80 | 0.109 | 20 |
| the same, second half | −0.002 | −0.09 | 0.000 | 21 |

## What was done

- Kalshi's weekly contract (`KXAAAGASW`) settles on AAA's national average for regular each Monday. Every settled
  event since October 2023 was fetched with hourly bid/ask candles (`scripts/leadlag-gas/fetch.ts`). A ladder of
  strikes exists only from March 2026; before that each week listed one threshold, which is why 93 of the 134
  consecutive weeks could not give an implied median.
- Kalshi's implied median is the level where the ladder of "above K" contracts crosses 50%.
- The future is Yahoo's `RB=F` daily settlement, using only bars known at the time.
- The pass rule is in the header of `scripts/leadlag-gas/analyze.ts` and was committed before the data was read.

## Corrections made along the way

- The first download kept only the 12 strikes nearest the previous Monday's value. After a large weekly move the
  ladder then no longer straddled 50%, which dropped exactly the weeks with the biggest moves (19 usable weeks).
  The run above uses every strike (41 weeks).
- The single-contract variant (one contract per week nearest 50%, 115 weeks) was added after the first run and
  before it was itself run. Its slope is 0.185 with t = 1.27: also nothing.

## Secondary numbers (they cannot rescue the primary test)

- Two days before the close the sign flips: slope −0.016, t = −3.07 (43 weeks). That is an overshoot of about half
  a cent of gas price for a typical futures move, against strikes 2 cents apart. Not tradable; worth a second look
  only if more weeks confirm it.
- Contracts priced near 50% five days out settled YES about 10 points less often than their price (intercept
  −0.106 over 115 weeks). Most of those weeks are from 2024 and 2025, when one threshold was listed per week; it
  was not a pre-declared test and may reflect how those thresholds were chosen.

## What this says about the wider idea

A lag between two related prices is not an edge if the slower one is itself a traded market whose participants can
see the faster one. The places where a delayed link might still pay are where the follower is thinly traded: the
same test is worth running on Kalshi's monthly gas contract, on "make the playoffs" contracts after game results,
and on the Fed-decision ladder after data releases (the Dec 10 CPI release is already being recorded).
