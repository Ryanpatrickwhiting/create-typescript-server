# Test B: Bitnomial's perpetual futures pay the short side a fixed rate

*Scored 2026-12-09 by the main agent. Rules: section "Test B" of
[`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md), committed before any price comparison.
Read-only, public endpoints, five requests to Bitnomial. Nothing here is an instruction to trade.*

**Verdict: fail.** The published numbers hold up (the short side was paid 0.01% every eight hours and the index
follows the coin), but after assumed costs and the cash the position ties up, it earned about 1.5 points a year
more than the federal funds rate, against the 4 points the rule asked for.

## What was tested

Short Bitnomial's perpetual, hold the same value of the coin on Coinbase, from the first published interval
(September 4, 2026) to the last (December 9, 2026): 95.7 days, 288 eight-hour intervals, for bitcoin (`BTCUR`)
and ether (`ETHUL`). $10,000 a position.

## Result under the rule as written

| | bitcoin | ether |
|---|---:|---:|
| Funding rate in every interval | 0.0001 (288 of 288) | 0.0001 (288 of 288) |
| Funding received | $267.88 | $262.17 |
| Coin less perpetual | +$14.30 | −$88.32 |
| Net of assumed costs ($54) | $228.18 | $119.85 |
| Funds rate on $15,000 tied up | $151.31 | $151.31 |
| Left over | +$76.87 | −$31.46 |
| A year, on the cash tied up | +1.95% | −0.80% |
| Index within 25 bp of the coin throughout | no | no |
| Weeks above zero, of 13 | 6 | 6 |

All three conditions fail for both coins.

## Why the first condition failed, and what that does and does not change

The rule compared the index in each row with the coin's price at the interval's start or end. Neither fits: the
index lines up with the coin's price **60 minutes before** the published end of each interval, and there it fits
tightly (spread of the ratio 2.8 basis points for bitcoin, 2.3 for ether, against 50 and 57 at the end itself).
I found this after scoring, so it is a diagnostic and does not change the verdict. With the coin read at that
moment:

| | bitcoin | ether |
|---|---:|---:|
| Index within 25 bp of the coin | 287 of 288 boundaries | 287 of 288 |
| Mean gap by month | 0.2 to 1.6 bp | −1.4 to −0.3 bp |
| Coin less perpetual | +$1.43 | +$1.01 |
| Left over after costs and the funds rate | +$64.00 | +$57.87 |
| A year, on $15,000 | +1.63% | +1.47% |
| Weeks above zero, of 13 | 11 | 11 |

So the hedge works: the index tracks the coin and does not drift. The carry still fails the 4-point condition.
The funding is 10.95% a year on the position, but the position shrank as prices fell (10.2% a year on the
starting value), the cash tied up is one and a half times the position, and that cash would have earned 3.9%
anyway.

## How the result moves with the assumptions

| Cash tied up, as a multiple of the position | bitcoin, a year | ether, a year |
|---|---:|---:|
| 1.25 | +2.72% | +2.53% |
| 1.5 (primary) | +1.63% | +1.47% |
| 1.75 | +0.85% | +0.71% |
| 1.5, no costs at all | +3.00% | +2.84% |

(Diagnostic alignment.) Nothing in this range reaches 4 points. Bitnomial's site says margin can be posted in
digital assets. If the coin itself could serve as the margin, the cash tied up would be close to 1.0 times the
position and the figure would be near 4 points a year. I have not verified that, nor the haircut applied to
such collateral.

## Not deciding

- The older contract `BTCUC`: funding 0.0001 in 616 of 618 intervals. Its index is not consistently in line
  with the coin over its history (monthly mean gaps of 7% to 17% from the first row), so its result is not
  usable.
- Largest rise of the index: 5.5% in one interval and 19.8% in seven days for bitcoin, 6.2% and 18.7% for ether.
  A 25% reserve covered this period; prices fell over it, so the short side was never squeezed.
- The mark price equals the index in under half the rows.

## What is still unknown

Bitnomial has no public order book, and I have not read a broker's fee or margin schedule. The costs (54 basis
points a round trip) and the 25% margin are assumptions. The exchange sets the fixed rate and can change it.
Fourteen weeks is one regime.

## Reproduce

```
node scripts/bitnomial-funding/score.mjs <candle dir> <effr.json> "BTCUR" <bn-btcur.json> BTC-USD
node scripts/bitnomial-funding/offset.mjs <candle dir> <bn-btcur.json> BTC-USD
```

Candles are the Test C download (`research-ideas-data/funding-carry`); the funding files and the full output are
in `research-ideas-data/bitnomial-funding`. The diagnostic run sets the environment variable `OFFSET_MIN=-60`,
which shifts the moment the coin is read.
