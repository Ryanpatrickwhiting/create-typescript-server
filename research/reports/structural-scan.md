# Universe-wide scan for arbitrage, and the Polymarket US quote cache (2026-12-03)

Read-only research on public market data. Nothing was traded and no trading API was authenticated.

## Result

1. **No arbitrage above the alert thresholds (net ≥ $20 and ≥ 15% annualized) exists in any structure I could
   test across all three venues.** Every open event on Kalshi, Polymarket US and international Polymarket was
   screened; the details and counts are below.
2. **The one large finding of the day was false, and the reason matters for the whole project.** Kalshi and
   Polymarket US list the same crypto contracts (715 matched strike pairs), and their order books appeared to cross
   repeatedly for $20-85 per fill. Polymarket US serves its public order book through a **30-second cache**. Over
   four hours, read at the moment the cache refreshes, the same pairs crossed in 81 of 25,383 samples for $386.49.
   Read 15 seconds later from the cache, they "crossed" in 761 of 25,147 samples for $5,652.14. Most of the gap is
   the age of the quote. What is left on fresh quotes is eight fills of $20-56 in four hours, each about one second
   behind a price jump and gone by the next sample. The venue's trade tape then shows that in the three largest a
   trade had already printed through the quote before I read it: the public book lags the exchange by a second or
   two even when the cache is fresh.
3. **Every Polymarket US order book this project stored before 2026-12-03 18:51:53 UTC shows quotes up to 30
   seconds older than its timestamp.** The collector and the macro recorder now store the time of the quote
   instead. Earlier conclusions about Polymarket US ("nothing tradable") stand, because stale quotes create false
   gaps rather than hide real ones of any size, but any Polymarket US gap seen in the seconds after a data release
   before the cut-over is unconfirmed.
4. **The one identical contract with heavy volume on both US venues, the 15-minute "BTC up or down", trades inside
   the fees.** Compared on the two venues' public trade tapes for 24 windows of Dec 2, no one-second bucket
   crossed after fees, and neither venue leads the other. Over 30 days and 2,840 markets, no price band of
   Kalshi's contract pays a taker after fees.

## The Polymarket US cache

`GET https://gateway.polymarket.us/v1/markets/{slug}/book` (and `/bbo`, and the event lists) answer with
`cache-control: public, max-age=30` and `cf-cache-status: HIT`.

- [`scripts/book-freshness.mjs`](../scripts/book-freshness.mjs) polled one BTC pair every 300 ms for 75 seconds
  (18:32-18:33 UTC, 27 minutes before its fixing): Kalshi's top of book changed 232 times, the Polymarket US book
  changed twice, 30.2 seconds apart. In the last 12 seconds of that window Kalshi moved from 0.41 to 0.58 while
  Polymarket US still showed 0.32 / 0.39.
- The `last-modified` header is the second the cache stored the copy, and the payload changes exactly when that
  stamp changes. The `age` header runs a few seconds ahead of it and is missing in the first second, so
  `date - last-modified` is the measure used ([`cacheInfo`](../src/venues/polymarketUs.ts), tested).
- Kalshi's book (`x-cache: Miss from cloudfront`) is live. International Polymarket's CLOB book is not cached.

### Matched comparison

[`scripts/cross-crypto.ts --record`](../scripts/cross-crypto.ts) reads each watched pair once per cache lifetime,
timed to just after the Polymarket US copy expires, with Kalshi's book requested in the same instant (median 9 ms
between the two receive times). About 15 seconds later it reads the same pair again from the cache on purpose, as
a control. Fills are the engine's depth-walked, fee-aware two-leg fills, capped at 1,000 contracts.

Recording 2026-12-03 18:44:44-22:44:41 UTC (four hours, four hourly fixings), 277 distinct pairs, 60 watched at a
time (hourly, daily and weekly "above" strikes on BTC, ETH, SOL, XRP).

| Polymarket US book | samples | with a net-positive fill | net ≥ $20 | sum of net over samples |
|---|---|---|---|---|
| fresh (cache age ≤ 1 s), `api` fee | 25,383 | 81 (0.32%) | 8 | $386.49 |
| same pairs ~15 s later from the cache, `api` fee | 25,147 | 761 (3.03%) | 86 | $5,652.14 |
| fresh, `api-rebate` fee | 25,383 | 120 (0.47%) | 8 | $538.11 |
| same pairs ~15 s later, `api-rebate` fee | 25,147 | 1,085 (4.31%) | 113 | $7,856.19 |

All samples by cache age (`api` fee): 0-1 s 0.3% of samples with a fill, 2-10 s 3.0% (427 samples), 11-20 s 3.0%,
21-31 s 8.3% (240 samples). Reading a quote 15 seconds old multiplies the apparent fills by about ten and the
apparent dollars by about fifteen.

On fresh quotes the fills form 80 episodes worth $394.84 at first sight (median $0.25). Two lasted to the next
sample 30 seconds later, where $0.77 was left. 51 of the 80 began within 30 minutes of a fixing. In the fresh
samples the exchange's own `transactTime` was a median 2.9 s (90th percentile 37.5 s) before the read: the
Polymarket US book changes every few seconds, against roughly three times a second on Kalshi.

### The eight fresh-quote fills of $20 or more

These pass the project's alert thresholds in form (net ≥ $20; the horizon is minutes, so any return annualizes far
above 15%). All eight are the same event: BTC or ETH jumps, Kalshi reprices at once, and the Polymarket US book
read at that instant had last changed 3 to 25 seconds earlier.

| read (UTC) | Kalshi market | Kalshi bid / ask | Polymarket US bid / ask | its book last changed | engine fill |
|---|---|---|---|---|---|
| 18:55:49.650 | KXBTCD-26DEC0314-T51799.99 | 0.30 / 0.31 | 0.50 / 0.55 | 3.0 s before | 258 contracts, $40.51 |
| 20:46:24.995 | KXBTCD-26DEC0316-T51799.99 | 0.65 / 0.66 | 0.44 / 0.53 | 4.2 s | 473, $26.97 |
| 20:46:25.261 | KXBTCD-26DEC0316-T52299.99 | 0.22 / 0.24 | 0.06 / 0.12 | 4.5 s | 1,000, $56.15 |
| 20:46:25.592 | KXBTCD-26DEC0316-T52099.99 | 0.38 / 0.41 | 0.18 / 0.23 | 3.3 s | 462.75, $40.35 |
| 20:46:27.052 | KXETHD-26DEC0316-T1599.99 | 0.66 / 0.67 | 0.45 / 0.52 | 5.3 s | 510, $31.68 |
| 20:54:27.701 | KXBTCD-26DEC0316-T52299.99 | 0.53 / 0.54 | 0.36 / 0.43 | 4.4 s | 510, $22.74 |
| 20:55:39.297 | KXBTCD-26DEC0316-T52499.99 | 0.37 / 0.39 | 0.20 / 0.28 | 7.1 s | 1,000, $33.69 |
| 21:20:11.870 | KXBTCD-26DEC0317-T53499.99 | 0.45 / 0.46 | 0.26 / 0.33 | 24.9 s | 514, $29.56 |

Kalshi's public trades for the 52,300 strike show how short the window is. It traded at 0.09 at 20:46:22, then 27
trades in the single second 20:46:24 took it from 0.13 to 0.24; my read came at 20:46:25.261. By 20:46:31 Kalshi
was back at 0.18 and by 20:46:35 at 0.16-0.17. So the Polymarket US quote was about one second behind a spike
that half reversed within ten seconds, and the Kalshi leg of the fill (selling at 0.22) was itself gone in six
seconds. None of the eight was there 30 seconds later.

What this is: Polymarket US makers in the strike ladders reprice a second or more after Kalshi during a jump, and
they leave real size (250 to 1,000 contracts) while they do. What it is not: a gap that waits. Catching it means
seeing the jump, hitting the Polymarket US quote and hedging on Kalshi inside roughly a second, against the
makers' own repricing and anyone else doing the same, with a hedge leg that moves as fast as the spike.

### The trade tape says most of those quotes were already gone when I read them

Polymarket US's time-and-sales file for this trade date (7,087,044 executions; published 23:30 UTC) settles what
the order book could not. [`scripts/stale-quote-tape.mjs`](../scripts/stale-quote-tape.mjs) lines up, second by
second, the Polymarket US executions and Kalshi's public trades around each of the eight reads.

- **In three of the eight, including the three largest of the 20:46 cluster, a trade had already printed through
  the quote before my read.** 52,300 strike: 250 contracts traded at 0.16 at 20:46:24.475; the book I received at
  20:46:25.261 still offered 266 at 0.12 and said it had last changed at 20:46:20.721. 52,100 strike: 250 traded
  at 0.33 at 20:46:24.663; the book read at 20:46:25.592 still offered 0.23. ETH 1,600: trades at 0.64, 0.64 and
  0.68 between 20:46:25.195 and 20:46:26.018; the book read at 20:46:27.052 still offered 0.52. A trade cannot
  print above a resting ask, so **the public order book, even on a copy the cache fetched that instant, was one to
  two seconds behind the exchange.** Those three "fills" ($56.15, $40.35, $31.68) did not exist when I saw them.
- **Almost nothing traded at the stale prices.** Across the eight windows, after Kalshi's jump, 7.1 contracts
  printed on Polymarket US on the stale side of the recorded quote (3 at 0.50 against a 0.53 ask, 2 at 0.12 and
  2.1 at 0.20-0.23), all within 0.5 s of the jump. In four windows no trade printed at or through the quote at
  all. (A further 55.7 contracts printed at 0.30 nine seconds before the 21:20 read, when Kalshi was itself at
  0.33-0.34, so that quote was not stale then.)
- **Polymarket US repriced inside the same second as Kalshi.** In the 20:46:24 jump Kalshi's 52,300 strike went
  from 0.09 to 0.24 within that second; Polymarket US traded 2 contracts at 0.12 at 24.167 and 250 at 0.16 at
  24.475. Whoever bought those 250 and sold on Kalshi at 0.22 a second later made about $10 after fees, and
  Kalshi was at 0.18 six seconds on. That is the real size of the prize per jump per strike, and the time allowed.

So the eight fresh-quote fills are not evidence of an executable gap. The quote lag that produced the stale-cache
artifact exists in a smaller form even without the cache.

Volume in these strike ladders is also small: 138,103 shares traded on Polymarket US across the watched pairs in
the four hours. (Polymarket US's crypto volume is in the "up or down" contracts, covered below.)

**My first recording is withdrawn.** Before finding the cache I polled every 10 seconds and measured 170 of 2,386
samples (7.1%) with a fill and $399.84 over 120 episodes in 13 minutes, six of them at or above $20. That was the
cache, and the file was also written by two copies of the recorder at once after a restart left the old process
alive. I reported the crypto ladders as a likely opportunity in progress notes on that basis; it is not one.

### What could still be real there

Whether a taker with Polymarket US's real-time feed could hit resting size in the second or so before its makers
reprice cannot be measured from the public order book. It needs the authenticated feed, which the ground rules of
this project exclude, and it is a speed race against the venue's own market makers, not arbitrage. The trade tape
can show after the fact whether anyone did.

### Contract equivalence (for the record)

Polymarket US "at or above K at time T" and range contracts on BTC, ETH, SOL and XRP settle on the simple average
of the 60 CF Benchmarks real-time index prices in the last minute before T, the same as Kalshi's KXBTCD/KXBTC,
KXETHD/KXETH, KXSOLD/KXSOLE and KXXRPD/KXXRP. One residual difference: Polymarket US rounds the average to two
decimals, and Kalshi's text compares against K minus one price step without stating a rounding. The matcher and
both rule texts are in [`src/arb/cryptoMatch.ts`](../src/arb/cryptoMatch.ts) (5 tests, including the XRP case where
comparing strikes in cents once paired 0.84 with 0.85).

## The 15-minute "up or down" contracts: the same contract, heavily traded, compared on trade tapes

Polymarket US's crypto volume is not in the strike ladders above. Its public time-and-sales file for trade date
2026-12-02 (17:00 ET Dec 1 to 17:00 ET Dec 2; 7,210,822 executions across all products) shows $36.2M of BTC
contracts, of which $35.25M is "BTC up or down" in 5- and 15-minute windows (3,423,586 executions in 384 markets),
$0.80M hourly up/down, and only $0.135M hourly "above" strikes. ETH up/down traded $1.29M.

Kalshi lists the 15-minute contract too. `cpc-btc-updown-15m-2026-12-03-1900z` and `KXBTC15M-26DEC031415-15` both
pay YES/Up if the 60-second average of CF Benchmarks' BRTI before 19:15 UTC is at least the average before 19:00,
rounded to two decimals, and both showed the same target price (51,794.02). Kalshi has no 5-minute contract.

Both venues publish every trade: Polymarket US in the daily file (nanosecond times, price, quantity, no aggressor
side), Kalshi through `GET /markets/trades` (microsecond times, price, count, taker side). So this pair can be
compared on executions instead of cached quotes. [`scripts/pmus-tape.mjs`](../scripts/pmus-tape.mjs) streams the
file and keeps the crypto rows; [`scripts/updown-tape.ts`](../scripts/updown-tape.ts) pairs the windows and
compares the tapes per time bucket. A bucket counts as crossed only if every print in it was on the far side: the
lowest Polymarket US print above the highest Kalshi ask lifted (or the lowest Kalshi bid hit above the highest
Polymarket US print), after both fees and 1¢ for the unknown aggressor side.

24 windows spread evenly over the trade date (every fourth window; Polymarket US 3,700,985 contracts and $1.63M,
Kalshi 123,885,954 contracts):

| bucket | buckets where both traded | crossed, `api` fee | crossed, `api-rebate` fee | same trade one bucket later, at that bucket's worst prices |
|---|---|---|---|---|
| 1 s | 15,093 | 0 | 13, $0.70 on 1,048 contracts | −$10.16 (rebate) |
| 250 ms | 29,803 | 8, $0.17 on 339 contracts | 63, $3.58 on 4,258 contracts | −$1.85 (`api`), −$5.97 (rebate) |

- The two venues' volume-weighted trade prices in the same second differ by a median 0.66¢, 1.68¢ at the 90th
  percentile and 3.03¢ at the 99th (largest 8.87¢). In the last minute of a window: median 0.9¢, 99th percentile
  5.27¢. The two taker fees at a price of 0.50 add up to 3.49¢ (1.75¢ Kalshi, 1.74¢ Polymarket US `api`).
- Neither venue leads. The correlation of one-second price changes is 0.755 in the same second, 0.174 with Kalshi
  one second ahead and 0.196 with Polymarket US one second ahead (0.50, 0.20 and 0.21 at 250 ms).
- So on the one identical contract with real volume on both venues, prices stay inside the fees, and the few
  crossings are a few cents on a few hundred contracts that lose money to anyone one bucket late.

### Are Kalshi's 15-minute prices calibrated?

[`scripts/updown-calibration.ts`](../scripts/updown-calibration.ts) reads the public one-minute candles (YES bid
and ask at the end of each minute) and the result of every settled `KXBTC15M` market in the last 30 days: 2,840
markets from 2026-11-03 19:45 to 2026-12-03 19:30 UTC, 71,968 observations of "a taker buys one side at the quote
with 1-14 minutes left". Per price band and time left, net profit per contract after Kalshi's fee:

- No band qualifies as mispriced (rule: the 95% lower bound of the win rate, counting each market once, above
  break-even, and a positive result in both halves of the sample). Of the 36 cells, 30 are negative; the net
  result runs from −5.5¢ to +1.5¢ a contract, leaving out the one cell discussed below.
- At even money the taker loses a little less than the 1.75¢ fee: at 0.45-0.55 with 10-14 minutes left the side
  bought won 50.1% at an average price of 0.497, net −1.30¢ (s.e. 0.31¢).
- Near-certain contracts are fairly priced: 0.95-0.995 with 2-4 minutes left won 97.8% at an average 0.979
  (−0.27¢, s.e. 0.38¢); with one minute left 98.5% at 0.981 (+0.30¢, s.e. 0.57¢). One cell looks good and is not:
  0.95-0.995 with 10-14 minutes left won 78 of 78 observations in 57 markets (+3.60¢), which fair pricing at 0.961
  produces about one time in ten.
- Buying NO did better than buying YES in every band below 0.95, by 0.3¢ to 3.7¢ a contract. BTC fell through the
  sample and YES won 47.5% of markets; the market already leaned that way (mean YES mid 0.4906 one minute in).
  One falling month cannot separate a standing "Up" premium from the trend. It is worth re-running after a rising
  month and is not a finding now.

The candles carry prices only, so none of this measures size.

### ETH, the thinner contract

The same two tests on `KXETH15M` against `cpceth-eth-updown-15m-*`:

- Tapes, 12 windows of the same trade date (Polymarket US 177,913 contracts and $78,304; Kalshi 3,783,068
  contracts), one-second buckets: 3 of 3,344 buckets crossed under the `api` fee for $0.18 on 95 contracts, and
  the same trades one second later lost $1.50. Under `api-rebate`: 19 buckets, $1.21, and −$3.08 one second later.
  The gap is wider than in BTC (median 0.91¢, 99th percentile 4.49¢) and there is still no lead: correlation 0.625
  in the same second, 0.200 and 0.198 one second apart.
- Calibration, 2,840 markets over the same 30 days (71,119 observations; YES won 48.3%): no band qualifies, 30 of
  36 cells are negative, range −4.9¢ to +2.5¢ a contract.
- NO did not beat YES across the board here (YES was better in four of nine bands), which is one more reason to
  read the BTC "Down beats Up" pattern as the month's trend and not a standing premium.

## What was screened

Universe downloaded 2026-12-03 18:08-18:20 UTC with [`scripts/universe.mjs`](../scripts/universe.mjs): Kalshi
19,483 open events with 165,865 markets, Polymarket US 4,361 events with 22,228 markets, international Polymarket
16,739 events with 264,619 markets. Screens run on listed best quotes; every hit worth reading was then re-priced
on order-book depth with the fee-aware engine. Polymarket US listed quotes are often 0.01-0.99 contracts, so a
listed-quote edge there means little until it is re-priced.

| structure | scope | screen hits | after reading rules and re-pricing |
|---|---|---|---|
| Buy every YES in an exhaustive set for under $1, or every NO in a mutually exclusive set for under k−1, one venue ([`structural-screen.mjs`](../scripts/structural-screen.mjs), edge ≥ 0.5¢) | Kalshi: 11,405 mutually exclusive events. Polymarket US: 408 single-winner events. Polymarket: 4,322 | 115 / 23 / 5 | None. The Kalshi and Polymarket hits are sets that are exclusive but not exhaustive ("What will be the 51st state?"), or have unpriced legs. Polymarket US: TIME Person of the Year is not exclusive (every member of a group pictured on the cover counts); NFL season-series YES sets were real but worth $0.07 and $0.23 at displayed size. |
| A higher strike priced above a lower one, one venue | Kalshi: 7,289 events with strike metadata | 8 | None. The surviving hit (KXSTARSHIPSPACE-26) is "exactly N" markets mislabelled as thresholds. |
| The same, crypto ladders on both US venues ([`crypto-ladder.ts`](../scripts/crypto-ladder.ts)) | 1,338 Kalshi and 604 Polymarket US "above" markets | 0 | No pair where the higher strike's bid exceeds the lower strike's ask. |
| A crypto range bucket against the two strikes that bound it (three legs, same fixing; same script, listed quotes) | 976 Kalshi and 531 Polymarket US buckets (19:00 UTC) | 0 | No bucket where bid(K2) + bid(bucket) exceeds ask(K1), or bid(K1) exceeds ask(K2) + ask(bucket), after fees. |
| An earlier deadline priced above a later one ("X by March" over "X by June"), one venue ([`date-ladder.mjs`](../scripts/date-ladder.mjs), edge ≥ 0.5¢) | Kalshi: 736 ladders, 5,151 pairs. Polymarket: 502 ladders, 1,988 pairs. Polymarket US: 2 ladders | 0 | The nearest miss is 0.42¢ a contract on a 4¢ market (Polymarket, "Abstract launches a token by Dec 31" bid 0.044 against "by March 31" ask 0.039). |
| Kalshi vs Polymarket US, game winners ([`cross-games.mjs`](../scripts/cross-games.mjs)) | 839 contests matched of 1,441 Kalshi and 2,352 Polymarket US two-way markets | 4 | None before a game starts. The four were in-play quote noise or an expired Polymarket US market. Kalshi three-way (draw) events were excluded as a different product. |
| Kalshi vs Polymarket US, multi-candidate events ([`cross-futures.mjs`](../scripts/cross-futures.mjs), [`verify-hits.ts`](../scripts/verify-hits.ts)) | 196 events and 3,428 candidates matched by label, title and price agreement | 55 with a listed edge ≥ 1¢ | 32 net-positive fills on live books, the largest $12.00 (1.49% over about 705 days). None reaches $20. Best annualized: $3.10 at 2.99% over 29 days (Pedro Sánchez leaving office by year end). |
| Kalshi vs international Polymarket, multi-candidate events (same scripts, `--other pm`) | 219 events and 2,502 candidates | 54 | 49 net-positive fills at up to 5,000 contracts. Two reach $20: $127.84 at 2.62% (Oscar Best Director long shot: Kalshi YES at 1¢ against Polymarket NO; under 10% annualized if it settles at a mid-March 2027 ceremony, a date I did not check) and $54.08 at 1.09% over about 705 days. None reaches 15% annualized. International Polymarket is not open to US persons. |
| Kalshi vs Polymarket US, crypto strike ladders | 715 pairs | see above | A stale-quote artifact. |

Two matcher errors were found by reading the top hits and are fixed: candidates are now paired on identical labels
first, and the candidate with the fewest possible partners chooses first. Before that, "Paris FC" was paired with
Paris Saint-Germain and Kalshi's "Milan" with Inter Milan, which printed two false fills of $158 and $195, and
Donald Trump was confused with Donald Trump Jr.

Not screened: sets that mix venues leg by leg beyond the NO set in `cross-futures.mjs`; Polymarket US weather, gas
and Treasury-yield families, whose rules differ from Kalshi's (data source, "any date" highs); monthly crypto
one-touch markets, which share the index method but list at different times.

## What changed in the code and the collectors

- [`src/venues/polymarketUs.ts`](../src/venues/polymarketUs.ts): `getBook` now returns `ts` = the time the cache
  stored the copy (the time of the quotes) and `receivedTs` = receive time. Skew limits in the engine, the watcher
  and the database replay therefore compare real quote times. `getBookWithCacheInfo` returns the cache age for
  callers that time their own reads.
- The order-book collector was restarted on that code. Its first cycle ran at **2026-12-03 18:51:53 UTC**. From
  then on a `polymarket_us` row has a whole-second `ts` (`ts % 1000 = 0`), and two reads of the same cached copy
  are one row. Earlier rows keep receive-time stamps.
- The macro raw recorder ([`scripts/raw-book-recorder.mjs`](../scripts/raw-book-recorder.mjs)) stores
  `lastModified` and `cache` with every response since its restart at 18:52:24 UTC (first snapshot 18:53:00), and
  [`scripts/import-raw-snapshots.ts`](../scripts/import-raw-snapshots.ts) uses it. This is in place before the
  November jobs report on Dec 4 at 13:30 UTC.
- `scan.ts` (live) now says when a pair's books are too far apart in time to compare instead of printing "no fill".

## Limitations

- The matched comparison covers four hours of one afternoon in which BTC moved sharply several times. Reproduce it
  with `node scripts/cross-crypto-report.mjs data/crypto-fresh` (the recording itself is not in git).
- A pair is sampled once per 30 seconds on fresh quotes, so how long each of the eight fills lasted is known only
  as "less than 30 seconds", and shorter ones between samples are not seen.
- "Fresh" means the cache fetched the copy for that request. The trade tape shows the origin's answer was itself
  one to two seconds behind the exchange in the three cases where that could be tested, so no reading of the
  public Polymarket US book is a real-time quote.
- Cross-venue label matching can still pair two different questions with the same candidates. Title similarity
  and price agreement are required, and every fill listed here was read, but the matched counts include events I
  did not read.
- Screens use one download of listed quotes. A gap that opens and closes between downloads is not seen.
