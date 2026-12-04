# Other venues: sportsbooks and sports exchanges against Kalshi's game markets

Read on 2026-12-04. This is the main session's slice of the "what else is out there" question; the two agents'
slices are in [venues-codex.md](venues-codex.md) (prices implied by options and futures, on-chain venues) and
[venues-gemini.md](venues-gemini.md) (the map of regulated exchanges and apps).

## Result

**A sportsbook is not an arbitrage counterpart for Kalshi's game markets.** On 71 scheduled games in five leagues,
Kalshi's price for each team sat a median 0.6 to 1.0 cents from the DraftKings line with the bookmaker's margin
removed, and never more than 3.1 cents. Buying one team on Kalshi and betting the other at the book cost between
$1.010 and $1.063 per $1 paid out; not one of the 142 team sides was under $1. The book's margin (a median
4.1% to 4.3% across the two sides) is the whole gap. Kalshi's own spread had a median of 1 cent in every league
(4 cents at most).

| League | Games matched | Book margin, median | Kalshi spread, median | Kalshi mid vs no-vig line, median / max | Best two-venue lock, per $1 paid out |
|---|---|---|---|---|---|
| NBA | 4 | 4.3% | 1.0c | 1.0c / 1.3c | $1.031 |
| NHL | 15 | 4.3% | 1.0c | 0.8c / 2.2c | $1.022 |
| NFL | 13 | 4.1% | 1.0c | 0.6c / 2.1c | $1.022 |
| College football | 7 | 4.3% | 1.0c | 0.7c / 1.7c | $1.030 |
| College basketball | 32 | 4.3% | 1.0c | 0.6c / 3.1c | $1.010 |

Reproduce: `node scripts/venues-main/kalshi-vs-sportsbook.mjs` (read at 2026-12-04T21:38:21Z; the rows are saved
outside the repository in `research-ideas-data/main-venues/`).

## What this does and does not show

- The sportsbook prices are the DraftKings moneylines that ESPN's public scoreboard carries
  (`site.api.espn.com/apis/site/v2/sports/<sport>/<league>/scoreboard`, no key, no account). ESPN does not say how
  old each line is, so these are not executable quotes. The conclusion does not depend on that: a 4% margin cannot
  be closed by a line that is a few minutes stale.
- Kalshi quotes and displayed sizes are from its public market list. The size on the favourite side of NFL and NBA
  games was in the hundreds of thousands of contracts, so on those games Kalshi is the deeper, cheaper venue and
  the sportsbook is the expensive one.
- The largest Kalshi discount to the no-vig line after Kalshi's fee was 1.6 cents (a 2-cent college basketball long
  shot), then 1.1 cents on a market with no volume and 9 contracts shown. That is a value bet against a bookmaker's
  opinion, not a lock, and it is far below the alert thresholds.
- Rules differ at the edges: a tied NFL game refunds the moneyline bet while both Kalshi sides lose, and each side
  has its own postponement rule (Kalshi: resolves on the result if the game starts within 48 hours).
- Only 4 of 15 NBA games matched because ESPN carried a moneyline only for the games nearest tip-off.

## Sports exchanges (peer-to-peer)

Two former sweepstakes exchanges became federally regulated exchanges in mid-2026 according to trade-press coverage
(ProphetX launched in June, Novig relaunched on 2026-08-04); Sporttrade is state-licensed in a handful of states.
I could not read a price from any of them without an account: third-party write-ups of their documentation say
ProphetX's market-data API needs a key issued by the company and Novig's needs a key created inside a logged-in
profile, and creating an account is outside this project's rules. `docs.novig.com` and `docs.prophetx.co` both
answer a plain request, so the documentation itself is public and is the next thing to read. These are the venues
most likely to price the same game differently from Kalshi, because the same game trades on a separate order book
with separate market makers; whether the difference ever exceeds two taker fees is unverified.

Sources for this section are trade press, not the exchanges' own pages, so treat the dates and state counts as
unverified: [Covers on ProphetX's launch](https://www.covers.com/industry/prophetx-launches-prediction-markets-in-us-one-week-after-cftc-approval-june-18-2026),
[Finance Magnates on Novig's approval](https://www.financemagnates.com/fintech/sports-betting-moves-further-into-prediction-markets-as-novig-wins-cftc-approval/),
[casino.org on Novig's launch](https://www.casino.org/news/prediction-markets-novig-launches-nationwide/).

## What I would test next

1. Read `docs.novig.com` and `docs.prophetx.co` for any market-data endpoint that needs no key. If the owner later
   opens an account and creates a read-only key, a same-game comparison against Kalshi with both books is a one-hour
   job with the existing engine.
2. Sportsbook promotions are the one place where a book's price is deliberately wrong (boosted odds, bonus bets).
   Kalshi's 1-cent spread makes it a cheap hedge for them. This was not tested: offers are per account, per state
   and capped, each needs the book's terms accepted, and the amounts per offer are small.
