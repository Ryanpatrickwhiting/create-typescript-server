# Test K: hedged positions in Kalshi's perpetual futures, with the interest Kalshi pays on the funds behind them

**Result: both declared structures fail.** Short bitcoin on Kalshi against the coin cleared the bar
(+4.55 points a year over the funds rate, t 3.53), but the same position in ether lost 2.86 points a
year, and the rule required both coins. Long Kalshi against short Bitnomial failed for both coins.
Nothing here is above the alert thresholds, and nothing here is an instruction to trade.

Rules: [`predeclared-2026-12-08-makers.md`](predeclared-2026-12-08-makers.md), "Test K", committed
(98909ee) before any Kalshi funding rate or mark price was read. Code:
[`scripts/kalshi-perps/`](../scripts/kalshi-perps/) (`probe.mjs`, `fetch.mjs`, `score.mjs`). Data:
`research-ideas-data\kalshi-perps\`, fetched 2026-12-10 about 16:37 UTC from public endpoints, no key.

## What Kalshi's perpetuals are

Kalshi lists 150 perpetual futures (108 on stocks, 19 crypto, 6 metals, 6 currencies, 6 energy, 5
indices). On December 10 they showed $122 million of open interest and $3.1 billion traded in 24 hours.
Bitcoin had $26.6 million of open interest, gold $14.2 million.

- **Funding** is paid every 8 hours on crypto and once a day on the rest. A positive rate is paid by
  longs to shorts. The rate is the average premium of the future over its index for the period, set to
  zero when it is under 0.01% in absolute value and capped at 2%.
- **Interest**: cash in the perpetuals account earns 3.50% a year. Funds behind open positions earn 7%
  when the account holds a position in bitcoin, ether, solana, HYPE, gold, silver, US Large Cap or Tech
  100, as long as open interest is at least 1.5 times those funds. The 7% covers $100 million of funds
  across all users and ends once $7 million has been paid.
- **Fees** are a percentage of the position's full value, on opening and on closing. The tiers are only
  readable with an account. The documentation's example is 12 basis points for a taker, which is what
  the test assumes.

## K1: short Kalshi's future, hold the coin

$10,000 a position, June 3 to December 9, 2026 (27 weeks, 570 funding periods). Cash tied up: $10,000
for the coin and $6,667 at Kalshi.

| | Bitcoin | Ether |
|---|---|---|
| Funding received | $542.80 | −$32.90 |
| Price result (coin against future) | −$3.80 | −$0.87 |
| Kalshi interest at 7% on $6,667 | $241.11 | $240.68 |
| Funds rate on $16,667 | −$321.97 | −$321.97 |
| Costs (66 basis points a round trip) | −$66 | −$132 (one forced close) |
| **Total** | **$392** | **−$247** |
| A year, on the cash tied up | **+4.55 points** | **−2.86 points** |
| t (weekly) | 3.53 | −2.11 |
| First half / second half | +2.80 / +6.17 | −2.52 / −3.18 |
| Meets the bar (+4.0, t 2.0, both halves) | yes | no |

The coin and the future stayed within 0.33% of each other, so the hedge held. The difference between
the coins is the funding itself:

| Kalshi funding, 570 periods | Bitcoin | Ether |
|---|---|---|
| Periods at zero | 282 | 419 |
| Positive (longs pay) | 284 | 67 |
| Negative (shorts pay) | 4 | 84 |
| Mean, a year | 9.19% | −1.04% |

Bitcoin's result also depends on the promotion. At 5.25% interest it is +3.85 points, at 3.50% it is
+3.15, and with no interest +1.75, all under the bar. With double costs it is +3.78. Entering only when
the last week's funding was high (the Test C rule) earned nothing (+0.03).

## K2: long Kalshi's future, short Bitnomial's

September 5 to December 5, 2026 (13 weeks). Cash tied up: $6,667 at Kalshi and $5,000 at Bitnomial.

| | Bitcoin | Ether |
|---|---|---|
| Bitnomial funding received (0.01% in all periods) | $259.16 | $253.47 |
| Kalshi funding paid | −$281.22 | −$24.43 |
| Price result | −$290.88 | −$81.83 |
| A year, on the cash tied up | −12.26 points | +3.57 points |
| t (weekly) | −1.05 | 0.23 |

Both fail. For bitcoin the funding legs alone are negative: Kalshi's longs paid more than Bitnomial's
fixed rate. For ether the funding legs were favourable (+$229 over 13 weeks), but the price result
swamps them. That price result is mostly a measurement problem that the declared rule did not avoid:
the two venues publish their marks four hours apart, so the weekly figures carry the coin's move over
those hours. The test cannot say whether ether's version works; it can say bitcoin's does not.

## Check

A separate Python script ([`scripts/checks/testk-handcheck.py`](../scripts/checks/testk-handcheck.py))
adds up each leg over the whole period without weekly buckets. It reproduces every dollar figure in
both tables and the yearly figures for K1 (+4.55 and −2.86). It does not recompute the t-statistics.
The check found one error in my first run of the scorer: a forced close was charged two and a half
round trips instead of two. Ether's K1 moved from −3.24 to −2.86 points. No verdict changed.

## Funding across all of Kalshi's perpetuals (not part of the rule; a first look)

Markets with at least 30 funding periods:

| Class | Markets | Median funding, a year | Range | Periods at zero |
|---|---|---|---|---|
| Metals | 6 | 7.83% | 3.55% to 9.84% | 25% |
| Energy | 1 | 7.43% | | 32% |
| Indices | 2 | 3.35% | 2.47% to 3.35% | 35% |
| Stocks | 58 | 0.24% | −3.60% to 5.93% | 74% |
| Crypto | 19 | −0.63% | −10.39% to 20.86% | 70% |

Gold stands out: 9.84% a year paid by longs to shorts over 91 days (September 11 to December 10), on
the second-largest open interest ($14.2 million), and gold is one of the markets that earns the 7%.
Its index is the spot price, and holding gold through a futures contract costs roughly the interest
rate, about 4% a year. So a short on Kalshi against a long gold future would have collected roughly 6
points of funding over its hedge cost, plus the interest, on well under the full position in cash.
That is arithmetic from a mean I had already seen, so it was declared as Test K3 with the past as a
look only and a forward period (December 15, 2026 to February 23, 2027) to decide.

### The look at the past (September 15 to December 8, 2026; not deciding)

Short Kalshi's perpetual, long the future, $10,000 a position, twelve weeks. Cash tied up: $6,667 at
Kalshi and $2,000 at a futures broker. Code: `scripts/kalshi-perps/fetch-hedge.mjs` and `score-k3.mjs`.

| | Gold against the February future | Silver against the March future | Gold against the fund (GLD) |
|---|---|---|---|
| Funding received | $213.44 (9.28% a year) | $156.22 (6.79%) | $213.44 |
| Price result | −$95.43 | −$113.26 | −$13.00 |
| Cash tied up | $8,667 | $8,667 | $16,667 |
| A year over the funds rate | **+5.52 points** | +1.76 | +3.16 |
| t (weekly) | 1.98 | 0.54 | 0.66 |
| First half / second half | +0.54 / +10.51 | +1.94 / +1.58 | +3.97 / +2.35 |
| With no Kalshi interest | +0.14 | −3.63 | +0.36 |
| With no costs | +7.43 | +3.67 | +4.15 |

Gold fell 12% over these weeks and the hedge held: the future lost 12.80% and the perpetual 11.85%.
The 0.95-point difference is the cost of holding the future, about 4% a year, as expected. Gold's
funding beat that cost by about 4.6 points a year of the position. After costs, almost all of what
remains over the funds rate is Kalshi's 7%: without it the result is +0.14. So on this look the trade
is mostly a way of collecting the promotion with the price risk hedged, and it would be worth about
$480 a year on each $10,000 position ($8,667 of cash) while the promotion and the funding last. It
sits just under the declared t of 2.0 and its first half was near zero. Silver does not work.
I checked the gold column by hand with separate code (same funding, price result and day count).

### Other perpetuals, ruled out on arithmetic (no test run)

- **Stock index.** Kalshi's US Large Cap perpetual charged longs 2.5% to 3.4% a year. A short index
  future earns about the interest rate less dividends, near 2.7%. Long Kalshi against a short future
  nets about −0.6% a year of the position before the 7%, which comes to roughly +1.5 points over the
  funds rate on the cash tied up. Under the bar before any cost.
- **Single stocks.** Median funding is 0.24% a year, so a long is cheap. The hedge is a short in the
  stock, and a small account earns little or nothing on short-sale proceeds and owes the dividends.
  Roughly the funds rate on the cash tied up, or less.
- **Other metals and oil** pay shorts 7% to 9% but carry under $1.1 million of open interest each.

### A pair held entirely on Kalshi (Test K4, declared; the look at the past is not deciding)

Short the US 500 index perpetual, long the SPY perpetual: both legs' cash earns the 7%, positions in
different perpetuals are not netted, and no outside broker is needed. That is about 3.3 points a year
over the funds rate before funding and costs, so it clears the bar only if the index's longs pay more
funding than the fund's. I fixed the direction from the class figures before reading either fund
perpetual. Over the four weeks the fund perpetuals have existed (November 10 to December 8) it went
the other way: SPY's longs paid 2.25% a year and the index short received −0.46%. The pair returned
−2.75 points a year after costs and +0.91 with no costs. The Tech 100 and QQQ pair showed +6.8 points,
but $71 of its $70 total was price movement between the two marks, not carry (t 1.17). Nothing here.
The forward run (December 15 to February 23) is declared and will be scored with the others. Code:
`scripts/kalshi-perps/score-k4.mjs`.

## What the execution study adds (Gemini, checked by me)

[`kalshi-perps-execution-gemini.md`](kalshi-perps-execution-gemini.md) looked at whether the gold trade
could be put on by one retail person. It scored nothing. What it found, and what I confirmed:

- **Depth is not the constraint.** In 31 order-book samples over half an hour on December 10 (midday
  New York), the gold perpetual's median spread was 1.34 basis points with $377,000 bid within 5 basis
  points. A $10,000 sale would have filled 0.94 basis points from the mid and a $100,000 sale 1.67, in
  every sample. My own script ([`scripts/checks/perps-exec-check.py`](../scripts/checks/perps-exec-check.py))
  reproduces these from the raw samples to the digit. Nights and weekends were not sampled.
- **Fees are probably far lower than I assumed.** Kalshi Prime's fee disclosure (October 28, 2026) sets
  the entry tier at 12 basis points for a taker, and charges metals perpetuals 6% of that: 0.72 basis
  points. I read that sentence in the document's text. Whether the exchange adds a fee on top could not
  be read, because Kalshi's fee-schedule page refuses automated requests. Test K3's declared cost (38
  basis points a round trip) stays as declared; the "no costs" row is the closer guide if 0.72 is all.
- **The futures leg exists at this size.** CME's one-ounce gold future is about $3,800 a contract, so
  three contracts hedge about $11,400. The April 2027 contract trades until March 29, 2027, which covers
  the test window; the February contract does not. Brokers' published all-in fees come to 3.5 to 5.8
  basis points a round trip. None of the three brokers checked pays interest on futures margin, as the
  test assumed.
- **The 7% program's terms** (Kalshi Prime's program document): it began **October 15, 2026**, so
  applying 7% to funding before that date, as Test K did by declaration, is hypothetical. It ends on the
  earliest of August 28, 2027, $7 million of payments, or one week's notice from Kalshi. It pays on the
  smaller of open interest divided by 1.5 and the cash posted as margin on open positions, which is how
  the tests sized it. Long and short positions in the same perpetual are netted. A position hedged on
  another exchange is not addressed; there is a general clause against conduct "inconsistent with the
  purpose of the Program", whose stated purpose is promoting open interest. Sixteen single-stock
  perpetuals are also eligible.
- **Gold's funding has its own zero band**: 0.002% a period, not the 0.01% quoted for crypto.

## Limits

- The 7% is a promotion. It did not exist before October 15, 2026, can end on a week's notice, and is
  capped at $100 million of eligible positions (about $150 million of open interest; all perpetuals
  together showed $122 million on December 10).
- Whether Kalshi's exchange charges a fee on top of the 0.72 basis points is not known without an
  account. The tests assumed 12 basis points a side.
- Marks at funding times are not prices at which a position could have been opened.
- Six months for K1 and three for K2, in which bitcoin both rose and fell by a quarter within a week.
