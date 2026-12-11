# Gemini liquidity rewards, Test G

On December 9, 2026 UTC, Gemini listed **114 distinct pools worth $3,845 per day** across 148 events and 2,408 contracts. Crypto had 26 pools ($2,740), sports 80 ($915), commodities seven ($140) and politics one ($50). Published maker counts ranged from 0 to 14. They count accounts over seven score days through December 8. A zero cannot establish that a particular minute had no competition. [Rewards events](https://developer.gemini.com/rest-api/prediction-markets/rewards/list-liquidity-rewards-events.md)

The midpoint averages each contract’s global best bid and ask. An account needs its own bid and offer, each at least 100 contracts, at most $0.10 apart. The enabled config gives each eligible order `quantity / max(|price−midpoint|, 0.001)^2`. Scores add across sides and contracts. Gemini specifies neither a size cap nor a separate midpoint-distance cutoff. [Filing pp. 2–4](https://www.cftc.gov/filings/orgrules/rules10262636961.pdf#page=2) · [Program](https://developer.gemini.com/prediction-markets/liquidity-rewards-program.md) · [Config](https://api.gemini.com/v1/prediction-markets/liquidity-rewards/config)

The scoring day starts at 5 p.m. New York time. The pool divides equally among fixed-clock minutes with any tradable member contract. Each minute pays pro rata across all qualifying scores, including events sharing the pool. `pool_event_count` checks membership. Minutes without a qualifying account go unpaid without rollover or redistribution. Daily totals below $1 pay zero, otherwise Gemini rounds down to cents. Post-only contracts, contracted market makers and affiliates are excluded. Gemini may withhold or reverse rewards for misconduct, including prohibited automation, and may amend or terminate before October 31, 2027. [Filing pp. 1, 3–5](https://www.cftc.gov/filings/orgrules/rules10262636961.pdf)

Public books conceal ownership and arrive off the exchange clock. The scorer counts all displayed size within ten cents of midpoint as competition. Missing sibling books or unbounded depth beyond level 15 receive zero pool credit. Unknown eligible-minute counts use the whole exchange day. The simulation rejoins behind displayed size, caps through-fills at print size and suspends the inventory-increasing side at ±300 net. It marks fills at settlement or the last observed midpoint, time-weights resting and net inventory collateral, and groups results by series and UTC day. The no-rebate pass needs five recorded days, 30 series-days, positive total and mean, t ≥ 2.5, two-thirds positive days, ≤50% from one series and ≥0.1% daily on collateral. Missing series IDs preclude verification. Cuts use series, duration (≤1 hour or longer) and published makers (0–1, 2–4, 5+). [Test G](predeclared-2026-12-08-makers.md#test-g-gemini-predictions-liquidity-rewards-measured-forward-added-2026-12-09-about-0220-utc-before-any-book-was-recorded)

The standard maker fee is 0.0175 × quantity × price × (1−price), rounded up per fill. The September 2–December 31 waiver applies to eligible listings. The scorer requires a creation date within the promotion. The live rebate is 30% of the 0.07 taker formula, capped at 5% of fill notional and rounded down per fill, at 20–80¢ on contracts listed from March 18. The rebate guide’s standard-fee examples omit the waiver. Its June sports rate also differs from the API’s historical 50% until July 9 at 04:00 UTC. [Fees](https://www.gemini.com/fees/predictions) · [Waiver](https://developer.gemini.com/prediction-markets/maker-fee-free-trading-promo.md) · [Rebates](https://developer.gemini.com/prediction-markets/maker-rebate-program.md) · [Rates](https://api.gemini.com/v1/prediction-markets/maker-rebate/rates)

Five days after expiry, BTC05M2612040225 still returned its YES settlement and a trade. One active event retained a March settlement. The tape guide specifies seven calendar days despite a 90-day timestamp parameter limit. A five-day recording scored promptly fits that horizon. Older uncached tape is excluded. [Historical event](https://api.gemini.com/v1/prediction-markets/events/BTC05M2612040225) · [Trades](https://developer.gemini.com/trading/rest-api/market-data/list-trades.md)

The 15-minute proof reused timestamped event catalogs. Unsampled catalogs can lag. Pool refreshes and symbol-mode checks consumed book slots. Median sweeps touched 67.6% of daily dollars and covered every listed contract for 65.0%. Four retired symbols returned HTTP 400. Spacing requests by 1.2 seconds allowed 50/minute against Gemini’s 120/minute limit. The median level timestamp trailed receipt by 682 ms. Gemini calls it a dummy. Books supplied no sequence or verifiable age. [Rate limits](https://developer.gemini.com/rate-limit.md) · [Book](https://developer.gemini.com/trading/rest-api/market-data/get-current-order-book.md) · [Symbol mode](https://developer.gemini.com/trading/rest-api/market-data/get-symbol-details.md)

[Coverage-only smoke output](../../../research-ideas-data/gemini-rewards/proof-20261209/final-smoke.txt)

```text
59 contracts, 548 snapshots, 170 open and joinable (171 within spread)
489 intervals, seconds min/p50/p95/max 18.408/59.722/181.856/301.49, 28 gaps over 180s
Zero published makers in 152 event-minutes across 16 clock minutes
67 prints, 59 tapes, 31 event lookups, 33 settled contracts, 0 history failures
15 sweeps, books min/p50/p95/max 15/40/44/44, seconds 31.535/58.068/59.662/59.662
```

From `research/`, set the directory, start recording, then score after stopping the recorder.

```powershell
$g = 'C:\Users\Ryanp\Projects\research-ideas-data\gemini-rewards'
node --import tsx src/gemrewards/recorder.ts --out "$g\test-g" --duration 0 --min-free-gb 9 --max-gb 2
node --import tsx scripts/gem-rewards/score.ts "$g\test-g" "$g\test-g-cache"
node --import tsx scripts/gem-rewards/score.ts "$g\proof-20261209\final-books" "$g\proof-20261209\final-work" --smoke
```

## Check by the main agent (2026-12-09)

- `npm run typecheck` passes and the 11 unit tests in `src/gemrewards/` pass. No process of the build run was left.
- I read `src/gemrewards/rules.ts` against the Test G text: the newcomer joins the best bid and offer with 100
  contracts only when the inside spread is within 10 cents; a side is suspended at 300 net; fills come from prints
  on the opposite side at or through the price, behind the displayed size, and a trade through is capped at the
  print; every displayed order within 10 cents of the midpoint counts as a competitor; a pool with a missing
  sibling book earns nothing for that minute; the pass rule is as declared, with the ordinary t over series-days
  as the test statistic and a series-clustered t reported beside it.
- Two things from Codex's reading matter for interpreting any result: the published "qualifying makers" figure
  counts accounts over the last seven scoring days, not makers present in a given minute; and Gemini's rules let it
  withhold or reverse rewards for misconduct, which it defines to include prohibited automation.
- Coverage is partial by design: one request per 1.2 seconds reaches about 50 of 2,408 contracts a minute, chosen
  by pool size, which in the proof touched about two thirds of the pool dollars. The proof also had gaps of over
  three minutes when pool refreshes took book slots; those minutes earn nothing in the simulation.
- The recorder for the test was started on 2026-12-09 at about 03:05 UTC as a process of this session (not a
  scheduled task), writing outside the repository to `research-ideas-data/gemini-rewards/test-g`, capped at 2 GB.
  It stopped at 06:29 UTC that day and has run since 20:54 UTC as the scheduled task
  `PredictionMarketGeminiRewardRecorder`. Earliest scoring is December 15.
- Gaps since then, from the recorder's own log (UTC, 2026-12-11): 14:46 to 14:52, 17:08 to 17:27, 19:38 to 19:52, 20:45 to 20:52 and 21:15 to 21:25, about 57 minutes in all. All but the first coincide with free space falling below this recorder's 9 GB stop level when Windows' page file grew; the cause of the first was not logged. Since 21:24 the recorder runs with a 5 GB stop level (see `AGENTS.md`). Minutes without a book earn nothing in the simulation, as declared. On restart the recorder re-lists the pools, so a restart costs about three minutes beyond the outage itself.
