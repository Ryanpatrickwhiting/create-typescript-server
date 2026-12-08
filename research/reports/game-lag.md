# Game results against playoff contracts (2026-12-08)

## Result

The test failed. After a pro football game is decided, each team's "makes the playoffs" contract on Kalshi does keep
moving in the direction of the result, but by less than it costs to trade.

- **The drift is real but small.** Over the 24 hours after a game closed, the contract moved a further 1.3 cents on
  average in the direction of the result (224 signals in 13 weeks).
- **Trading it loses money.** Fees on the way in and out plus one cent of spread come to 3.6 cents per contract, so
  the average result after costs is a loss of 2.3 cents. Twelve of the 13 weeks lost.
- **Nothing here reaches the alert thresholds**, and no trade is suggested.

The rules, thresholds and pass rule were committed (`08ee0af`) before any trade of the playoff market was
downloaded. They are in [rules.ts](../src/gamelag/rules.ts).

## What was tested

Kalshi lists one market per game (series `KXNFLGAME`) and one per team for making the 2026-27 playoffs (event
`KXNFLPLAYOFF-27`). The game market's close time is taken as the moment the result was final. For each of the two
teams in a game, the test:

1. requires the team's playoff contract to have last traded between 5 and 95 cents before the close;
2. takes the first trade between 1 and 31 minutes after the close as the entry price;
3. takes the last trade within 24 hours of the close as the exit price;
4. counts the move as positive when it went up for the winner or down for the loser.

To pass, the test needed at least 100 scored signals, an average move of at least 2 cents, a positive average after
costs with a week-clustered t statistic of at least 2.5, and a positive average after costs in both halves of the
season so far.

## Sample

| | Count |
|---|---|
| Games from Sept 10 to Dec 7 | 193 |
| Decided games (one was a tie) | 192 |
| Signals (two teams per game) | 384 |
| Not eligible (contract outside 5–95 cents, or no earlier trade) | 82 |
| No trade in the entry window at 5–95 cents | 78 |
| Scored | 224 |

The 32 playoff tapes hold 98,153 trades. The median scored signal had 117 contracts trade in its entry window.

## Numbers

| Horizon after the close | Scored | Average move | After costs | t statistic, move by week | Verdict |
|---|---|---|---|---|---|
| 1 hour (secondary) | 204 | +0.5c | −3.2c | 1.9 | fail |
| 6 hours (secondary) | 224 | +1.2c | −2.5c | 2.9 | fail |
| **24 hours (primary)** | 224 | **+1.3c** | **−2.3c** | 2.5 | **fail** |
| 72 hours (secondary) | 224 | +1.7c | −2.0c | 3.2 | fail |

At 24 hours:

- 130 signals moved with the result, 77 against, and 17 did not move.
- Winners moved 1.9 cents (121 signals) and losers 0.7 cents (103 signals).
- From the last trade before the close to the entry the price moved 0.8 cents with the result, and 2.1 cents by the
  exit. Most of a game's effect is priced while the game is still being played.
- The pass rule's t statistic is on the result after costs, and that is −4.7.

## Checks

- A separate script that does not use the rules module reproduced the 24-hour figures exactly (224 scored, +1.34
  cents, −2.27 cents).
- A placebo that ran the same measurement 48 and 72 hours before each close, when the result was unknown, gave
  moves of +0.2 and 0.0 cents (51 and 68 scored signals). The method does not create a drift by itself.
- In 154 of the 224 entry trades the taker was buying in the direction of the result, so the entry price was more
  often the dearer side of the quote. That works against the drift, not for it.
- All 32 team codes in the game tickers match a playoff market.

## What this does and does not show

- The secondary horizons, the winner and loser split and the placebo were looked at after the primary result. They
  describe the data and carry no verdict.
- Other games ending in the same window also move a team's playoff chances. That adds noise in both directions.
- The tape shows prices that traded, not the quotes that were resting. The one-cent spread charge is an assumption.
- A resting order pays no taker fee, so a patient buyer's costs are lower than the 3.6 cents used here. Whether such
  an order would be filled at these prices was not tested, and the tape cannot show it.
- Thirteen weeks is a short sample, and this is one of many tests run in this project.
- Only pro football and only the playoff-qualifier market were covered. Division, conference and championship
  markets, and other leagues, were not.

## How to reproduce

```
node scripts/game-lag/fetch.mjs ../../research-ideas-data/game-lag
node --import tsx scripts/game-lag/score.ts ../../research-ideas-data/game-lag
```

Both use Kalshi's public, unauthenticated listings and trade tapes (136 requests for the tapes, none rate-limited).

## Sources

- Kalshi public API: `/events?series_ticker=KXNFLGAME`, `/historical/markets?series_ticker=KXNFLGAME`,
  `/events/KXNFLPLAYOFF-27`, `/markets/trades`, `/historical/trades`
