# Live opportunity watcher

Run from `research/`. The watcher compares public Kalshi and Polymarket order books and records qualifying fills against displayed depth. It uses public market data only and keeps its state in memory. Its only application output file is the alert log.

```sh
npm run watch
npm run watch -- --once --no-notify
npm run watch -- --interval 60 --min-profit 50 --min-annualized 0.20 --cooldown 30 --max-skew 3000 --log data/alerts.log
```

| Option | Default | Meaning |
| --- | --- | --- |
| `--interval` | 30 | Seconds between cycle starts. Cycles run serially. If a cycle overruns, the next starts immediately. |
| `--max-skew` | 5000 | Maximum difference in milliseconds between the local receive times of the two books. |
| `--min-profit` | 20 | Minimum net profit in dollars across the whole fill. |
| `--min-annualized` | 0.15 | Minimum simple annualized return. Enter 0.15 for 15%. |
| `--cooldown` | 15 | Minutes to suppress a repeat alert for the same pair and direction. Zero disables suppression. |
| `--log` | `data/alerts.log` | UTF-8 JSON Lines file, appended on each alert. Relative paths start at the working directory. |
| `--once` | off | Exit after one cycle. Use Ctrl+C to stop continuous polling. |
| `--no-notify` | off | Disable the Windows desktop balloon. Console and file alerts still run on every platform. |

## When an alert fires

The watcher uses catalog pairs with two supported legs and a resolution rating of `identical` or `equivalent_with_caveats`. It obtains each contract’s taker fee model from the scanner’s cache before sampling the books. Failed lookups are retried on later cycles. One batch call per venue runs in parallel, with each client splitting large batches into HTTP requests. Missing books and fee errors are reported, and only pairs with both books and both fee models reach `findArb`. The engine enforces the skew limit and skips the pair’s unsafe directions.

Both thresholds are inclusive and use unrounded values. The engine estimates net profit as the matched payout minus both legs’ premiums and taker fees. It divides profit by capital to get net return, then multiplies by 365 divided by days to settlement to annualize it. A null annualized return, including settlement one hour away or closer, always disqualifies the fill.

The first qualifying fill for each pair ID and direction alerts immediately. During cooldown, another fill must reach **1.5 times the net profit of the last alert**. Each successful log append resets the time and profit for that key. Suppressed candidates leave both values alone. At the exact expiry, the ordinary thresholds suffice. Cooldown history and cached fees last for the process lifetime.

## JSON Lines record

| Field | Contents |
| --- | --- |
| `time`, `pairId`, `topic`, `direction` | UTC ISO alert time, catalog ID and topic, and engine direction (`yesA_noB` or `noA_yesB`). |
| `legA`, `legB` | Each object contains `venue`, `marketId`, `label`, the actual `side` to buy, a plain-language `description`, and `vwap` in dollars per contract. For an inverted pair the two sides can match. |
| `contracts`, `capital`, `fees`, `netProfit` | Matched quantity on each leg, total premiums plus both taker fees in dollars, those fees in dollars, and estimated dollar profit at settlement. |
| `netReturn`, `annualizedReturn` | Unrounded decimal ratios. The console displays percentages. |
| `daysToSettlement`, `settlesAt` | Fractional days from the later book timestamp to the catalog settlement time, and that settlement time in UTC ISO format. |
| `resolution`, `resolutionDifferences` | Catalog rating and the complete array of caveats, in catalog order. |

The cycle summary counts completed pair evaluations, unique books received per venue, threshold candidates before cooldown, successfully logged alerts, and errors. An evaluated pair can yield zero fills, including when its book timestamps exceed the skew limit. Desktop delivery is best effort.

## Live verification

Verbatim output from `npx tsx src/arb/watch.ts --once --no-notify` (stdout and stderr).

```text
  ! polymarket:489409714082353947387940725271905806259986890460785495433989588323624026112 missing from book batch
  ! polymarket:764429847253980819923663779962503328496654182296790229499018237599318802432 missing from book batch
  ! polymarket:115462087336983275104521488923966022755348986822352694745153736621832003960847 missing from book batch
  ! polymarket:730617716873812282689819685902034696188848616293935537611752698176606306304 missing from book batch
  ! polymarket:101639751789549589765350117072740510018809594718571111931328241076831078702528 missing from book batch
2026-12-03T16:21:43.004Z evaluated=58/63 kalshi=63/63 polymarket=58/63 candidates=0 alerts=0 errors=5
```

Polymarket omitted five requested tokens. The batch response did not give a reason. A separate two-cycle live check observed 131 fee-metadata HTTP requests on the first cycle and zero on the second. Both cycles made four book HTTP requests.

## Test results

`npm run typecheck` passed. The final `npm test` summary follows.

```text
ℹ tests 72
ℹ suites 8
ℹ pass 72
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3653.3717
```

## Interpretation and limits

- The legs can move independently between observation and execution. Displayed size can disappear before either leg fills. The skew limit measures local receive times, which cannot establish simultaneous executable liquidity.
- The payout assumes complementary settlement. Read the two labels and all resolution differences. A rule divergence can change the payout, and a settlement dispute can tie up capital longer than the catalog date implies.
- The estimate includes modeled taker fees. Transfers, funding costs, extra slippage, position limits and venue access restrictions can affect achievable returns. Restart the watcher to pick up changes in fee schedules.
- The default-threshold live run did not exercise file or console delivery of a qualifying alert. Unit tests cover the JSON record and suppression boundaries. The PowerShell script passed a syntax check. Visible desktop delivery and long-duration unattended operation were not tested.
