# Can you follow the people who know? Large bets in Kalshi's personnel markets

Run on 2026-12-07. Read-only: Kalshi's public series list, settlement results and anonymous trade tape.

## Result

**No finding, and the sample is too small to say more.** In Kalshi's markets on cabinet exits, firings,
nominations, pardons and resignations, a large aggressive purchase of a cheap side was followed by that side
winning 41% of the time at an average follower's entry of 31 cents. That is 8.15 cents a contract after the fee,
with a standard error of 14.67 cents (t = 0.56), from 59 signals in only 12 events. The rule fixed before the data
was read needed 30 events, t of 2.5 or more, and a positive result in both halves. The halves were +28.13 and
−11.18 cents.

| | Signals | Events | Side won | Average entry | Profit per contract after fee | t (clustered by event) |
|---|---|---|---|---|---|---|
| Large bursts ($500 or more, price 40c or less): the test | 59 | 12 | 40.7% | 31.2c | +8.15c | 0.56 |
| Small bursts (under $50, same price cap): comparison | 3,082 | 58 | 20.4% | 17.0c | +2.43c | 0.28 |
| Large, first half by time | 29 | | | | +28.13c | |
| Large, second half by time | 30 | | | | −11.18c | |
| Large, bought YES | 48 | 10 | 45.8% | 31.5c | +13.05c | 0.61 |
| Large, bought NO | 11 | 5 | 18.2% | 30.3c | −13.26c | −1.27 |

## What was tested

The idea: some markets have an answer that a few people know before the public does. Kalshi's tape is anonymous,
but it shows every trade's size, side and time. If people with knowledge trade, their bets should be large, on the
cheap side, and right more often than the price says.

- Universe: the 297 series in Kalshi's Politics category whose ticker marks a personnel decision (`OUT`, `PARDON`,
  `NOM`, `PICK`, `APPOINT`, `CHAIR`, `RESIGN`, `FIRE`, `LEAVE`, `CABINET`, `CONFIRM`). Of those, 175 markets in 59
  events settled yes or no since 2026-01-01 with at least 2,000 contracts traded. All 175 tapes hold at least 90% of
  the reported volume (112,137 trades).
- Signal: a run of same-side taker trades less than a minute apart costing $500 or more at an average price of 40
  cents or less; the first per market and side per day.
- Entry for a follower: the worst price anyone paid for that side in the next five minutes. A burst that is itself a
  reaction to public news therefore earns about nothing (one $1,387 burst on a chief-of-staff exit had a follower
  entry of 100 cents).
- The rule is in [`src/informed/flow.ts`](../src/informed/flow.ts), committed (`6932dc9`) before the first tape was
  fetched. Reproduce: `npx tsx scripts/informed-flow/study.ts`.

## Reading it

- The direction is what the idea predicts, weakly: large cheap-side bets beat their price by 9.5 points (40.7% won at
  31.2 cents) and small ones by 3.4 points (20.4% at 17.0 cents). Small bets were also profitable in this sample, so
  cheap sides simply won more often than priced in these months, and the part attributable to size is about 6 cents.
  Twelve events cannot separate that from luck. Among the 15 largest bursts, the winners came from three events (a
  second attempt to fire a Fed governor, a press secretary's exit, administration departures) and three large YES
  bets on a defense secretary's exit by December 1 all lost.
- The bets are small. The largest burst in the whole universe cost $2,548 and the fifteenth largest $1,007. Whatever
  is being traded on here, it is not at a size that would matter to someone with real knowledge and a real bankroll.
- Large NO purchases at long odds lost. If anything informed is in the tape, it is on the YES side.
- Kalshi prohibits trading on material non-public information and has fined and suspended users for it in 2026, so a
  thin informed flow is also what its rules are meant to produce.

## Secondary run on a wider universe (added after the primary result; it cannot rescue it)

The same rule over 672 series: the personnel series plus government actions decided by a few people (announcements,
visits, meetings, signings, tariffs, deals, sanctions, charges, strikes). 414 settled markets in 126 events,
235,721 trades. `npx tsx scripts/informed-flow/study.ts --tag secondary-gov-actions --universe "<regex in the commit>"`.

| | Signals | Events | Side won | Average entry | Profit per contract after fee | t |
|---|---|---|---|---|---|---|
| Large bursts | 149 | 30 | 32.2% | 25.7c | +5.43c | 0.89 |
| Small bursts | 5,136 | 125 | 17.7% | 16.8c | +0.09c | 0.02 |
| Large, halves by time | 74 / 75 | | | | +9.47c / +1.43c | |
| Large, bought YES | 124 | 26 | 33.9% | 24.4c | +8.42c | 1.01 |
| Large, bought NO | 25 | 15 | 24.0% | 32.2c | −9.43c | −1.01 |
| Large, price 10c or less | 36 | 4 | 25.0% | 7.7c | +16.86c | 2.18 |

Still no finding: t = 0.89 against a bar of 2.5. With 30 events the picture is steadier than the primary run and
points the same way. Small bets earn nothing, large ones earn about 5 cents with a standard error of 6, and large NO
bets lose. The price-band row with t = 2.18 is four events, one of which (a "next CEO" market with many candidates
and several large bets) supplies most of the signals; it is one of six sub-rows and is not evidence.

## What would make this a real test

More events. The same code accepts a wider universe (`--universe`, `--tag`); a run over all government-action
series is labelled secondary and cannot turn this result into a pass. Polymarket's international exchange would be
a stronger test because its trades carry wallet addresses, so a wallet's record can be measured directly, and its
prices could then be compared with Kalshi's for the same question.
