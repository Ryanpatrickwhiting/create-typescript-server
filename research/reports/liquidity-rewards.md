# Kalshi's liquidity rewards: do resting orders earn more than they lose?

Written 2026-12-09 (UTC). Read-only research on public data. Nothing here was traded, and nothing here is advice.

## Result

**Not confirmed. No rule about which rewarded markets are safe to rest in has survived a fresh sample.** Kalshi
pays about $100,000 a day to people who keep orders resting in about 6,000 markets. Measured on everyone resting
orders together, the share of the reward kept after trading losses was 0.48, -0.64, -0.39 and 0.89 in four
samples of 2,000 markets: it turns on a handful of heavily traded markets each time. Two narrower rules each looked
good where they were found and failed on data pulled afterwards: days following a day with no trades (0.72 on the
replication, then 0.46 and 0.28 on unseen events; 0.54 in the fourth sample), and quiet markets more than 30 days
from expiration (0.76 to 0.86 where found, 0.32 on the fourth sample). Quiet rewarded markets were never net
losers as a group, but the margin is unreliable and comes with rare large losses.

What remains open is the newcomer's own position, which the history cannot show. A snapshot implies large rewards
for small orders in thinly contested markets ($359 a day on $10,000 at one moment, already down to about $270 two
and a half hours later). Forward tests that follow one hypothetical newcomer's orders are recording now and need at
least five days of books.

| Test | Sample | Events | Rewards | Makers' trading result | Share of reward kept | t | Verdict |
|---|---|---|---|---|---|---|---|
| L (all rewarded markets) | markets 1–2,000 | 942 | $281,967 | −$146,630 | 0.48 | 2.36 | fail (bar 0.5 and 2.5) |
| R1 (same, replication) | markets 2,001–4,000 | 930 | $280,990 | −$461,558 | −0.64 | −0.40 | fail |
| R1d (replication, new events only) | 392 markets | 233 | $62,648 | −$433,343 | −5.92 | −0.88 | fail |
| R2 (previous day had no trades) | replication | 810 | $126,605 | −$35,284 | 0.72 | 6.23 | **pass** |
| R2d (same, new events only) | replication | 192 | $24,013 | −$13,055 | 0.46 | 2.42 | fail, narrowly |
| R3 (previous day had no trades) | Nov 10–24, 2,000 new markets | 741 | $51,043 | −$36,980 | 0.28 | 1.45 | fail |
| R3d (same, new events only) | Nov 10–24 | 720 | $48,544 | −$35,258 | 0.27 | 1.38 | fail |
| R4 (quiet and over 30 days to expiration, new events) | Oct 27–Nov 10, 2,000 new markets | 205 | $12,395 | −$8,438 | 0.32 | 1.23 | fail |

Test L is shown with the two marking corrections from the independent review. As first scored it was 922 events,
$276,267, −$146,702, 0.47, t 2.26: the same verdict.

## How the program works

Sources: Kalshi's help page, the rule filing of 2026-07-15 and the amendment filed 2026-10-14 (links at the end).

- Each rewarded market has a pool for a period of one to seven days, a target size (1,000 contracts in every
  program listed) and a discount factor of 0.5.
- Once a second Kalshi looks at the book. On each side it walks down from the best bid, taking every order at each
  price, until the target size is reached. The price at which one fifth of the target is reached is the reference
  price. An order at or above the reference price scores its size; each cent below halves the score.
- A snapshot counts only if the market is open and both sides reach the target size. A user's share of the pool is
  their share of the summed scores, and the pool is scaled down by the fraction of snapshots that counted.
- Payments under $1.00 for a period are not made. There is no cap per user.
- Kalshi's affiliates and members with market-maker obligations in a market are not eligible in that market.
- The program ends on January 1, 2027 unless extended. It was extended once before.

## What the book looked like (Test L2, 2026-12-08 23:06 UTC)

5,975 markets had a pool running. 4,231 of them were open, on the 1-cent grid and held the target size on both
sides; their pools came to $91,996 a day. In 508 more the pool ($11,394 a day) was not being paid out because one
side was short of 1,000 contracts.

Adding 250 contracts a side at the reference price in each counted market would have held a median 6.1% of the
score. Summed over all of them that is $7,706 a day on $976,815 of resting collateral (0.79% a day) **before any
fills**. By the market's 24-hour volume:

| 24-hour volume | Markets | Newcomer's reward per day | Collateral | Per day |
|---|---|---|---|---|
| none | 2,744 | $3,559 | $627,698 | 0.57% |
| 1–100 | 601 | $1,061 | $138,435 | 0.77% |
| 100–1,000 | 450 | $1,167 | $106,220 | 1.10% |
| over 1,000 | 436 | $1,920 | $104,463 | 1.84% |

These are one moment's figures and assume the newcomer's orders leave everyone else's unchanged.

## Test L: all rewarded markets

Rules fixed beforehand in [`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md). Sample: programs
that ended between 2026-11-24 and 2026-12-08, 2,000 markets chosen by hash. For every public trade inside a program
period the resting side's result is the opposite of the taker's, marked at settlement or at the current midpoint.
The reward is the full posted pool, which is an upper bound.

- Makers lost 0.81 cents a contract on 18.0 million contracts. 82% of events were positive after rewards; the
  median event made $121 and the worst lost $32,702.
- The loss sits where the trading is. Markets with no trades in the period kept the whole reward (517 markets,
  $47,199). The busiest third of traded markets lost $118,600 against $110,839 of rewards.
- Markets already settled when scored kept nothing (−0.03); markets still open kept 0.95. Part of that gap is real
  (settlement is when resting orders get picked off) and part is that open positions are marked at a midpoint that
  can still move. The review puts the cost of marking open positions at the bid or ask instead at $15,120.
- The pre-declared cut to `series_lip` programs passed in this sample (0.67, t 3.36) and failed in the
  replication (−0.89), so it does not stand.

## Replication

Added after Test L was scored and before any replication tape was downloaded. Same program listing and window,
markets ranked 2,001 to 4,000 by the same hash.

**R1 fails.** One market accounts for it: `KXDANCINGWITHTHESTARS-26DEC31-EFRE` cost resting orders $631,695 on
1.98 million contracts against a $50 reward. Without that one market the sample keeps 1.61 of its rewards, because
other markets in the same events gained (the other finalist's market made resting orders $212,438). A result that
swings from −0.64 to 1.61 on one market is not a result. Most of that volume was ordinary betting on a popular
event, not reward farming, which is the review's first point: the public tape shows every resting order, including
people who were never there for the reward.

**R2 passes, R2d narrowly fails.** Market-days whose previous UTC day was fully covered by a program and had no
trades:

| | Market-days | With any trade | Net negative | Rewards | Trading result | Kept | t |
|---|---|---|---|---|---|---|---|
| Test L sample (found after the fact) | 9,879 | 17% | 4.8% | $125,394 | −$31,075 | 0.75 | 7.31 |
| Replication (R2) | 9,575 | 17% | 4.6% | $126,605 | −$35,284 | 0.72 | 6.23 |
| Replication, events not in Test L (R2d) | 1,745 | 16% | 4.7% | $24,013 | −$13,055 | 0.46 | 2.42 |

R2 shares 697 of its 930 events with Test L (same event, different market), so it is not independent of the sample
the rule was found in. R2d removes that overlap and is the cleaner test; it misses both bars by a little (0.46
against 0.5, t 2.42 against 2.5) on a fifth of the data. In all three, about one quiet day in twenty loses more
than it earns, and the ten worst days hold half to four fifths of the whole loss (for example 15,494 contracts
through `KXMLBNEXTTEAM-26SIMANAGA18-TEX` on the day of a signing).

## Test R3: an earlier fortnight

Declared after the replication and before its data was pulled, with the code unchanged: programs that ended between
2026-11-10 and 2026-11-24, 2,000 markets not in either earlier sample.

**R3 and R3d fail.** On 3,468 quiet market-days the group kept 0.28 of $51,043 (t 1.45). The shape is the same as
before: 16% of quiet days had any trade, 5.0% lost more than they earned, and the ten worst days hold $23,770 of
the $36,980 loss (a weekly shipping-count market, three auction-price markets, a currency market). Without the five
worst days the figure is 0.62; with them it is 0.28. All markets together kept −0.39 in this window.

Taking the two samples that share no events with the one the rule was found in (R2d and R3d), the group kept
$24,244 of $72,557, a third.

## What this does and does not show

- **It measures the group, not a newcomer.** Rewards go by share of score; losses go to whoever is filled. Someone
  who cancels slower than the incumbents takes a larger share of the bad fills than of the score. Nothing in the
  historical tape can measure that.
- **The reward side is an upper bound.** The full pool is counted although snapshots where a side was short reduce
  it, and actual payments are not public.
- **The trading side mixes in everyone.** Designated market makers, who cannot collect the reward, and ordinary
  resting bettors are in the tape and cannot be separated.
- **The losses are rare and large.** A quiet market pays a few dollars a day (about $13 per market-day for the
  whole group) until news arrives, and then one day can take back months of it.
- **Arithmetic, not a forecast:** the snapshot's 0.57% a day in zero-volume markets, times the 0.27 to 0.46 kept in
  the two independent samples, would be about 0.15% to 0.26% a day on resting collateral for a newcomer who was
  filled no worse than the group. That last condition is the unproven part, and neither sample's figure is
  statistically distinguishable from zero at the bar set beforehand.
- **The program is scheduled to end on January 1, 2027.**

## Independent review

Codex reviewed the test adversarially ([`review-liquidity-rewards.md`](review-liquidity-rewards.md)). It reproduced
the Test L figures to the dollar from the raw files, re-downloaded five tapes that matched exactly, and found six
problems. None changes a verdict. All were fixed before the replication was scored or any forward book was read:

1. Markets with no trades were dropped for lack of a mark (88 markets, $5,700 of rewards), and 25 markets with
   scalar settlements were not marked at their settlement value. Fixed; Test L moves from 0.47 to 0.48.
2. The quiet-day cut counted a partly covered previous day as quiet (1,444 of 10,943 rows). Fixed; the cut
   strengthened from 0.65 to 0.75.
3. The replication shares events with Test L. Event-disjoint versions (R1d, R2d) added.
4. The forward simulator stopped quoting on gross fills instead of net inventory, did not top orders back up, and
   paid a full interval's reward to an order filled seconds into it. Rewritten and re-tested.
5. The forward scoring charged collateral and applied the $1 minimum loosely. Rewritten.
6. Two rounding edge cases in the share calculation. Fixed.

## Where the quiet-day losses sit, and a portfolio figure (exploratory)

Looking afterwards at all three samples, the quiet-day losses are in markets near their expected expiration. Quiet
market-days with more than 30 days to run kept 0.86 in the Test L sample, 0.76 on the replication's unseen events
and 0.85 on R3's unseen events. That split was found by looking, so it is not evidence, and **Test R4, on a
fourth sample pulled afterwards, failed it**: 750 such market-days in 205 events kept 0.32 of $12,395 (t 1.23).
One software-company market that settled early cost $2,196 of the $8,438 loss although its listed expiration was
144 days away, so the expiration field does not say when news arrives. In that same fourth sample the quiet days
within 30 days of expiration kept 0.68 and all markets together kept 0.84, the reverse of the earlier samples. The expiration field was checked for hindsight: of 74
markets that closed more than ten days before the date in their ticker, none had it moved to the actual close.

In the snapshot of 2026-12-08 23:06 UTC, 1,989 counted markets had no 24-hour volume and closed more than 30 days
out. A newcomer with 250 contracts a side in all of them would have been paid $2,743 a day on $468,900 before
fills. Taking the highest yield first, **$10,000 over 63 markets implied $359 a day (3.6%)**. In those markets much
of the resting size sits well below the reference price and scores little, so a small order at the reference price
holds a large share. This is one moment's arithmetic, not a result.

Codex attacked that figure ([`review-liquidity-rewards-portfolio.md`](review-liquidity-rewards-portfolio.md)):

- It reproduced both numbers and confirmed the reading of the rules: no minimum size or resting time, no limit on
  distance from the best price, no cap per member, and a member's share is the mean of its two side shares.
- **The yield was already being diluted.** At 01:40 UTC, two and a half hours later, orders left at their original
  prices in the top 20 markets would have earned half as much ($38 a day against $80). Re-pricing to the new
  reference prices and re-selecting gave $270 a day on $9,973 over 56 markets. Thirteen of the top 20 were award
  markets whose programs had started five minutes before the snapshot.
- **Stress loss about $6,200** on the 63-market book if, in every market, only the side that ends up losing were
  filled once. The 63 markets span 34 events.
- Resting bids need their full value in cash; rewards under $1.00 per market-period are not paid (61 of the 63
  would clear it); what members were actually paid is not public; Kalshi can withhold rewards for orders it
  investigates as abusive.

## The forward tests (L3, L3x, L5), running

A recorder stores the top of book for rewarded markets every five minutes, with each market's status, 24-hour
volume and schedule every hour. The scoring follows one newcomer with 250 contracts a side at the reference price:
queue position, fills from the public tape, inventory limit, the $1 minimum, time-weighted collateral.

- **L3** (400 markets): pass needs five days of coverage, 100 events, a positive mean with clustered t of 2.5, and
  0.1% a day on collateral. Recording started 2026-12-09 00:25 UTC and was interrupted from 06:29 to 20:53 UTC that day; earliest scoring December 15.
- **L3x** (1,600 markets, the 400 among them): the same rules, from 2026-12-09 01:38 UTC.
- **L5** (portfolio, on the 1,600): each day, the quiet far-dated markets with the highest implied yield, up to
  $10,000 of collateral, held for the day. Pass needs five days, a positive total, four fifths of days positive and
  at least $50 a day. It reports what the first snapshot implied beside what was realized, which is the measure of
  how fast the yield is competed away.

The recorder began as a process of the session. Since 2026-12-09 20:54 UTC it runs as the scheduled task
`PredictionMarketRewardBookRecorder` (`scripts/register-forward-recorder-tasks.ps1`), which restarts at logon.
Any further interruption adds that many days before scoring.

## Reproduce

```
node --import tsx scripts/lip/snapshot.ts <dir>            # Test L2
node --import tsx scripts/lip/fetch.ts <dir> [--offset 2000] [--first ISO --last ISO --exclude-sample dir,dir]
node --import tsx scripts/lip/score.ts <dir> [--exclude-events-of <other dir>]
node --import tsx scripts/lip/posthoc.ts <dir> [--exclude-events-of <other dir>]
node --import tsx scripts/lip/forward.ts data/lip-books <work dir> [--smoke]
```

## Sources

- [Kalshi help: Liquidity Incentive Program](https://help.kalshi.com/incentive-programs/liquidity-incentive-program)
- [Kalshi rule filing, 2026-07-15](https://www.cftc.gov/filings/orgrules/rules07152610358.pdf)
- [Kalshi amendment, filed 2026-10-14](https://www.cftc.gov/filings/orgrules/rules10142633813.pdf)
- [Kalshi designated liquidity provider program, filed 2026-10-19](https://www.cftc.gov/filings/orgrules/rules10182634499.pdf)
