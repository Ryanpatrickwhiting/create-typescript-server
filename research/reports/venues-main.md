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

## Integration of the three slices (2026-12-04, about 22:15 UTC)

Both agents' branches were read, type-checked and tested on the merged tree (131 tests pass), and every claim
repeated below was recomputed by the main session from the venues' own data.

### One pair is above the alert thresholds on displayed prices (verified)

Kalshi `KXGREENLAND-29-27` YES ("the United States purchases at least part of Greenland from Denmark before Jan 1,
2027") plus Gemini's `GEMI-BUYGREEN-B4Y2027` NO. Found by the Gemini agent at 21:46 UTC; re-read by
`scripts/venues-main/check-greenland.ts` at 22:08:14, 22:14:36 and 22:17:59 UTC (same books each time) with both books fetched within 73 ms.

| | |
|---|---|
| Kalshi YES asks | 1,016 at $0.009, then 16,240 at $0.010 (this series has a fee multiplier of 0) |
| Gemini YES bid | one level: 2,087 at $0.04, so NO costs $0.96 |
| Size and cost | 2,087 contracts; $2,023.37 paid; Gemini taker fee $5.61 (0.07 × p × (1 − p), rounded up to the cent, read from Gemini's fee page) |
| Net | **$58.02**, 2.86% in 27.7 days, 37.7% a year simple |

What the two contract documents say (both read in full): the payout sentence is identical word for word ("the
United States has purchased at least part of Greenland from Denmark") and both name the US government and the New
York Times as the source. Gemini's Rule 13.127 adds a definition: a purchase counts only if the two governments
execute a binding written agreement transferring sovereignty or title, documented by an official US statement;
leases and basing rights do not count. Gemini's deadline is the same day or five hours earlier (its app text says
23:59:59 UTC on Dec 31; its rule says 11:59 p.m. Eastern).

It is not riskless. Each exchange decides its own outcome, and each reserves a review process. The losing state is a
deal signed before the deadline that Gemini counts and Kalshi rules is not yet a completed purchase: both legs lose
the whole $2,029. Kalshi's own ask puts any purchase under 1%, so that state is a fraction of a small probability,
but it is why this is classed as "equivalent with caveats" and not as identical. The opposite mismatch pays both legs.

It is one resting order. Gemini's last trade in the contract was on 2026-11-27. Once that 2,087-contract bid is
taken or cancelled the pair is gone. Not verified: whether Gemini's prediction exchange is open in the owner's
state, and what moving dollars in and out costs there.

### ForecastEx prints its Bitcoin year-low contracts below Kalshi's bid, every day checked (strong lead, not executable evidence)

ForecastEx (reached through Interactive Brokers and other futures brokers) lists "will the lowest price of Bitcoin
fall below $X in 2026" (`YXLBT`). Kalshi lists the same question (`KXBTCMINY`). I read ForecastEx's terms
(`data.forecastex.com/regulatory/YXTermsandConditions.pdf`, dated 2026-07-30): for each minute, all CF Benchmarks
real-time index values are collected, the top and bottom 20% removed and the rest averaged; the contract is YES if
that per-minute figure ever crosses the threshold. Kalshi's rule text describes the same calculation on the same
index. ForecastEx's period ends at 11:59 p.m. Central on Dec 31, one hour after Kalshi's.

The agent matched ForecastEx prints to Kalshi trades up to 60 seconds apart, which is too loose on a day when
Bitcoin fell through $50,000. `scripts/venues-main/forecastex-vs-kalshi-tape.ts` asks a stricter question: a
ForecastEx YES print counts only if every Kalshi trade within 2 seconds implies a Kalshi bid above the print after
ForecastEx's $0.01 and Kalshi's taker fee.

| ForecastEx file | Prints with a Kalshi trade within 2 s | ForecastEx YES cheaper after fees | Contracts | Implied dollars | Median gap by strike |
|---|---|---|---|---|---|
| 2026-12-01 | 27 | 25 | 3,420 | $161.48 | 6.5c to 8.5c |
| 2026-12-02 | 4 | 4 | 3,710 | $116.70 | 6.5c to 7.5c |
| 2026-12-03 | 133 | 117 | 75,597 | $3,091.92 | 5.0c to 7.5c |
| 2026-12-04 | 125 | 112 | 68,526 | $2,259.17 | 4.5c to 7.5c |

The opposite direction (ForecastEx NO cheaper) scored $1 to $45 a day. Shifting ForecastEx's clock by up to two
hours either way does not remove the gap, so it is not a time-zone error. On Dec 4 the gap on the $45,000 strike
was 5 to 15 cents from about 10:00 to 19:00 UTC and closed by 19:30.

What this is and is not:
- Each print is a real trade in which someone bought YES on ForecastEx for less than Kalshi was bidding at that
  second. Bitcoin fell on all four days, which is when resting orders to buy NO go stale on the high side. In a
  rising market the stale side would be the other one. Four days of one trend is a small sample.
- ForecastEx publishes trades, not its order book. The tape does not say who was resting and who was taking, so it
  does not show that a new buyer could have had those prices. It shows that somebody did.
- The dollar column assumes the Kalshi bid held the full size of each ForecastEx print. Kalshi's depth at those
  seconds was not recorded.
- A pair bought this way is held to Dec 31 or to an early trigger, about four weeks.
- ForecastEx's $0.01 fee is the agent's reading of a CFTC filing; I did not re-read it.
- After Kalshi settled the $50,000 strike YES at 18:04 UTC on Dec 4, ForecastEx's same strike kept trading at
  $0.96 to $0.98 until 20:33 UTC (12,487 contracts after 19:05) and was expired by ForecastEx at 21:15.

The one check that settles it needs an account: watch ForecastEx's live book for these strikes next to Kalshi's.

#### Update 2026-12-07: the gap is most likely a market maker's spread that is already being hedged on Kalshi

Three more daily files (Dec 5, 6, 7) show the same thing on the $40,000 strike, weekend included: 144 of 163, 42 of
46 and 74 of 83 matched prints had ForecastEx YES cheaper after fees ($1,618, $328 and $1,135 implied). Seven days
running is too persistent for stale orders, so `scripts/venues-main/forecastex-who-is-hedging.mjs` asked who is on
the other side. For each ForecastEx print it takes Kalshi's last trade before the print and, where Kalshi traded
within 2 seconds, which side Kalshi's taker was on.

| File, strike | Kalshi − ForecastEx, prints with a Kalshi trade within 2 s | same, prints without | Kalshi volume within 2 s: taker sold YES / bought YES | ForecastEx contracts in those prints |
|---|---|---|---|---|
| Dec 3, $50,000 | median 7.0c (n 80) | median 5.0c (n 277) | 56,729 / 7,585 | 41,764 |
| Dec 4, $45,000 | median 6.0c (n 33) | median 3.0c (n 71) | 78,662 / 13,298 | 39,005 |
| Dec 5, $40,000 | median 7.0c (n 161) | median 9.0c (n 267) | 39,321 / 19,334 | 41,094 |
| Dec 6, $40,000 | median 5.0c (n 38) | median 4.0c (n 126) | 23,139 / 3,559 | 12,365 |
| Dec 7, $40,000 | median 5.0c (n 78) | median 3.0c (n 37) | 49,766 / 1,937 | 47,286 |

Two things follow. The discount is on the whole ForecastEx tape, not only on the prints that coincide with a Kalshi
trade. And within 2 seconds of those prints someone sells YES on Kalshi in about the same size as the ForecastEx
print (Dec 7: 49,766 against 47,286). That is the footprint of one participant buying YES on ForecastEx and selling
it on Kalshi at once. Between 0% and 19% of prints a day are more than 2 cents above Kalshi; on Dec 7 the last prints
on this strike were $0.32, $0.39, $0.41 and $0.39 while Kalshi traded $0.35 to $0.36.

The reading that fits all of it: ForecastEx's book on these strikes is quoted by a market maker several cents either
side of Kalshi's price, most ForecastEx customers have been buying NO, and the maker lays each fill off on Kalshi.
The gap in the prints is that maker's margin. Someone arriving to buy YES on ForecastEx would pay the maker's offer,
which the prints put above Kalshi, not the low prints. This is an inference from two trade tapes; ForecastEx's book
is still not public. The only way in would be to rest a better bid on ForecastEx than the maker's and hedge fills on
Kalshi, which is competing with the maker and not an arbitrage.

### Gemini against Kalshi, every twin contract (2026-12-07)

Gemini's exchange copies many Kalshi questions outright: same title, same thresholds, often the same number of
contracts (its "S&P close price end of 2026?" has the same 27 ranges as Kalshi's). Of its 838 active events, 608 are
sports, 104 crypto, 70 daily temperatures and 56 everything else. `scripts/venues-main/gemini-families.ts` pairs
contracts whose labels carry the same numbers or names inside a hand-written table of event families and prices
every pair whose top-of-book quotes cross on live books with both taker fees.

| Group | Pairs compared | Crossed at the top | Above both thresholds |
|---|---|---|---|
| 17 non-sports families (index year-end ranges and extremes, 2026 GDP, Rotten Tomatoes scores, Game Awards, federal charges, French and Israeli elections, Hormuz, Alito, Stripe IPO, Fed decision, Greenland, Moon landing) | 170 | 15 | 1 (Greenland, $63.26) |
| 44 daily-temperature events in 22 US cities | 251 | 0 | 0 |

Eleven of the other 14 crossed pairs have the same shape: Kalshi sells a near-impossible outcome for under a cent
while Gemini's lowest bids sit at 1 to 4 cents, so Kalshi YES plus Gemini NO costs about $0.99. The other three run
the opposite way by a cent or two (Fed "Hike 25bps" two days before the decision, Bardella, Greenland by 2029). The
fills were $0.01 to $32.78 and none reached 15% a year except four of under $1 (the largest dollar figure, $32.78 on "Barack Obama
charged with a federal crime in 2026", ties up $11,690 for 0.28%). Gemini's temperature quotes sit just outside
Kalshi's on both sides, which looks like one maker quoting off Kalshi's prices.

So the Greenland bid is an outlier, not the visible tip of a pattern. What the table does give is a cheap repeatable
check: the whole comparison takes about three minutes and would catch the next resting order of that kind.

Not checked: the rule texts of the 14 small pairs (not worth reading at those sizes), and Gemini's sports and
short-dated crypto contracts, which the agent's report covers.

### What the agents found otherwise

- **Gemini** ([venues-gemini.md](venues-gemini.md)): 13 exchanges file event contracts with the CFTC; besides Kalshi
  and Polymarket US, three US-accessible venues publish prices without an account (Gemini's exchange, ForecastEx's
  trade file, PredictIt). 41 Gemini pairs: sports matched to the cent, one hit (above). 22 PredictIt pairs: none
  cleared, best 0.89 cents a share. It also lists event families that trade only elsewhere (ForecastEx tuition,
  state GDP, regional CPI, CO2).
- **Codex** ([venues-codex.md](venues-codex.md)): no trade at verified executable prices. Crypto.com's 15-minute
  Bitcoin binaries against Kalshi's showed $28.10 and $23.24 at historical prints that fell to $1.08 and $0 at the
  next print 100 ms later. S&P 500 option marks, Deribit and CME crypto options, Fed funds swaps and four on-chain
  venues (all closed to US persons) gave nothing after costs.
