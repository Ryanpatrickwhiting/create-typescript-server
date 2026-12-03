# Can a crossed book be closed before settlement?

With one open position per pair, next-snapshot fills and full API fees, **18 of 57 positions closed early** at or above their locked-in entry profit. The median early exit took **6.11 hours**. Those exits earned $38.70 in the replay. The other 39 positions contributed $34.37 of modeled settlement profit, for $73.07 in total.

Holding every entry to settlement under the same timing and cap produced 46 entries and $29.48. Early exits freed slots for further entries. Across those different trades, capital use went from 542,459 to 566,568 dollar-days. Same-snapshot execution at the full-profit target gave 19 early exits from 60 entries and $66.61 total. A delay can change both the size and the price of a fill.

## Coverage

The copy spans **2026-12-01 22:37:50.386 to 2026-12-03 22:40:00.000 UTC**. The 616,253 matched observations cover 91 eligible pairs. Each count belongs to a pair, so different pairs can contribute observations and gaps at the same clock time. First and last use the later stored timestamp of each match. A gap is a stretch of more than five minutes between consecutive matches for one pair.

| Kalshi counterparty | Pairs | First UTC | Last UTC | Pair matches | Pair gaps >5 min |
|---|---|---|---|---|---|
| Polymarket international | 64 | 2026-12-01 22:37:50.386 | 2026-12-03 22:39:58.151 | 551,681 | 37 |
| Polymarket US | 27 | 2026-12-02 21:23:11.964 | 2026-12-03 22:40:00.000 | 64,572 | 0 |
| All | 91 | 2026-12-01 22:37:50.386 | 2026-12-03 22:40:00.000 | 616,253 | 37 |

Median spacing between consecutive matches was 19.996 seconds internationally and 20.004 seconds for US pairs. The sample covers about 2 days. Annualized figures describe capital use within this replay. The history is too short to estimate a future annual return.

## How the replay works

- **Entry.** For each A snapshot, choose the nearest B timestamp within 5,000 ms, taking the later B on a tie, as in `scanDb`. At the later timestamp, choose the fill with the greatest total net profit among the safe directions returned by `findArb`. The entry size comes from its depth walk, capped at 1,000 paired contracts. Its locked profit is the assumed $1 payout per contract less premium and both taker fees. The threshold here is $0 per contract and the engine requires a positive net fill.

- **Timing and repeat entries.** `same` uses the signal snapshot. `next` recomputes the size, price and fees for the signaled direction at the very next matched snapshot, even across a gap. A missing next match or a fill below threshold expires the signal. Once filled, that direction stays blocked until a later observed match has no net-positive fill in that direction. The open-position cap applies separately to each pair.

- **Unwind.** Starting at the next match after entry, sell native YES into YES bids and native NO at one minus the YES asks. Walk both ladders for the entire position. If either leg lacks depth or the net target is missed, keep the whole position open. Pay taker fees using `orderFee` on the prices and sizes actually taken on each leg. Kalshi rounds once per modeled order. Early P&L equals sale proceeds less exit fees, entry premium and entry fees. Exit on the first qualifying match at 1×, 0.5× or 0× entry profit. Hold uses settlement only.

- **Depth and capital.** Oldest open positions get first use of a match. Successful exits consume depth before new entries. If two matches reuse a B snapshot, its remaining depth carries forward. Each policy is an independent replay. Capital equals the premium and fees paid at entry. Every position still open at the end receives its locked profit at the catalog’s `settlesAt`, with capital committed until then. Those settlement payouts are assumptions about future events.

- **Measurement.** Contracts count matched units once across the two legs. Capital-days sum entry capital multiplied by fractional days held. Annualized return is 365 × total P&L ÷ total capital-days. The median weights each early-exited position once. A dash means the denominator was zero or there were no early exits.

## International results

The international December FOMC pairs, including `fed-2026dec-anyhike`, had 4 next-fill entries with a one-position cap. The January pairs had 5. At the full-profit target, 0 of those positions closed early. At half the target, 1 January position closed early and January’s combined P&L was $4.23, versus $6.28 at the full target.

| Fill | Open cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| same | 1 | Hold | 44 | 0 | 44 | 9,750 | 31.74 | 524,734.35 | 2.21% | — |
| same | 1 | 1× | 55 | 18 | 37 | 13,560.99 | 66.59 | 533,055.47 | 4.56% | 6.1162 |
| same | 1 | 0.5× | 56 | 21 | 35 | 13,732.99 | 48.50 | 487,152.20 | 3.63% | 4.6202 |
| same | 1 | 0× | 56 | 21 | 35 | 13,732.99 | 40.40 | 487,151.18 | 3.03% | 4.6202 |
| same | 5 | Hold | 167 | 0 | 167 | 34,471.69 | 97.43 | 1,478,302.70 | 2.41% | — |
| same | 5 | 1× | 202 | 63 | 139 | 42,130.99 | 183.11 | 1,405,255.18 | 4.76% | 5.4892 |
| same | 5 | 0.5× | 204 | 70 | 134 | 42,231.35 | 149.23 | 1,357,455.79 | 4.01% | 5.0547 |
| same | 5 | 0× | 211 | 78 | 133 | 43,907.21 | 133.26 | 1,356,677.33 | 3.59% | 4.2994 |
| next | 1 | Hold | 43 | 0 | 43 | 10,683.48 | 29.48 | 542,441.91 | 1.98% | — |
| next | 1 | 1× | 53 | 17 | 36 | 14,712.62 | 73.07 | 566,523.42 | 4.71% | 7.6066 |
| next | 1 | 0.5× | 54 | 20 | 34 | 14,884.62 | 58.93 | 520,618.78 | 4.13% | 6.1106 |
| next | 1 | 0× | 54 | 20 | 34 | 14,884.62 | 43.72 | 520,602.44 | 3.07% | 6.1106 |
| next | 5 | Hold | 156 | 0 | 156 | 34,334.43 | 104.92 | 1,415,172.25 | 2.71% | — |
| next | 5 | 1× | 186 | 56 | 130 | 41,754.45 | 204.35 | 1,356,612.62 | 5.50% | 6.518 |
| next | 5 | 0.5× | 189 | 65 | 124 | 41,874.84 | 172.95 | 1,305,532.51 | 4.84% | 6.0798 |
| next | 5 | 0× | 194 | 71 | 123 | 42,313.42 | 101.47 | 1,246,942.42 | 2.97% | 4.9984 |

## Polymarket US results

At the full-profit target with next-snapshot fills and one open slot, US pairs produced **$0.002590** under full API fees (1 early exit from 4 entries) and **$0.230837** with the rebate (2 early exits from 6 entries). The fee model applies the 70% rebate as an effective fee reduction. The actual rebate is credited later.

**Quote freshness affects both US tables.** The exchange serves its public book through a CDN with `max-age=30`. Before 2026-12-03 18:51:53 UTC, the collector stored local receive time and US quotes could already be 30 seconds old. From that instant, the timestamp records the CDN copy time to whole seconds, and repeated reads of a cached copy produce one row. Of the 64,572 eligible US pair matches, 54,668 used pre-change US timestamps and 9,904 used later ones. A stale US quote can appear crossed against an already-moved Kalshi price, especially just after a release. The replay uses the stored timestamps throughout. Kalshi and international Polymarket quotes were live throughout.

### Full API fee

| Fill | Open cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| same | 1 | Hold | 4 | 0 | 4 | 28.42 | 0.023373 | 69.85 | 12.21% | — |
| same | 1 | 1× | 5 | 1 | 4 | 29.36 | 0.023451 | 96.48 | 8.87% | 1.4228 |
| same | 1 | 0.5× | 5 | 1 | 4 | 29.39 | 0.023393 | 97.35 | 8.77% | 1.3338 |
| same | 1 | 0× | 5 | 1 | 4 | 29.39 | 0.023333 | 97.35 | 8.75% | 1.0727 |
| same | 5 | Hold | 8 | 0 | 8 | 29.69 | 0.024266 | 106.95 | 8.28% | — |
| same | 5 | 1× | 8 | 1 | 7 | 29.66 | 0.024266 | 105.20 | 8.42% | 1.4228 |
| same | 5 | 0.5× | 8 | 1 | 7 | 29.69 | 0.024208 | 106.08 | 8.33% | 1.3338 |
| same | 5 | 0× | 8 | 1 | 7 | 29.69 | 0.024148 | 106.08 | 8.31% | 1.0727 |
| next | 1 | Hold | 3 | 0 | 3 | 1.91 | 0.002509 | 17.04 | 5.37% | — |
| next | 1 | 1× | 4 | 1 | 3 | 2.88 | 0.002590 | 44.54 | 2.12% | 1.4172 |
| next | 1 | 0.5× | 4 | 1 | 3 | 2.88 | 0.002530 | 44.54 | 2.07% | 1.3283 |
| next | 1 | 0× | 4 | 1 | 3 | 2.88 | 0.002470 | 44.54 | 2.02% | 1.0671 |
| next | 5 | Hold | 6 | 0 | 6 | 3.08 | 0.003254 | 51.23 | 2.32% | — |
| next | 5 | 1× | 6 | 1 | 5 | 3.08 | 0.003257 | 50.35 | 2.36% | 1.4172 |
| next | 5 | 0.5× | 6 | 1 | 5 | 3.08 | 0.003197 | 50.35 | 2.32% | 1.3283 |
| next | 5 | 0× | 6 | 1 | 5 | 3.08 | 0.003137 | 50.35 | 2.27% | 1.0671 |

### API fee with rebate

| Fill | Open cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| same | 1 | Hold | 5 | 0 | 5 | 183.34 | 0.193653 | 893.13 | 7.91% | — |
| same | 1 | 1× | 7 | 2 | 5 | 193.34 | 0.194549 | 1,156.43 | 6.14% | 2.027 |
| same | 1 | 0.5× | 8 | 3 | 5 | 193.44 | 0.194309 | 1,155.58 | 6.14% | 1.8006 |
| same | 1 | 0× | 8 | 3 | 5 | 199.47 | 0.197262 | 1,331.98 | 5.41% | 1.0727 |
| same | 5 | Hold | 14 | 0 | 14 | 441.14 | 0.349863 | 8,423.49 | 1.52% | — |
| same | 5 | 1× | 14 | 2 | 12 | 440.17 | 0.349863 | 8,366.97 | 1.53% | 2.027 |
| same | 5 | 0.5× | 15 | 3 | 12 | 440.27 | 0.350058 | 8,366.10 | 1.53% | 1.8006 |
| same | 5 | 0× | 15 | 3 | 12 | 440.27 | 0.349406 | 8,366.09 | 1.52% | 1.0727 |
| next | 1 | Hold | 5 | 0 | 5 | 245.38 | 0.230003 | 2,703.59 | 3.11% | — |
| next | 1 | 1× | 6 | 2 | 4 | 246.35 | 0.230837 | 2,702.82 | 3.12% | 2.0214 |
| next | 1 | 0.5× | 7 | 3 | 4 | 246.45 | 0.230372 | 2,702.85 | 3.11% | 1.7951 |
| next | 1 | 0× | 7 | 3 | 4 | 252.48 | 0.233525 | 2,879.24 | 2.96% | 1.0671 |
| next | 5 | Hold | 12 | 0 | 12 | 305.38 | 0.266499 | 4,450.92 | 2.19% | — |
| next | 5 | 1× | 12 | 2 | 10 | 305.38 | 0.266533 | 4,421.80 | 2.20% | 2.0214 |
| next | 5 | 0.5× | 13 | 3 | 10 | 305.48 | 0.266704 | 4,421.80 | 2.20% | 1.7951 |
| next | 5 | 0× | 13 | 3 | 10 | 305.48 | 0.266052 | 4,421.80 | 2.20% | 1.0671 |

## All-pair totals

Each fee scenario includes the international results once. These sums combine independent pair replays. Pairs sharing a venue contract can compete for the same depth and capital in an actual portfolio.

### Full API fee

| Fill | Open cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| same | 1 | Hold | 48 | 0 | 48 | 9,778.42 | 31.76 | 524,804.20 | 2.21% | — |
| same | 1 | 1× | 60 | 19 | 41 | 13,590.35 | 66.61 | 533,151.95 | 4.56% | 4.6202 |
| same | 1 | 0.5× | 61 | 22 | 39 | 13,762.38 | 48.52 | 487,249.56 | 3.63% | 4.3882 |
| same | 1 | 0× | 61 | 22 | 39 | 13,762.38 | 40.42 | 487,248.53 | 3.03% | 4.3882 |
| same | 5 | Hold | 175 | 0 | 175 | 34,501.38 | 97.45 | 1,478,409.65 | 2.41% | — |
| same | 5 | 1× | 210 | 64 | 146 | 42,160.65 | 183.13 | 1,405,360.38 | 4.76% | 5.0547 |
| same | 5 | 0.5× | 212 | 71 | 141 | 42,261.04 | 149.25 | 1,357,561.86 | 4.01% | 4.6202 |
| same | 5 | 0× | 219 | 79 | 140 | 43,936.9 | 133.29 | 1,356,783.41 | 3.59% | 4.1561 |
| next | 1 | Hold | 46 | 0 | 46 | 10,685.39 | 29.48 | 542,458.95 | 1.98% | — |
| next | 1 | 1× | 57 | 18 | 39 | 14,715.5 | 73.07 | 566,567.96 | 4.71% | 6.1106 |
| next | 1 | 0.5× | 58 | 21 | 37 | 14,887.5 | 58.93 | 520,663.32 | 4.13% | 4.6147 |
| next | 1 | 0× | 58 | 21 | 37 | 14,887.5 | 43.72 | 520,646.98 | 3.07% | 4.6147 |
| next | 5 | Hold | 162 | 0 | 162 | 34,337.51 | 104.92 | 1,415,223.47 | 2.71% | — |
| next | 5 | 1× | 192 | 57 | 135 | 41,757.53 | 204.36 | 1,356,662.97 | 5.50% | 6.3688 |
| next | 5 | 0.5× | 195 | 66 | 129 | 41,877.92 | 172.95 | 1,305,582.86 | 4.84% | 5.7762 |
| next | 5 | 0× | 200 | 72 | 128 | 42,316.5 | 101.47 | 1,246,992.77 | 2.97% | 4.8066 |

### API fee with rebate

| Fill | Open cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| same | 1 | Hold | 49 | 0 | 49 | 9,933.34 | 31.93 | 525,627.48 | 2.22% | — |
| same | 1 | 1× | 62 | 20 | 42 | 13,754.33 | 66.78 | 534,211.91 | 4.56% | 4.3882 |
| same | 1 | 0.5× | 64 | 24 | 40 | 13,926.43 | 48.69 | 488,307.78 | 3.64% | 4.073 |
| same | 1 | 0× | 64 | 24 | 40 | 13,932.46 | 40.60 | 488,483.15 | 3.03% | 4.073 |
| same | 5 | Hold | 181 | 0 | 181 | 34,912.83 | 97.78 | 1,486,726.19 | 2.40% | — |
| same | 5 | 1× | 216 | 65 | 151 | 42,571.16 | 183.46 | 1,413,622.15 | 4.74% | 4.6202 |
| same | 5 | 0.5× | 219 | 73 | 146 | 42,671.62 | 149.58 | 1,365,821.89 | 4.00% | 4.4428 |
| same | 5 | 0× | 226 | 81 | 145 | 44,347.48 | 133.61 | 1,365,043.43 | 3.57% | 4.0783 |
| next | 1 | Hold | 48 | 0 | 48 | 10,928.86 | 29.71 | 545,145.50 | 1.99% | — |
| next | 1 | 1× | 59 | 19 | 40 | 14,958.97 | 73.30 | 569,226.24 | 4.70% | 4.6147 |
| next | 1 | 0.5× | 61 | 23 | 38 | 15,131.07 | 59.16 | 523,321.63 | 4.13% | 4.1503 |
| next | 1 | 0× | 61 | 23 | 38 | 15,137.1 | 43.96 | 523,481.68 | 3.06% | 4.1503 |
| next | 5 | Hold | 168 | 0 | 168 | 34,639.81 | 105.18 | 1,419,623.17 | 2.70% | — |
| next | 5 | 1× | 198 | 58 | 140 | 42,059.83 | 204.62 | 1,361,034.42 | 5.49% | 6.3494 |
| next | 5 | 0.5× | 202 | 68 | 134 | 42,180.32 | 173.21 | 1,309,954.31 | 4.83% | 5.0436 |
| next | 5 | 0× | 207 | 74 | 133 | 42,618.9 | 101.73 | 1,251,364.22 | 2.97% | 4.574 |

## Reading these results (added at integration)

The replay above was written by a subagent. Before merging I re-ran it against the same database copy (the pooled
totals for next-snapshot fills and one open position match the tables to the cent), ran the type check and the 113
tests, and recomputed one trade by hand from the stored books (`btc-2026-dip50k`, entry 2026-12-03 11:04:46 UTC:
1,000 contracts, cost $970.9973, fees $16.2552, locked $12.7476; exit 12:24:07 for $18.5785). Three things the
tables do not say on their own:

- **Half the profit is one pair on one day.** `btc-2026-dip50k` (Kalshi "below $50,000 in 2026" against
  international Polymarket "dip to $50,000") made $36.52 of the $73.07, in five entries that all closed early, on a
  day when BTC fell to within about 4% of that barrier. The two contracts use different triggers (Kalshi the BRTI
  index, Polymarket any Binance one-minute low), so their prices move apart and back when the barrier is close.
  The replay takes only the direction that pays at least $1 either way.
- **No single entry reaches the project's $20 alert threshold.** The largest locked profit at entry in that
  configuration is $13.94 (646.63 contracts, 2.2% for 29 days). The next largest are $12.75, $6.75 and $6.65.
- **Almost all of it needs international Polymarket**, which is not open to US persons. The Kalshi against
  Polymarket US pairs made $0.0026 (`api` fee) and $0.23 (`api-rebate`) in total.

So the answer to "can a crossed book be closed before settlement" is yes, about a third of the time within a few
hours, and that roughly doubles the return on the capital tied up (1.98% to 4.71% annualized here). It does not
turn these gaps into something above the thresholds.

## Limitations

- A displayed quote can move or be canceled between legs. The snapshot replay assumes simultaneous taker execution. Roughly 20-second sampling misses intervening trades, queue position and competition for displayed size. A newly timestamped book can show the same standing order. The re-arm rule limits repeated entries, but order identities are unavailable.

- Separate fetches can leave Polymarket US trailing Kalshi by up to roughly three seconds even before accounting for the older CDN copies described above. The next-match model delays entry only. Exits assume access to the displayed size when the target appears.

- Fees use the scanner’s public market and series metadata and repository fee models. Kalshi cent rounding, international Polymarket fee rounding and rebate timing can change small edges. The engine uses displayed fractional sizes. Venue minimums, executable size increments, transfer costs, funding constraints and capital movements between venues can matter at these sizes.

- The $1 settlement floor depends on matched resolution rules. The catalog filters materially different pairs and known unsafe directions. Residual resolution differences and payout delays can still affect both P&L and capital-days. Most held outcomes fall beyond this short sample.

## Reproduce the tables

Run from `research/` in PowerShell. Each command writes JSON with results for every pair and pooled totals. `--matrix` runs both fill timings, both caps and all four exit policies. For one configuration, replace `--matrix` with e.g. `--fill next --max-open 1 --pairs '^fed-202(6dec|7jan)-'`. The replay opens the copy as immutable and read-only. It uses public unauthenticated requests for fee metadata.

```powershell
$env:RESEARCH_DB = 'C:\Users\Ryanp\Projects\research-db-copy\research.db'
$env:PMUS_FEE_SCENARIO = 'api'
node --import tsx src/arb/convergenceBook.ts --matrix
$env:PMUS_FEE_SCENARIO = 'api-rebate'
node --import tsx src/arb/convergenceBook.ts --matrix
```

## Pair coverage and results

The next tables give coverage for every matched pair. **Zero throughout** means all combinations of fill timing, cap and exit policy had zero entries, early exits, held positions, contracts, P&L and capital-days. Annualized return and median early holding time are undefined for those combinations. Active pairs have detailed rows below.

### International pair coverage

| Pair | First UTC | Last UTC | Matches | Gaps >5 min | Activity |
|---|---|---|---|---|---|
| fed-2026dec-c26 | 2026-12-01 22:37:50.411 | 2026-12-03 22:39:57.949 | 11,952 | 0 | Zero throughout |
| fed-2026dec-c25 | 2026-12-01 22:37:50.386 | 2026-12-03 22:39:57.949 | 11,951 | 0 | Zero throughout |
| fed-2026dec-h0 | 2026-12-01 22:37:50.386 | 2026-12-03 22:39:57.949 | 11,953 | 0 | Active |
| fed-2026dec-h25 | 2026-12-01 22:37:50.386 | 2026-12-03 22:39:57.949 | 11,952 | 0 | Active |
| fed-2026dec-h26 | 2026-12-01 22:37:50.532 | 2026-12-03 22:39:57.949 | 11,951 | 0 | Active |
| fed-2027jan-c26 | 2026-12-01 23:45:39.540 | 2026-12-03 22:39:57.949 | 11,750 | 0 | Active |
| fed-2027jan-c25 | 2026-12-01 23:45:39.662 | 2026-12-03 22:39:57.949 | 11,748 | 0 | Active |
| fed-2027jan-h0 | 2026-12-01 23:45:39.779 | 2026-12-03 22:39:57.949 | 11,748 | 0 | Active |
| fed-2027jan-h25 | 2026-12-01 23:45:39.900 | 2026-12-03 22:39:57.949 | 11,749 | 0 | Active |
| fed-2027jan-h26 | 2026-12-01 23:45:40.023 | 2026-12-03 22:39:57.949 | 11,750 | 0 | Active |
| fed-2027mar-c26 | 2026-12-01 23:45:40.143 | 2026-12-03 22:39:57.949 | 8,328 | 1 | Zero throughout |
| fed-2027mar-c25 | 2026-12-01 23:45:40.264 | 2026-12-03 22:39:57.949 | 8,327 | 1 | Active |
| fed-2027mar-h0 | 2026-12-01 23:45:40.384 | 2026-12-03 22:39:57.949 | 8,327 | 1 | Zero throughout |
| fed-2027mar-h25 | 2026-12-01 23:45:40.504 | 2026-12-03 22:39:57.949 | 8,329 | 1 | Active |
| fed-2027mar-h26 | 2026-12-01 23:45:40.623 | 2026-12-03 22:39:57.949 | 8,329 | 1 | Zero throughout |
| fed-2027apr-c26 | 2026-12-01 23:45:40.752 | 2026-12-03 22:39:57.949 | 8,328 | 1 | Active |
| fed-2027apr-c25 | 2026-12-01 23:45:40.867 | 2026-12-03 22:39:57.949 | 8,328 | 1 | Active |
| fed-2027apr-h0 | 2026-12-01 23:45:40.987 | 2026-12-03 22:39:57.949 | 8,327 | 1 | Active |
| fed-2027apr-h25 | 2026-12-01 23:45:41.108 | 2026-12-03 22:39:57.949 | 8,329 | 1 | Zero throughout |
| fed-2027apr-h26 | 2026-12-01 23:45:41.231 | 2026-12-03 22:39:57.949 | 8,329 | 1 | Zero throughout |
| fed-2026dec-anyhike | 2026-12-01 23:45:41.349 | 2026-12-03 22:39:57.949 | 8,328 | 1 | Active |
| fed-2026-endrate-ge450 | 2026-12-01 23:45:41.468 | 2026-12-03 22:39:57.949 | 8,330 | 1 | Active |
| fed-2026-cutcount-0 | 2026-12-01 23:45:41.594 | 2026-12-03 22:39:57.949 | 8,328 | 1 | Active |
| fed-2026-cutcount-1 | 2026-12-01 23:45:41.708 | 2026-12-03 22:39:57.949 | 8,330 | 1 | Active |
| fed-2026-cutcount-2 | 2026-12-01 23:45:41.835 | 2026-12-03 22:39:57.949 | 8,329 | 1 | Active |
| fed-2026-hikecount-1 | 2026-12-01 23:45:41.954 | 2026-12-03 22:39:57.949 | 8,330 | 1 | Active |
| fed-2026-hikecount-2 | 2026-12-01 23:45:42.074 | 2026-12-03 22:39:57.949 | 8,329 | 1 | Active |
| fed-2026-hikecount-3 | 2026-12-01 23:45:42.193 | 2026-12-03 22:39:57.949 | 8,330 | 1 | Zero throughout |
| fed-2026-anycut | 2026-12-01 23:45:42.332 | 2026-12-03 22:39:57.949 | 8,327 | 1 | Active |
| cpi-2026nov-mom-le-m0.3 | 2026-12-01 23:45:42.427 | 2026-12-03 22:39:57.949 | 9,308 | 0 | Active |
| cpi-2026nov-mom-ge0.6 | 2026-12-01 23:45:42.547 | 2026-12-03 22:39:57.949 | 9,307 | 0 | Zero throughout |
| cpi-2026nov-yoy-le3.3 | 2026-12-01 23:45:42.668 | 2026-12-03 22:39:57.949 | 9,306 | 0 | Active |
| cpi-2026nov-yoy-ge4.4 | 2026-12-01 23:45:42.791 | 2026-12-03 22:39:57.949 | 9,307 | 0 | Zero throughout |
| cpi-2026nov-coremom-le0.1 | 2026-12-01 23:45:42.908 | 2026-12-03 22:39:57.949 | 9,307 | 0 | Zero throughout |
| cpi-2026nov-coremom-ge0.7 | 2026-12-01 23:45:43.029 | 2026-12-03 22:39:57.949 | 9,306 | 0 | Zero throughout |
| cpi-2026nov-coreyoy-le2.3 | 2026-12-01 23:45:43.151 | 2026-12-03 22:39:57.949 | 9,307 | 0 | Active |
| cpi-2026nov-coreyoy-ge3.2 | 2026-12-01 23:45:43.270 | 2026-12-03 22:39:57.949 | 9,308 | 0 | Zero throughout |
| jobs-2026nov-nfp-ge150k | 2026-12-01 23:45:43.632 | 2026-12-03 22:39:57.949 | 9,307 | 0 | Active |
| jobs-2026nov-u3-le3.8 | 2026-12-01 23:45:43.760 | 2026-12-03 22:39:57.949 | 9,307 | 0 | Active |
| jobs-2026nov-u3-ge4.6 | 2026-12-01 23:45:43.871 | 2026-12-03 22:39:57.949 | 9,306 | 0 | Zero throughout |
| recession-2026 | 2026-12-01 23:46:14.300 | 2026-12-03 22:39:57.949 | 8,327 | 1 | Active |
| ust10y-2026dec-below4.8 | 2026-12-01 23:51:06.341 | 2026-12-03 22:39:57.949 | 8,318 | 1 | Active |
| ust10y-2026dec-below4.7 | 2026-12-01 23:51:06.341 | 2026-12-03 22:39:57.949 | 8,318 | 1 | Active |
| spx-2026eoy-gt8000 | 2026-12-01 23:51:06.341 | 2026-12-03 22:39:57.949 | 8,318 | 1 | Zero throughout |
| btc-2026-dip55k | 2026-12-01 23:51:06.573 | 2026-12-03 11:38:47.482 | 6,436 | 0 | Active |
| btc-2026-dip50k | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,318 | 1 | Active |
| btc-2026-dip45k | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,317 | 1 | Active |
| btc-2026-dip40k | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,317 | 1 | Active |
| btc-2026-reach100k | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,317 | 1 | Active |
| btc-2026dec-dip55k | 2026-12-01 23:51:06.573 | 2026-12-03 09:55:08.919 | 6,126 | 0 | Zero throughout |
| btc-2026dec-reach65k | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,316 | 1 | Active |
| btc-2026dec-reach70k | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,316 | 1 | Active |
| eth-2026-dip1500 | 2026-12-01 23:51:06.573 | 2026-12-03 14:12:08.175 | 6,898 | 0 | Active |
| eth-2026-dip1250 | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,317 | 1 | Active |
| eth-2026-dip1000 | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,318 | 1 | Active |
| pol-venezuela-leader-2026-maduro | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,317 | 1 | Active |
| pol-venezuela-leader-2026-rodriguez | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,318 | 1 | Active |
| pol-france-pres-2027-lepen | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,317 | 1 | Zero throughout |
| pol-france-pres-2027-lisnard | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,316 | 1 | Active |
| pol-france-pres-2027-melenchon | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,316 | 1 | Zero throughout |
| pol-france-pres-2027-hollande | 2026-12-01 23:51:06.573 | 2026-12-03 22:39:58.151 | 8,317 | 1 | Active |
| intl-pol-cryptoleg-2026 | 2026-12-03 16:24:00.083 | 2026-12-03 22:39:58.151 | 1,127 | 0 | Active |
| intl-pol-rubio-out-2026 | 2026-12-03 16:24:00.083 | 2026-12-03 22:39:58.151 | 1,127 | 0 | Zero throughout |
| intl-pol-alito-retire-2026 | 2026-12-03 16:24:00.083 | 2026-12-03 22:39:58.151 | 1,127 | 0 | Zero throughout |

### US pair coverage

| Pair | First UTC | Last UTC | Matches | Gaps >5 min | Full fee | Rebate |
|---|---|---|---|---|---|---|
| us-fomc-2026-12-cut50 | 2026-12-02 21:23:11.974 | 2026-12-03 22:39:37.884 | 5,997 | 0 | Zero throughout | Zero throughout |
| us-fomc-2026-12-cut25 | 2026-12-02 21:23:11.983 | 2026-12-03 22:39:57.921 | 5,997 | 0 | Zero throughout | Zero throughout |
| us-fomc-2026-12-nochng | 2026-12-02 21:23:11.986 | 2026-12-03 22:39:38.000 | 5,827 | 0 | Zero throughout | Zero throughout |
| us-fomc-2026-12-hike25 | 2026-12-02 21:23:11.971 | 2026-12-03 22:39:37.884 | 5,923 | 0 | Zero throughout | Zero throughout |
| us-fomc-2026-12-hike50 | 2026-12-02 21:23:11.964 | 2026-12-03 22:39:37.884 | 5,834 | 0 | Zero throughout | Zero throughout |
| us-cpi-2026-11-mom-gt0pt5 | 2026-12-03 00:06:25.178 | 2026-12-03 22:39:38.000 | 2,320 | 0 | Zero throughout | Zero throughout |
| us-cpi-2026-11-yoy-gt4pt3 | 2026-12-03 00:06:25.178 | 2026-12-03 22:39:58.000 | 2,340 | 0 | Zero throughout | Zero throughout |
| us-cpi-2026-11-core-mom-gt0pt6 | 2026-12-03 00:06:25.185 | 2026-12-03 22:39:58.000 | 2,300 | 0 | Zero throughout | Zero throughout |
| us-cpi-2026-11-core-yoy-gt3pt1 | 2026-12-03 00:06:25.186 | 2026-12-03 22:39:38.000 | 2,317 | 0 | Zero throughout | Zero throughout |
| us-cpi-2026-11-mom-gt0pt2 | 2026-12-03 00:06:25.178 | 2026-12-03 22:39:58.026 | 1,824 | 0 | Zero throughout | Zero throughout |
| us-cpi-2026-11-mom-gt0pt3 | 2026-12-03 00:06:25.178 | 2026-12-03 22:39:58.026 | 1,820 | 0 | Zero throughout | Zero throughout |
| us-cpi-2026-11-yoy-gt3pt8 | 2026-12-03 00:06:25.179 | 2026-12-03 22:39:58.026 | 1,829 | 0 | Active | Active |
| us-cpi-2026-11-core-yoy-gt2pt8 | 2026-12-03 00:06:25.187 | 2026-12-03 22:39:58.026 | 1,777 | 0 | Zero throughout | Zero throughout |
| us-nfp-2026-11-gt50k | 2026-12-03 00:06:25.176 | 2026-12-03 22:39:19.000 | 1,790 | 0 | Zero throughout | Zero throughout |
| us-nfp-2026-11-gt100k | 2026-12-03 00:06:25.176 | 2026-12-03 22:39:59.000 | 1,727 | 0 | Zero throughout | Zero throughout |
| us-nfp-2026-11-gt125k | 2026-12-03 00:06:25.176 | 2026-12-03 22:39:39.000 | 1,749 | 0 | Zero throughout | Zero throughout |
| us-nfp-2026-11-u3-gt4pt5 | 2026-12-03 00:06:25.177 | 2026-12-03 22:39:59.000 | 2,321 | 0 | Zero throughout | Zero throughout |
| us-nfp-2026-11-u3-gt4pt1 | 2026-12-03 00:06:25.176 | 2026-12-03 22:39:18.080 | 1,798 | 0 | Active | Active |
| us-nfp-2026-11-u3-gt4pt2 | 2026-12-03 00:06:25.177 | 2026-12-03 22:39:39.000 | 1,795 | 0 | Zero throughout | Zero throughout |
| us-nfp-2026-11-u3-gt4pt3 | 2026-12-03 00:06:25.176 | 2026-12-03 22:39:59.000 | 1,818 | 0 | Zero throughout | Zero throughout |
| us-crypto-btc-eoy2026-60k-65k | 2026-12-03 16:24:01.607 | 2026-12-03 22:39:39.000 | 756 | 0 | Active | Active |
| us-crypto-btc-eoy2026-65k-70k | 2026-12-03 16:24:01.700 | 2026-12-03 22:39:59.000 | 839 | 0 | Active | Active |
| us-crypto-btc-eoy2026-70k-75k | 2026-12-03 16:24:01.761 | 2026-12-03 22:39:18.080 | 752 | 0 | Zero throughout | Active |
| us-pol-cryptoleg-2026 | 2026-12-03 16:24:02.261 | 2026-12-03 22:40:00.000 | 755 | 0 | Zero throughout | Zero throughout |
| us-pol-rubio-out-2026 | 2026-12-03 16:24:02.353 | 2026-12-03 22:40:00.000 | 842 | 0 | Zero throughout | Zero throughout |
| us-pol-alito-retire-2026 | 2026-12-03 16:24:02.425 | 2026-12-03 22:40:00.000 | 758 | 0 | Zero throughout | Zero throughout |
| us-pol-powell-gov-out-2026 | 2026-12-03 16:24:02.523 | 2026-12-03 22:39:18.080 | 767 | 0 | Zero throughout | Zero throughout |

The eligible catalog also contains `btc-2026dec01-1800et-gt60000` and `btc-2026dec01-1800et-gt60400`. Neither had a matched snapshot. The scanner’s default rules excluded the following US catalog pairs from trading. Their coverage is shown for completeness and is outside the totals above.

| US pair with materially different rules | First UTC | Last UTC | Matches | Gaps >5 min |
|---|---|---|---|---|
| us-nfp-2026-11-gt150k | 2026-12-03 00:06:25.177 | 2026-12-03 22:39:39.000 | 2,267 | 0 |
| us-crypto-btc-dec2026-hit-70k | 2026-12-03 16:24:01.871 | 2026-12-03 22:39:59.000 | 879 | 0 |
| us-crypto-btc-dec2026-hit-75k | 2026-12-03 16:24:01.946 | 2026-12-03 22:39:59.000 | 874 | 0 |
| us-crypto-btc-dec2026-dip-55k | 2026-12-03 16:24:02.038 | 2026-12-03 22:39:40.000 | 821 | 0 |
| us-crypto-eth-dec2026-hit-2000 | 2026-12-03 16:24:02.108 | 2026-12-03 22:40:00.000 | 862 | 0 |
| us-crypto-eth-dec2026-hit-2500 | 2026-12-03 16:24:02.208 | 2026-12-03 22:40:00.000 | 863 | 0 |
| us-pol-hegseth-out-2026 | 2026-12-03 16:24:02.613 | 2026-12-03 22:39:40.000 | 775 | 0 |
| us-pol-lisacook-out-2026 | 2026-12-03 16:24:02.687 | 2026-12-03 22:39:58.026 | 754 | 0 |
| us-pol-saveact-2026 | 2026-12-03 16:24:02.773 | 2026-12-03 22:39:41.000 | 755 | 0 |

### Per-pair policy metrics

In the configuration column, `next/5` means next-snapshot fills with five open positions allowed. A row listing multiple configurations or targets gives the same result for every listed combination. Groups are formed before rounding. Zero-throughout pairs are recorded in the coverage tables.

<details>
<summary>December 2026 and January 2027 international FOMC pairs</summary>

| Pair | Fill/cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| fed-2026dec-h0 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 60 | 0.004650 | 410.63 | 0.41% | — |
| fed-2026dec-h0 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 3,582.01 | 0.742530 | 23,971.21 | 1.13% | — |
| fed-2026dec-h0 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 60 | 0.004650 | 410.63 | 0.41% | — |
| fed-2026dec-h0 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 3,582.01 | 0.742530 | 23,971.08 | 1.13% | — |
| fed-2026dec-h25 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 170.74 | 0.084960 | 1,292.30 | 2.40% | — |
| fed-2026dec-h25 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 2,411.08 | 1.27 | 18,082.10 | 2.57% | — |
| fed-2026dec-h25 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 0.530250 | 7,561.86 | 2.56% | — |
| fed-2026dec-h25 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 2,259.08 | 1.19 | 16,926.66 | 2.57% | — |
| fed-2026dec-h26 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 47 | 0.007370 | 378.59 | 0.71% | — |
| fed-2026dec-h26 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 148 | 0.027040 | 1,191.31 | 0.83% | — |
| fed-2026dec-h26 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 42 | 0.009570 | 338.28 | 1.03% | — |
| fed-2026dec-h26 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 948 | 0.205980 | 7,629.29 | 0.99% | — |
| fed-2027jan-c26 | same/1 | Hold, 1× | 1 | 0 | 1 | 736.99 | 4.73 | 41,849.14 | 4.12% | — |
| fed-2027jan-c26 | same/1 | 0.5×, 0× | 1 | 1 | 0 | 736.99 | 2.68 | 901.20 | 108.42% | 29.5369 |
| fed-2027jan-c26 | same/5 | Hold, 1× | 2 | 0 | 2 | 803.64 | 4.74 | 45,626.17 | 3.79% | — |
| fed-2027jan-c26 | same/5 | 0.5×, 0× | 2 | 1 | 1 | 803.64 | 2.69 | 4,678.22 | 20.97% | 29.5369 |
| fed-2027jan-c26 | next/1 | Hold, 1× | 1 | 0 | 1 | 736.99 | 4.73 | 41,848.97 | 4.12% | — |
| fed-2027jan-c26 | next/1 | 0.5×, 0× | 1 | 1 | 0 | 736.99 | 2.68 | 901.03 | 108.44% | 29.5313 |
| fed-2027jan-c26 | next/5 | Hold, 1× | 2 | 0 | 2 | 803.64 | 4.74 | 45,625.98 | 3.79% | — |
| fed-2027jan-c26 | next/5 | 0.5×, 0× | 2 | 1 | 1 | 803.64 | 2.69 | 4,678.03 | 20.97% | 29.5313 |
| fed-2027jan-c25 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 994.55 | 0.894260 | 56,854.59 | 0.57% | — |
| fed-2027jan-c25 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 2,585.58 | 10.18 | 145,740.28 | 2.55% | — |
| fed-2027jan-c25 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 994.55 | 0.894260 | 56,854.25 | 0.57% | — |
| fed-2027jan-c25 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 2,609.22 | 10.19 | 147,079.09 | 2.53% | — |
| fed-2027jan-h0 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 10 | 0.017560 | 564.07 | 1.14% | — |
| fed-2027jan-h0 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 2,010 | 5.05 | 113,205.27 | 1.63% | — |
| fed-2027jan-h0 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 10 | 0.017560 | 564.07 | 1.14% | — |
| fed-2027jan-h0 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 1,054.66 | 2.64 | 59,397.70 | 1.62% | — |
| fed-2027jan-h25 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 28 | 0.033390 | 1,580.31 | 0.77% | — |
| fed-2027jan-h25 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 383.03 | 0.412030 | 21,361.87 | 0.70% | — |
| fed-2027jan-h25 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 28 | 0.033390 | 1,580.30 | 0.77% | — |
| fed-2027jan-h25 | next/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 251.04 | 0.234960 | 13,958.80 | 0.61% | — |
| fed-2027jan-h26 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 34 | 0.217970 | 1,897.35 | 4.19% | — |
| fed-2027jan-h26 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 95.07 | 0.609290 | 5,305.32 | 4.19% | — |
| fed-2026dec-anyhike | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1.28 | 0.000010 | 10.50 | 0.03% | — |
| fed-2026dec-anyhike | same/5 | Hold, 1×, 0.5× | 5 | 0 | 5 | 1,210.83 | 0.586970 | 9,824.83 | 2.18% | — |
| fed-2026dec-anyhike | same/5 | 0× | 5 | 1 | 4 | 1,210.83 | 0.513610 | 9,344.01 | 2.01% | 29.7592 |
| fed-2026dec-anyhike | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1.28 | 0.000010 | 10.50 | 0.03% | — |
| fed-2026dec-anyhike | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 1,198.69 | 0.486250 | 9,723.21 | 1.83% | — |

</details>

<details>
<summary>Other international pairs</summary>

| Pair | Fill/cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| fed-2027mar-c25 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 107.45 | 0.014240 | 11,343.37 | 0.05% | — |
| fed-2027mar-c25 | same/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 242.47 | 0.155720 | 25,575.90 | 0.22% | — |
| fed-2027mar-c25 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 127.01 | 0.113960 | 13,397.95 | 0.31% | — |
| fed-2027mar-c25 | next/5 | Hold, 1×, 0.5×, 0× | 2 | 0 | 2 | 135.02 | 0.121300 | 14,234.63 | 0.31% | — |
| fed-2027mar-h25 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 79.43 | 0.011300 | 8,392.91 | 0.05% | — |
| fed-2027mar-h25 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 377.18 | 0.243670 | 39,750.54 | 0.22% | — |
| fed-2027mar-h25 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 79.43 | 0.011300 | 8,392.90 | 0.05% | — |
| fed-2027mar-h25 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 377.18 | 0.243670 | 39,750.45 | 0.22% | — |
| fed-2027apr-c26 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 224.07 | 0.311860 | 33,118.27 | 0.34% | — |
| fed-2027apr-c26 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 412.97 | 0.346210 | 60,874.65 | 0.21% | — |
| fed-2027apr-c26 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 224.07 | 0.311860 | 33,118.20 | 0.34% | — |
| fed-2027apr-c26 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 412.97 | 0.346210 | 60,874.53 | 0.21% | — |
| fed-2027apr-c25 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 19.89 | 0.006400 | 2,942.96 | 0.08% | — |
| fed-2027apr-c25 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 464.4 | 0.247520 | 68,454.34 | 0.13% | — |
| fed-2027apr-c25 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 19.89 | 0.006400 | 2,942.95 | 0.08% | — |
| fed-2027apr-c25 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 472.38 | 0.258890 | 69,628.00 | 0.14% | — |
| fed-2027apr-h0 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 8.94 | 0.008740 | 1,321.70 | 0.24% | — |
| fed-2027apr-h0 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 390.29 | 0.586300 | 57,463.39 | 0.37% | — |
| fed-2027apr-h0 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 58.94 | 0.086540 | 8,709.45 | 0.36% | — |
| fed-2027apr-h0 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 490.29 | 0.741900 | 72,221.98 | 0.37% | — |
| fed-2026-endrate-ge450 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 40 | 0.002450 | 1,206.79 | 0.07% | — |
| fed-2026-endrate-ge450 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 139.95 | 0.044470 | 4,216.20 | 0.38% | — |
| fed-2026-endrate-ge450 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 40 | 0.002450 | 1,206.78 | 0.07% | — |
| fed-2026-endrate-ge450 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 135.91 | 0.134220 | 4,090.96 | 1.20% | — |
| fed-2026-cutcount-0 | same/1 | Hold | 1 | 0 | 1 | 1,000 | 0.271000 | 30,209.39 | 0.33% | — |
| fed-2026-cutcount-0 | same/1 | 1×, 0.5×, 0× | 2 | 1 | 1 | 2,000 | 1.17 | 30,204.27 | 1.42% | 40.4846 |
| fed-2026-cutcount-0 | same/5 | Hold | 5 | 0 | 5 | 1,788.44 | 0.586260 | 53,385.51 | 0.40% | — |
| fed-2026-cutcount-0 | same/5 | 1×, 0.5× | 9 | 5 | 4 | 2,708.47 | 1.74 | 28,591.10 | 2.22% | 18.79 |
| fed-2026-cutcount-0 | same/5 | 0× | 10 | 5 | 5 | 2,979.57 | 1.35 | 36,256.58 | 1.36% | 15.0401 |
| fed-2026-cutcount-0 | next/1 | Hold | 1 | 0 | 1 | 1,000 | 0.271000 | 30,209.04 | 0.33% | — |
| fed-2026-cutcount-0 | next/1 | 1×, 0.5×, 0× | 2 | 1 | 1 | 2,000 | 1.17 | 30,203.69 | 1.42% | 40.4763 |
| fed-2026-cutcount-0 | next/5 | Hold | 5 | 0 | 5 | 1,788.44 | 0.586260 | 53,384.96 | 0.40% | — |
| fed-2026-cutcount-0 | next/5 | 1×, 0.5× | 9 | 5 | 4 | 2,969.64 | 1.85 | 36,038.37 | 1.88% | 18.7844 |
| fed-2026-cutcount-0 | next/5 | 0× | 10 | 5 | 5 | 2,979.57 | 1.35 | 36,255.76 | 1.36% | 15.0346 |
| fed-2026-cutcount-1 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 1.67 | 30,167.12 | 2.02% | — |
| fed-2026-cutcount-1 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 1.67 | 30,166.77 | 2.02% | — |
| fed-2026-cutcount-2 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 175 | 0.143250 | 5,256.08 | 0.99% | — |
| fed-2026-cutcount-2 | same/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 248.15 | 0.195670 | 7,406.65 | 0.96% | — |
| fed-2026-cutcount-2 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 175 | 0.143250 | 5,256.04 | 0.99% | — |
| fed-2026-cutcount-2 | next/5 | Hold, 1×, 0.5×, 0× | 2 | 0 | 2 | 218.34 | 0.176160 | 6,530.03 | 0.98% | — |
| fed-2026-hikecount-1 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 18.41 | 0.022150 | 592.36 | 1.36% | — |
| fed-2026-hikecount-1 | same/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 136.82 | 0.065380 | 4,311.49 | 0.55% | — |
| fed-2026-hikecount-1 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 18.41 | 0.040740 | 591.76 | 2.51% | — |
| fed-2026-hikecount-1 | next/5 | Hold, 1×, 0.5×, 0× | 2 | 0 | 2 | 118.41 | 0.061820 | 3,718.57 | 0.61% | — |
| fed-2026-hikecount-2 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 21 | 0.067650 | 648.81 | 3.81% | — |
| fed-2026-hikecount-2 | same/5 | Hold, 1×, 0.5×, 0× | 4 | 0 | 4 | 165.97 | 0.152270 | 5,121.11 | 1.09% | — |
| fed-2026-hikecount-2 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 21.49 | 0.071330 | 663.88 | 3.92% | — |
| fed-2026-hikecount-2 | next/5 | Hold, 1×, 0.5×, 0× | 4 | 0 | 4 | 166.46 | 0.155950 | 5,136.15 | 1.11% | — |
| fed-2026-anycut | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 26.63 | 0.074870 | 1,544.57 | 1.77% | — |
| fed-2026-anycut | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 145.74 | 0.340840 | 8,454.78 | 1.47% | — |
| fed-2026-anycut | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 32.73 | 0.033450 | 1,901.69 | 0.64% | — |
| fed-2026-anycut | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 195.28 | 0.316200 | 11,317.42 | 1.02% | — |
| cpi-2026nov-mom-le-m0.3 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 100 | 0.032410 | 860.61 | 1.37% | — |
| cpi-2026nov-mom-le-m0.3 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 120 | 0.044890 | 1,032.66 | 1.59% | — |
| cpi-2026nov-yoy-le3.3 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 20 | 0.038610 | 167.68 | 8.40% | — |
| cpi-2026nov-yoy-le3.3 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 20 | 0.038610 | 167.68 | 8.40% | — |
| cpi-2026nov-coreyoy-le2.3 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 394.82 | 1.49 | 3,088.45 | 17.58% | — |
| cpi-2026nov-coreyoy-le2.3 | same/5 | Hold, 1×, 0.5×, 0× | 2 | 0 | 2 | 634.69 | 1.86 | 4,956.93 | 13.67% | — |
| cpi-2026nov-coreyoy-le2.3 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 394.82 | 1.49 | 3,088.35 | 17.58% | — |
| cpi-2026nov-coreyoy-le2.3 | next/5 | Hold, 1×, 0.5×, 0× | 2 | 0 | 2 | 614.69 | 1.79 | 4,801.29 | 13.59% | — |
| jobs-2026nov-nfp-ge150k | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 5 | 0.022000 | 4.15 | 193.55% | — |
| jobs-2026nov-nfp-ge150k | next/1, next/5 | Hold, 1×, 0.5×, 0× | 0 | 0 | 0 | 0 | 0 | 0.00 | — | — |
| jobs-2026nov-u3-le3.8 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 200 | 1.19 | 140.83 | 309.34% | — |
| jobs-2026nov-u3-le3.8 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 200 | 1.19 | 140.78 | 309.44% | — |
| recession-2026 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 375 | 0.149310 | 22,380.39 | 0.24% | — |
| recession-2026 | same/5 | Hold, 1×, 0.5×, 0× | 4 | 0 | 4 | 2,043 | 8.54 | 120,525.01 | 2.58% | — |
| recession-2026 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 334 | 0.136140 | 19,929.57 | 0.25% | — |
| recession-2026 | next/5 | Hold, 1×, 0.5×, 0× | 2 | 0 | 2 | 1,334 | 8.25 | 78,214.43 | 3.85% | — |
| ust10y-2026dec-below4.8 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 7 | 0.047990 | 208.33 | 8.41% | — |
| ust10y-2026dec-below4.8 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 64 | 0.441100 | 1,891.99 | 8.51% | — |
| ust10y-2026dec-below4.8 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 5 | 0.031140 | 148.55 | 7.65% | — |
| ust10y-2026dec-below4.8 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 119.79 | 0.863940 | 3,525.35 | 8.94% | — |
| ust10y-2026dec-below4.7 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 100 | 0.022500 | 2,982.00 | 0.28% | — |
| ust10y-2026dec-below4.7 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 430 | 3.13 | 12,635.02 | 9.04% | — |
| ust10y-2026dec-below4.7 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 100 | 0.022500 | 2,981.98 | 0.28% | — |
| ust10y-2026dec-below4.7 | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 430 | 3.13 | 12,634.92 | 9.04% | — |
| btc-2026-dip55k | same/1 | Hold | 1 | 0 | 1 | 30 | 0.005270 | 873.91 | 0.22% | — |
| btc-2026-dip55k | same/1 | 1×, 0.5×, 0× | 1 | 1 | 0 | 30 | 0.129020 | 5.19 | 906.62% | 4.1561 |
| btc-2026-dip55k | same/5 | Hold | 5 | 0 | 5 | 150 | 0.026350 | 4,368.94 | 0.22% | — |
| btc-2026-dip55k | same/5 | 1×, 0.5×, 0× | 5 | 5 | 0 | 150 | 0.645100 | 25.37 | 927.96% | 4.0505 |
| btc-2026-dip55k | next/1 | Hold | 1 | 0 | 1 | 30 | 0.005270 | 873.90 | 0.22% | — |
| btc-2026-dip55k | next/1 | 1×, 0.5×, 0× | 1 | 1 | 0 | 30 | 0.129020 | 5.19 | 907.89% | 4.1503 |
| btc-2026-dip55k | next/5 | Hold | 5 | 0 | 5 | 150 | 0.026350 | 4,368.59 | 0.22% | — |
| btc-2026-dip55k | next/5 | 1×, 0.5×, 0× | 5 | 5 | 0 | 150 | 0.645100 | 25.02 | 941.12% | 3.9894 |
| btc-2026-dip50k | same/1 | Hold | 1 | 0 | 1 | 100 | 0.191800 | 2,978.59 | 2.35% | — |
| btc-2026-dip50k | same/1 | 1× | 6 | 6 | 0 | 2,201.31 | 32.04 | 103.84 | 11,263.10% | 0.2359 |
| btc-2026-dip50k | same/1 | 0.5× | 6 | 6 | 0 | 2,201.31 | 15.31 | 102.95 | 5,427.16% | 0.2304 |
| btc-2026-dip50k | same/1 | 0× | 6 | 6 | 0 | 2,201.31 | 7.35 | 102.76 | 2,611.83% | 0.2276 |
| btc-2026-dip50k | same/5 | Hold | 5 | 0 | 5 | 1,418.7 | 6.23 | 41,663.99 | 5.46% | — |
| btc-2026-dip50k | same/5 | 1× | 16 | 16 | 0 | 4,503.41 | 53.69 | 774.20 | 2,531.09% | 0.289 |
| btc-2026-dip50k | same/5 | 0.5× | 16 | 16 | 0 | 4,503.41 | 31.97 | 771.90 | 1,511.87% | 0.289 |
| btc-2026-dip50k | same/5 | 0× | 16 | 16 | 0 | 4,503.41 | 17.96 | 762.20 | 860.25% | 0.2946 |
| btc-2026-dip50k | next/1 | Hold | 1 | 0 | 1 | 100 | 0.292370 | 2,975.50 | 3.59% | — |
| btc-2026-dip50k | next/1 | 1× | 5 | 5 | 0 | 1,906.59 | 36.52 | 143.01 | 9,320.78% | 0.2107 |
| btc-2026-dip50k | next/1 | 0.5× | 5 | 5 | 0 | 1,906.59 | 23.74 | 140.79 | 6,154.78% | 0.2057 |
| btc-2026-dip50k | next/1 | 0× | 5 | 5 | 0 | 1,906.59 | 8.68 | 125.29 | 2,527.56% | 0.194 |
| btc-2026-dip50k | next/5 | Hold | 5 | 0 | 5 | 2,136.41 | 18.58 | 61,830.52 | 10.97% | — |
| btc-2026-dip50k | next/5 | 1× | 12 | 12 | 0 | 3,853.55 | 51.81 | 728.74 | 2,594.95% | 0.6223 |
| btc-2026-dip50k | next/5 | 0.5× | 12 | 12 | 0 | 3,853.55 | 30.64 | 725.16 | 1,542.10% | 0.6251 |
| btc-2026-dip50k | next/5 | 0× | 12 | 12 | 0 | 3,853.55 | 12.37 | 700.25 | 644.58% | 0.6195 |
| btc-2026-dip45k | same/1 | Hold | 1 | 0 | 1 | 80 | 0.063170 | 2,415.21 | 0.95% | — |
| btc-2026-dip45k | same/1 | 1×, 0.5×, 0× | 2 | 1 | 1 | 630 | 1.05 | 15,910.36 | 2.42% | 33.7672 |
| btc-2026-dip45k | same/5 | Hold | 5 | 0 | 5 | 246 | 0.494960 | 7,398.28 | 2.44% | — |
| btc-2026-dip45k | same/5 | 1×, 0.5× | 10 | 5 | 5 | 1,885 | 14.51 | 47,082.60 | 11.25% | 30.9774 |
| btc-2026-dip45k | same/5 | 0× | 14 | 9 | 5 | 3,249.74 | 27.79 | 46,000.40 | 22.05% | 30.5883 |
| btc-2026-dip45k | next/1 | Hold | 1 | 0 | 1 | 40 | 0.026590 | 1,207.75 | 0.80% | — |
| btc-2026-dip45k | next/1 | 1×, 0.5×, 0× | 2 | 1 | 1 | 690 | 1.55 | 18,714.62 | 3.02% | 33.7505 |
| btc-2026-dip45k | next/5 | Hold | 5 | 0 | 5 | 206 | 0.442250 | 6,191.26 | 2.61% | — |
| btc-2026-dip45k | next/5 | 1× | 10 | 5 | 5 | 2,347.25 | 16.08 | 61,422.48 | 9.55% | 30.9719 |
| btc-2026-dip45k | next/5 | 0.5× | 10 | 5 | 5 | 2,347.25 | 15.51 | 61,422.45 | 9.22% | 30.9719 |
| btc-2026-dip45k | next/5 | 0× | 12 | 7 | 5 | 2,514.49 | 4.77 | 33,512.55 | 5.19% | 30.9107 |
| btc-2026-dip40k | same/1 | Hold | 1 | 0 | 1 | 28 | 0.000050 | 811.80 | 0.00% | — |
| btc-2026-dip40k | same/1 | 1×, 0.5×, 0× | 2 | 1 | 1 | 148 | 0.148560 | 3,444.93 | 1.57% | 7.6121 |
| btc-2026-dip40k | same/5 | Hold | 5 | 0 | 5 | 220 | 0.203860 | 6,363.74 | 1.17% | — |
| btc-2026-dip40k | same/5 | 1× | 10 | 5 | 5 | 1,748 | 8.98 | 43,502.18 | 7.53% | 6.6728 |
| btc-2026-dip40k | same/5 | 0.5× | 10 | 5 | 5 | 1,748 | 8.83 | 43,501.15 | 7.41% | 6.4226 |
| btc-2026-dip40k | same/5 | 0× | 10 | 5 | 5 | 1,748 | 8.60 | 43,500.04 | 7.22% | 6.3671 |
| btc-2026-dip40k | next/1 | Hold | 1 | 0 | 1 | 28 | 0.000050 | 811.80 | 0.00% | — |
| btc-2026-dip40k | next/1 | 1×, 0.5×, 0× | 2 | 1 | 1 | 560.87 | 3.97 | 15,151.44 | 9.57% | 7.6066 |
| btc-2026-dip40k | next/5 | Hold | 5 | 0 | 5 | 427 | 0.876460 | 12,337.26 | 2.59% | — |
| btc-2026-dip40k | next/5 | 1× | 10 | 5 | 5 | 2,335.87 | 36.77 | 53,666.38 | 25.00% | 6.6672 |
| btc-2026-dip40k | next/5 | 0.5× | 10 | 5 | 5 | 2,335.87 | 36.07 | 53,662.18 | 24.53% | 6.3615 |
| btc-2026-dip40k | next/5 | 0× | 11 | 6 | 5 | 2,577.27 | 9.19 | 32,902.67 | 10.20% | 6.2346 |
| btc-2026-reach100k | same/1, same/5 | Hold | 1 | 0 | 1 | 92.98 | 0.014690 | 2,783.65 | 0.19% | — |
| btc-2026-reach100k | same/1, same/5 | 1×, 0.5×, 0× | 1 | 1 | 0 | 92.98 | 0.027550 | 30.34 | 33.15% | 7.8316 |
| btc-2026-reach100k | next/1, next/5 | Hold | 1 | 0 | 1 | 92.98 | 0.014690 | 2,783.63 | 0.19% | — |
| btc-2026-reach100k | next/1, next/5 | 1×, 0.5×, 0× | 1 | 1 | 0 | 92.98 | 0.027550 | 30.31 | 33.17% | 7.826 |
| btc-2026dec-reach65k | same/1 | Hold | 1 | 0 | 1 | 26 | 0.105030 | 782.40 | 4.90% | — |
| btc-2026dec-reach65k | same/1 | 1× | 2 | 2 | 0 | 38 | 0.646150 | 40.89 | 576.78% | 21.1459 |
| btc-2026dec-reach65k | same/1 | 0.5×, 0× | 3 | 3 | 0 | 62 | 0.673890 | 41.23 | 596.65% | 3.2644 |
| btc-2026dec-reach65k | same/5 | Hold | 5 | 0 | 5 | 330 | 0.106250 | 9,954.23 | 0.39% | — |
| btc-2026dec-reach65k | same/5 | 1× | 10 | 6 | 4 | 651.14 | 6.17 | 9,250.40 | 24.33% | 33.1836 |
| btc-2026dec-reach65k | same/5 | 0.5× | 12 | 11 | 1 | 751.5 | 6.33 | 7,390.73 | 31.28% | 7.2796 |
| btc-2026dec-reach65k | same/5 | 0× | 14 | 14 | 0 | 791.52 | 5.10 | 551.00 | 338.14% | 3.1782 |
| btc-2026dec-reach65k | next/1 | Hold | 1 | 0 | 1 | 26 | 0.105030 | 782.40 | 4.90% | — |
| btc-2026dec-reach65k | next/1 | 1× | 2 | 2 | 0 | 38 | 0.646150 | 40.88 | 576.90% | 21.1403 |
| btc-2026dec-reach65k | next/1 | 0.5×, 0× | 3 | 3 | 0 | 62 | 0.673890 | 41.21 | 596.85% | 3.2589 |
| btc-2026dec-reach65k | next/5 | Hold | 5 | 0 | 5 | 330 | 0.106250 | 9,954.10 | 0.39% | — |
| btc-2026dec-reach65k | next/5 | 1× | 10 | 6 | 4 | 652.14 | 6.17 | 9,278.60 | 24.29% | 33.1776 |
| btc-2026dec-reach65k | next/5 | 0.5× | 13 | 12 | 1 | 772.53 | 6.43 | 7,390.19 | 31.76% | 5.1275 |
| btc-2026dec-reach65k | next/5 | 0× | 14 | 14 | 0 | 792.54 | 5.11 | 550.89 | 338.67% | 3.1727 |
| btc-2026dec-reach70k | same/1 | Hold | 1 | 0 | 1 | 1 | 0.008520 | 29.55 | 10.52% | — |
| btc-2026dec-reach70k | same/1 | 1× | 2 | 2 | 0 | 16.68 | 0.126680 | 3.82 | 1,209.08% | 12.1903 |
| btc-2026dec-reach70k | same/1 | 0.5×, 0× | 2 | 2 | 0 | 16.68 | 0.116680 | 3.82 | 1,114.37% | 12.1597 |
| btc-2026dec-reach70k | same/5 | Hold | 5 | 0 | 5 | 2,331.85 | 19.39 | 67,806.28 | 10.44% | — |
| btc-2026dec-reach70k | same/5 | 1× | 9 | 9 | 0 | 2,464.24 | 26.33 | 878.08 | 1,094.48% | 7.4281 |
| btc-2026dec-reach70k | same/5 | 0.5× | 9 | 9 | 0 | 2,464.24 | 16.71 | 870.41 | 700.63% | 6.7444 |
| btc-2026dec-reach70k | same/5 | 0× | 9 | 9 | 0 | 2,464.24 | 4.08 | 843.85 | 176.29% | 6.7444 |
| btc-2026dec-reach70k | next/1 | Hold | 1 | 0 | 1 | 1 | 0.008520 | 29.55 | 10.52% | — |
| btc-2026dec-reach70k | next/1 | 1× | 2 | 2 | 0 | 16.68 | 0.126680 | 3.82 | 1,210.29% | 12.1847 |
| btc-2026dec-reach70k | next/1 | 0.5×, 0× | 2 | 2 | 0 | 16.68 | 0.116680 | 3.82 | 1,115.49% | 12.1541 |
| btc-2026dec-reach70k | next/5 | Hold | 5 | 0 | 5 | 2,063.85 | 17.16 | 59,934.37 | 10.45% | — |
| btc-2026dec-reach70k | next/5 | 1× | 8 | 8 | 0 | 2,179.24 | 23.19 | 693.98 | 1,219.63% | 6.0436 |
| btc-2026dec-reach70k | next/5 | 0.5× | 8 | 8 | 0 | 2,179.24 | 16.95 | 688.92 | 898.13% | 5.6768 |
| btc-2026dec-reach70k | next/5 | 0× | 8 | 8 | 0 | 2,179.24 | 4.31 | 672.28 | 233.96% | 5.6768 |
| eth-2026-dip1500 | same/1 | Hold | 1 | 0 | 1 | 4.32 | 0.019490 | 124.43 | 5.72% | — |
| eth-2026-dip1500 | same/1 | 1×, 0.5× | 1 | 1 | 0 | 4.32 | 0.035490 | 0.13 | 10,082.38% | 0.717 |
| eth-2026-dip1500 | same/1 | 0× | 1 | 1 | 0 | 4.32 | 0.005130 | 0.13 | 1,468.77% | 0.7115 |
| eth-2026-dip1500 | same/5 | Hold | 5 | 0 | 5 | 21.6 | 0.084550 | 622.47 | 4.96% | — |
| eth-2026-dip1500 | same/5 | 1×, 0.5× | 5 | 5 | 0 | 21.6 | 0.149920 | 0.58 | 9,468.59% | 0.6614 |
| eth-2026-dip1500 | same/5 | 0× | 5 | 5 | 0 | 21.6 | 0.073470 | 0.57 | 4,672.41% | 0.6559 |
| eth-2026-dip1500 | next/1 | Hold | 1 | 0 | 1 | 4.32 | 0.023800 | 124.31 | 6.99% | — |
| eth-2026-dip1500 | next/1 | 1×, 0.5× | 1 | 1 | 0 | 4.32 | 0.039800 | 0.13 | 11,406.41% | 0.7115 |
| eth-2026-dip1500 | next/1 | 0× | 1 | 1 | 0 | 4.32 | 0.009440 | 0.13 | 2,726.73% | 0.7059 |
| eth-2026-dip1500 | next/5 | Hold | 2 | 0 | 2 | 8.64 | 0.047600 | 248.60 | 6.99% | — |
| eth-2026-dip1500 | next/5 | 1×, 0.5× | 2 | 2 | 0 | 8.64 | 0.079600 | 0.24 | 11,870.19% | 0.6837 |
| eth-2026-dip1500 | next/5 | 0× | 2 | 2 | 0 | 8.64 | 0.018880 | 0.24 | 2,838.51% | 0.6781 |
| eth-2026-dip1250 | same/1 | Hold | 1 | 0 | 1 | 14.5 | 0.121510 | 429.38 | 10.33% | — |
| eth-2026-dip1250 | same/1 | 1× | 2 | 2 | 0 | 26.5 | 0.273420 | 15.66 | 637.18% | 13.1585 |
| eth-2026-dip1250 | same/1 | 0.5× | 2 | 2 | 0 | 174.5 | 1.02 | 39.56 | 939.63% | 12.9195 |
| eth-2026-dip1250 | same/1 | 0× | 2 | 2 | 0 | 174.5 | 0.958570 | 39.16 | 893.41% | 12.5832 |
| eth-2026-dip1250 | same/5 | Hold | 5 | 0 | 5 | 309.43 | 1.60 | 8,888.14 | 6.57% | — |
| eth-2026-dip1250 | same/5 | 1× | 6 | 6 | 0 | 343.46 | 2.19 | 52.87 | 1,510.45% | 1.6893 |
| eth-2026-dip1250 | same/5 | 0.5× | 6 | 6 | 0 | 343.46 | 1.75 | 50.75 | 1,258.91% | 1.6617 |
| eth-2026-dip1250 | same/5 | 0× | 6 | 6 | 0 | 343.46 | 1.18 | 47.37 | 911.70% | 1.5756 |
| eth-2026-dip1250 | next/1 | Hold | 1 | 0 | 1 | 14.5 | 0.121510 | 429.38 | 10.33% | — |
| eth-2026-dip1250 | next/1 | 1× | 2 | 2 | 0 | 26.5 | 0.273420 | 15.66 | 637.43% | 13.1529 |
| eth-2026-dip1250 | next/1 | 0.5× | 2 | 2 | 0 | 174.5 | 1.02 | 39.52 | 940.58% | 12.914 |
| eth-2026-dip1250 | next/1 | 0× | 2 | 2 | 0 | 174.5 | 0.958570 | 39.12 | 894.33% | 12.5777 |
| eth-2026-dip1250 | next/5 | Hold | 5 | 0 | 5 | 309.43 | 1.60 | 8,888.07 | 6.57% | — |
| eth-2026-dip1250 | next/5 | 1× | 6 | 6 | 0 | 343.46 | 2.19 | 52.79 | 1,512.72% | 1.6837 |
| eth-2026-dip1250 | next/5 | 0.5× | 6 | 6 | 0 | 343.46 | 1.75 | 50.67 | 1,260.88% | 1.6562 |
| eth-2026-dip1250 | next/5 | 0× | 6 | 6 | 0 | 343.46 | 1.18 | 47.29 | 913.22% | 1.57 |
| eth-2026-dip1000 | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 2.28 | 30,145.75 | 2.76% | — |
| eth-2026-dip1000 | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 2,322.47 | 6.42 | 69,863.66 | 3.35% | — |
| eth-2026-dip1000 | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 2.28 | 30,145.52 | 2.76% | — |
| eth-2026-dip1000 | next/5 | Hold | 5 | 0 | 5 | 2,248.54 | 7.95 | 67,577.34 | 4.29% | — |
| eth-2026-dip1000 | next/5 | 1× | 5 | 1 | 4 | 2,248.54 | 8.02 | 67,002.16 | 4.37% | 29.1375 |
| eth-2026-dip1000 | next/5 | 0.5× | 5 | 2 | 3 | 2,248.54 | 7.58 | 63,752.08 | 4.34% | 31.2933 |
| eth-2026-dip1000 | next/5 | 0× | 5 | 3 | 2 | 2,248.54 | 7.14 | 60,498.67 | 4.31% | 32.4874 |
| pol-venezuela-leader-2026-maduro | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 6.65 | 30,012.95 | 8.09% | — |
| pol-venezuela-leader-2026-maduro | same/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 1,064.78 | 6.79 | 31,850.52 | 7.78% | — |
| pol-venezuela-leader-2026-maduro | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 6.65 | 30,012.72 | 8.09% | — |
| pol-venezuela-leader-2026-maduro | next/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 1,360.01 | 7.29 | 40,228.81 | 6.61% | — |
| pol-venezuela-leader-2026-rodriguez | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 40 | 0.030560 | 1,204.29 | 0.93% | — |
| pol-venezuela-leader-2026-rodriguez | same/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 1,945.3 | 2.01 | 56,499.95 | 1.30% | — |
| pol-venezuela-leader-2026-rodriguez | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 80 | 0.161120 | 2,405.54 | 2.44% | — |
| pol-venezuela-leader-2026-rodriguez | next/5 | Hold, 1×, 0.5×, 0× | 5 | 0 | 5 | 2,025.3 | 2.14 | 58,855.57 | 1.33% | — |
| pol-france-pres-2027-lisnard | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 10.16 | 177,239.29 | 2.09% | — |
| pol-france-pres-2027-lisnard | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1,000 | 6.75 | 177,849.96 | 1.38% | — |
| pol-france-pres-2027-hollande | same/1 | Hold, 1× | 1 | 0 | 1 | 28 | 0.152030 | 5,029.05 | 1.10% | — |
| pol-france-pres-2027-hollande | same/1 | 0.5× | 1 | 1 | 0 | 28 | 0.084870 | 50.38 | 61.49% | 43.4186 |
| pol-france-pres-2027-hollande | same/1 | 0× | 1 | 1 | 0 | 28 | 0.031370 | 49.95 | 22.92% | 43.0463 |
| pol-france-pres-2027-hollande | same/5 | Hold, 1× | 4 | 0 | 4 | 541.34 | 0.438990 | 97,275.47 | 0.16% | — |
| pol-france-pres-2027-hollande | same/5 | 0.5× | 4 | 1 | 3 | 541.34 | 0.371830 | 92,296.80 | 0.15% | 43.4186 |
| pol-france-pres-2027-hollande | same/5 | 0× | 4 | 1 | 3 | 541.34 | 0.318330 | 92,296.37 | 0.13% | 43.0463 |
| pol-france-pres-2027-hollande | next/1 | Hold, 1× | 1 | 0 | 1 | 28 | 0.152030 | 5,029.04 | 1.10% | — |
| pol-france-pres-2027-hollande | next/1 | 0.5× | 1 | 1 | 0 | 28 | 0.084870 | 50.37 | 61.50% | 43.4131 |
| pol-france-pres-2027-hollande | next/1 | 0× | 1 | 1 | 0 | 28 | 0.031370 | 49.94 | 22.93% | 43.0408 |
| pol-france-pres-2027-hollande | next/5 | Hold, 1× | 4 | 0 | 4 | 525.7 | 0.425000 | 94,475.71 | 0.16% | — |
| pol-france-pres-2027-hollande | next/5 | 0.5× | 4 | 1 | 3 | 525.7 | 0.357840 | 89,497.04 | 0.15% | 43.4131 |
| pol-france-pres-2027-hollande | next/5 | 0× | 4 | 1 | 3 | 525.7 | 0.304340 | 89,496.61 | 0.12% | 43.0408 |
| intl-pol-cryptoleg-2026 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 300 | 0.354430 | 8,459.82 | 1.53% | — |
| intl-pol-cryptoleg-2026 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 300 | 0.354430 | 8,459.75 | 1.53% | — |

</details>

<details>
<summary>Polymarket US pairs at full API fees</summary>

| Pair | Fill/cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| us-cpi-2026-11-yoy-gt3pt8 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1.82 | 0.002192 | 13.55 | 5.91% | — |
| us-cpi-2026-11-yoy-gt3pt8 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1.78 | 0.001924 | 13.25 | 5.30% | — |
| us-nfp-2026-11-u3-gt4pt1 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 26.47 | 0.020596 | 52.51 | 14.32% | — |
| us-nfp-2026-11-u3-gt4pt1 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 0 | 0 | 0 | 0 | 0 | 0.00 | — | — |
| us-crypto-btc-eoy2026-60k-65k | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 0.1 | 0.000463 | 2.92 | 5.79% | — |
| us-crypto-btc-eoy2026-60k-65k | same/5 | Hold, 1×, 0.5×, 0× | 4 | 0 | 4 | 0.4 | 0.001278 | 11.64 | 4.01% | — |
| us-crypto-btc-eoy2026-60k-65k | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 0.1 | 0.000463 | 2.92 | 5.79% | — |
| us-crypto-btc-eoy2026-60k-65k | next/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 0.3 | 0.001130 | 8.73 | 4.73% | — |
| us-crypto-btc-eoy2026-65k-70k | same/1 | Hold | 1 | 0 | 1 | 0.03 | 0.000122 | 0.88 | 5.10% | — |
| us-crypto-btc-eoy2026-65k-70k | same/1, same/5 | 1× | 2 | 1 | 1 | 0.97 | 0.000200 | 27.50 | 0.27% | 1.4228 |
| us-crypto-btc-eoy2026-65k-70k | same/1, same/5 | 0.5× | 2 | 1 | 1 | 1 | 0.000143 | 28.38 | 0.18% | 1.3338 |
| us-crypto-btc-eoy2026-65k-70k | same/1, same/5 | 0× | 2 | 1 | 1 | 1 | 0.000083 | 28.38 | 0.11% | 1.0727 |
| us-crypto-btc-eoy2026-65k-70k | same/5 | Hold | 2 | 0 | 2 | 1 | 0.000200 | 29.25 | 0.25% | — |
| us-crypto-btc-eoy2026-65k-70k | next/1 | Hold | 1 | 0 | 1 | 0.03 | 0.000122 | 0.88 | 5.10% | — |
| us-crypto-btc-eoy2026-65k-70k | next/1, next/5 | 1× | 2 | 1 | 1 | 1 | 0.000203 | 28.38 | 0.26% | 1.4172 |
| us-crypto-btc-eoy2026-65k-70k | next/1, next/5 | 0.5× | 2 | 1 | 1 | 1 | 0.000143 | 28.38 | 0.18% | 1.3283 |
| us-crypto-btc-eoy2026-65k-70k | next/1, next/5 | 0× | 2 | 1 | 1 | 1 | 0.000083 | 28.38 | 0.11% | 1.0671 |
| us-crypto-btc-eoy2026-65k-70k | next/5 | Hold | 2 | 0 | 2 | 1 | 0.000200 | 29.25 | 0.25% | — |

</details>

<details>
<summary>Polymarket US pairs with the API rebate</summary>

| Pair | Fill/cap | Exit target | Entries | Early | Held | Contracts | P&L ($) | Capital-days ($·d) | Annualized | Median early (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| us-cpi-2026-11-yoy-gt3pt8 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1.82 | 0.006398 | 13.51 | 17.28% | — |
| us-cpi-2026-11-yoy-gt3pt8 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 1.78 | 0.006037 | 13.22 | 16.67% | — |
| us-nfp-2026-11-u3-gt4pt1 | same/1, same/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 162.47 | 0.174814 | 323.75 | 19.71% | — |
| us-nfp-2026-11-u3-gt4pt1 | next/1, next/5 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 162.47 | 0.174814 | 323.69 | 19.71% | — |
| us-crypto-btc-eoy2026-60k-65k | same/1 | Hold, 1× | 1 | 0 | 1 | 0.1 | 0.001049 | 2.90 | 13.20% | — |
| us-crypto-btc-eoy2026-60k-65k | same/1 | 0.5× | 2 | 1 | 1 | 0.2 | 0.000874 | 2.92 | 10.94% | 1.8006 |
| us-crypto-btc-eoy2026-60k-65k | same/1 | 0× | 2 | 1 | 1 | 6.23 | 0.003948 | 179.32 | 0.80% | 1.0727 |
| us-crypto-btc-eoy2026-60k-65k | same/5 | Hold, 1× | 5 | 0 | 5 | 176.03 | 0.114437 | 5,148.62 | 0.81% | — |
| us-crypto-btc-eoy2026-60k-65k | same/5 | 0.5× | 6 | 1 | 5 | 176.13 | 0.114698 | 5,148.63 | 0.81% | 1.8006 |
| us-crypto-btc-eoy2026-60k-65k | same/5 | 0× | 6 | 1 | 5 | 176.13 | 0.114166 | 5,148.62 | 0.81% | 1.0727 |
| us-crypto-btc-eoy2026-60k-65k | next/1 | Hold, 1× | 1 | 0 | 1 | 0.1 | 0.001049 | 2.90 | 13.20% | — |
| us-crypto-btc-eoy2026-60k-65k | next/1 | 0.5× | 2 | 1 | 1 | 0.2 | 0.000674 | 2.92 | 8.42% | 1.7951 |
| us-crypto-btc-eoy2026-60k-65k | next/1 | 0× | 2 | 1 | 1 | 6.23 | 0.003948 | 179.32 | 0.80% | 1.0671 |
| us-crypto-btc-eoy2026-60k-65k | next/5 | Hold, 1× | 5 | 0 | 5 | 6.53 | 0.005641 | 190.96 | 1.08% | — |
| us-crypto-btc-eoy2026-60k-65k | next/5 | 0.5× | 6 | 1 | 5 | 6.63 | 0.005901 | 190.96 | 1.13% | 1.7951 |
| us-crypto-btc-eoy2026-60k-65k | next/5 | 0× | 6 | 1 | 5 | 6.63 | 0.005370 | 190.96 | 1.03% | 1.0671 |
| us-crypto-btc-eoy2026-65k-70k | same/1 | Hold | 1 | 0 | 1 | 0.03 | 0.000205 | 0.87 | 8.55% | — |
| us-crypto-btc-eoy2026-65k-70k | same/1, same/5 | 1× | 3 | 2 | 1 | 10.03 | 0.001100 | 264.18 | 0.15% | 2.027 |
| us-crypto-btc-eoy2026-65k-70k | same/1, same/5 | 0.5× | 3 | 2 | 1 | 10.03 | 0.001035 | 263.31 | 0.14% | 1.8908 |
| us-crypto-btc-eoy2026-65k-70k | same/1, same/5 | 0× | 3 | 2 | 1 | 10.03 | 0.000915 | 263.31 | 0.13% | 1.7158 |
| us-crypto-btc-eoy2026-65k-70k | same/5 | Hold | 3 | 0 | 3 | 11 | 0.001100 | 320.70 | 0.13% | — |
| us-crypto-btc-eoy2026-65k-70k | next/1 | Hold | 1 | 0 | 1 | 0.03 | 0.000205 | 0.87 | 8.55% | — |
| us-crypto-btc-eoy2026-65k-70k | next/1, next/5 | 1× | 2 | 2 | 0 | 1 | 0.001038 | 0.11 | 340.53% | 2.0214 |
| us-crypto-btc-eoy2026-65k-70k | next/1, next/5 | 0.5× | 2 | 2 | 0 | 1 | 0.000948 | 0.11 | 311.95% | 1.8853 |
| us-crypto-btc-eoy2026-65k-70k | next/1, next/5 | 0× | 2 | 2 | 0 | 1 | 0.000828 | 0.11 | 273.54% | 1.7102 |
| us-crypto-btc-eoy2026-65k-70k | next/5 | Hold | 2 | 0 | 2 | 1 | 0.001004 | 29.23 | 1.25% | — |
| us-crypto-btc-eoy2026-70k-75k | same/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 18.92 | 0.011188 | 552.09 | 0.74% | — |
| us-crypto-btc-eoy2026-70k-75k | same/5 | Hold, 1×, 0.5×, 0× | 4 | 0 | 4 | 89.82 | 0.053114 | 2,616.90 | 0.74% | — |
| us-crypto-btc-eoy2026-70k-75k | next/1 | Hold, 1×, 0.5×, 0× | 1 | 0 | 1 | 81 | 0.047899 | 2,362.91 | 0.74% | — |
| us-crypto-btc-eoy2026-70k-75k | next/5 | Hold, 1×, 0.5×, 0× | 3 | 0 | 3 | 133.6 | 0.079003 | 3,893.83 | 0.74% | — |

</details>
