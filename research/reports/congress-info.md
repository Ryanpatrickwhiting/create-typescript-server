# Can public sources match what the best-placed members of Congress know?

Written 2026-12-07. Read-only research: published studies, public government feeds, Kalshi's public market list and
anonymous trade tape. Nothing here is advice. Two other agents (Codex and Gemini) were given the same question; their
reports are added at the end once verified.

## Result

**The information can be matched. The speed is the hard part.** In the one place measured so far, the public record
gives the same answer the insiders have, to the second, and the money goes to whoever reads it first.

- Kalshi lists a weekly market on how many executive orders the President signs. The White House publishes each
  order on a public feed with a timestamp. Across the 29 orders posted from June 3 to December 4, 2026, the market
  was already at 90 cents or more before the post in 19. In those 19 the price had crossed 80 cents a median of
  5.6 hours earlier (range 13 minutes to two days).
- In the 7 orders where the market was still below 80 cents when the text was posted, the first trade came within
  3 seconds of the post in 6. Contracts that changed hands below 95 cents after the post paid $7,608 at settlement.
  Of that, $876 was still there 2 seconds after the post, $377 after 5 seconds and $5 after a minute.
- So the official source is rarely first. Something earlier and public (the daily schedule, press previews, a live
  signing) or something private moves the price hours ahead; the tape cannot say which. When the official post is
  the first news, a program takes the gap in about two seconds.

On the wider question, the "members get rich on briefings" story is weaker than it looks. The best-documented case
matches a technology index fund, and the one study that finds large outperformance covers about 20 party leaders
and points to control of the agenda and access to companies, not to briefings.

## 1. Who gets rich, and why

| Claim | What the evidence shows | Source |
|---|---|---|
| Members beat the market | No, on average. No outperformance for 2012 to 2023, nor for 2004 to 2008 | NBER w35041; Eggers and Hainmueller |
| Committee members profit in the industries they oversee | Not found. Senators' picks from 2012 to March 2020 showed no skill inside their committees' industries | Belmont, Sacerdote and Van Hoek, NBER w26975 |
| Party leaders beat the market | Yes in one study: leaders match their peers before taking the post and beat them by up to 47 points a year after. About 20 people; the comparison is other lawmakers, not an index | Wei and Zhou, NBER w34524 |
| The Pelosi household beats the market | It beat the S&P 500 and tied the Nasdaq-100. $1 in a basket rebuilt from the annual reports grew to $6.21 from the end of 2015 to November 27, 2026; the same $1 grew to $4.25 in SPY and $6.28 in QQQ. 101 of 197 reported trades involve options, and 183 are the spouse's | Dave Manuel's rebuild from House Clerk filings (secondary, not re-derived here) |
| Copying the filings works | For that household, the typical three-month result from the filing date was close to zero. The two funds that copy disclosures: NANC returned 33% against about 27% for SPY in the year to June 2024 with a 0.95 correlation to its benchmark; KRUZ lagged | Dave Manuel; etf.com, stockanalysis.com |
| Net worth multiplies in office | The largest dollar gains belong to people who arrived rich (a tracker's top five gained $99M to $205M each). Those fortunes are businesses, spouses' assets and a rising market, measured from disclosure brackets | GovGreed tracker (secondary) |

Where the leaders' edge comes from, according to the study that finds it: returns are higher when their party
controls the chamber, sales come before regulatory actions, purchases go to firms that later win more government
contracts, and returns are higher in donor-linked and home-state firms. The authors report no direct proof of any
single trade. A 2013 Government Accountability Office report on firms that sell "political intelligence" to
investors reached a similar place: the information has value, and it comes mostly from conversations with officials
and staff, which is the part no public feed reproduces.

## 2. Each channel and its nearest public source

Sources marked "fetched" returned data today without a key or an account. The others are from the published record
and are covered in more detail in the agents' reports below.

| What a leader has | Nearest lawful public source | Status | How close it gets |
|---|---|---|---|
| Knows what the President will sign and when | White House feed of presidential actions (`whitehouse.gov/presidential-actions/feed/`, timestamped to the second) | Fetched | Same fact, same second it is official. Measured in section 3 |
| Knows what will be published as law or rule | Federal Register API: documents with signing dates, and the public-inspection desk with the filing time (`/api/v1/public-inspection-documents/…`) | Fetched | One to five days ahead of publication; behind the White House post for executive orders (order 14439: posted Nov 20 at 9:31 pm Eastern, on public inspection Nov 24 at 11:15 am, published Nov 25) |
| Controls the floor and committee schedule | Majority leader's weekly schedule, Rules Committee postings, committee notices, discharge petitions | Not fetched by me | See the agents' reports |
| Sees bill text and amendments early | Congress.gov and Rules Committee prints | Not fetched by me | Hours to days after insiders, before most coverage |
| Knows contract and grant decisions | Pentagon daily contract announcements (5 pm Eastern), USAspending | Not fetched by me | Published studies report 5% to 7% a year for contract-award signals in small firms (industry source) |
| Talks to regulated companies | Lobbying filings, campaign contributions | Not fetched by me | Quarterly; a published study reports 6% to 8% a year for high- against low-lobbying firms |
| Hears things in closed briefings | Nothing | | Not reproducible, and trading on it is illegal for them too |

## 3. The test: the White House feed against Kalshi's executive-order market

**Setup.** Series `KXEOWEEK` settles on the Federal Register's signing dates. Each order was matched to the market
it decides: the first order of a Sunday-to-Saturday week decides "at least one", the second "at least two". Post
times come from the White House feed, order numbers and signing dates from the Federal Register, trades from
Kalshi's public tape. Reproduce: `node scripts/congress-main/eo-post-timing.mjs`, then
`node scripts/congress-main/eo-runup.mjs`. Thirty orders were in the feed; one was the fourth of its week and had no
market. Federal Register signing dates matched all the settled results.

| Where the market stood at the last trade before the post | Orders |
|---|---|
| 90 cents or more | 19 |
| 80 to 90 cents | 3 |
| Below 80 cents | 7 |

The 7 that the post surprised:

| Order | Posted (UTC) | Price before | First trade after | Below-95c contracts after the post | Settlement profit at 0 s / 2 s / 5 s / 60 s |
|---|---|---|---|---|---|
| 14414 | Jun 25 23:00 | 50c | 11.9 s | 847 | $279 / $279 / $279 / $0 |
| 14421 | Aug 26 19:59 | 63c | 2.3 s | 210 | $16 / $16 / $0 / $0 |
| 14428 | Sep 16 20:23 | 65c | 1.9 s | 1,935 | $386 / $238 / $93 / $0 |
| 14430 | Sep 17 21:31 | 68c | 1.7 s | 2,361 | $341 / $0 / $0 / $0 |
| 14433 | Sep 29 21:23 | 75c | 1.9 s | 1 | $0 / $0 / $0 / $0 |
| 14436 | Oct 17 00:34 | 5c | 1.6 s | 4,341 | $1,872 / $16 / $2 / $2 |
| 14439 | Nov 21 02:31 | 11c | 1.1 s | 15,057 | $4,714 / $327 / $3 / $3 |
| Total | | | | 24,752 (cost $16,857) | $7,608 / $876 / $377 / $5 |

Profit is one dollar less the price less Kalshi's taker fee, on every contract that traded below 95 cents at or
after the stated delay. It is what the buyers in those trades earned, so it is an upper bound for anyone arriving
at that delay.

**The 19 the market already knew.** The price crossed 80 cents between 13 minutes and 2,944 minutes before the post,
median 338 minutes. Eight of them ran up from under 80 cents inside the six hours before the post, on 1,865 to
39,418 contracts. I did not establish what moved them. Signings are often on the public schedule or covered live,
so a public explanation is likely, but the tape is anonymous and this measurement cannot rule out private knowledge.

**After the week ends.** These markets stay open up to two weeks, until the Federal Register publishes. In the seven
weeks from October 4 to November 21, 338,684 contracts traded after the counting week had ended, nearly all at 1 or
99 cents. Buying the side the public record already showed cost $334,572 and returned $3,829 after fees, 1.14%.
The risk is an order signed inside the week and disclosed late; none occurred in seven weeks, which is too few to
price it. (`eo-fetch-recent-tapes.mjs`, `eo-after-period.mjs`.)

**Limits.** One series, six months, 29 orders, and two of them carry $6,586 of the $7,608. The feed's timestamp is
the site's publish time; the one-to-two-second gaps in six cases suggest it is accurate, but a program could also
be reading a faster copy of the same page.

## 4. What this means for the project

- Reading official feeds is necessary and not sufficient. On a feed this well known the race is already run at
  machine speed, and the pool was about $7,600 in six months.
- The value is upstream of the official post. In two thirds of the orders the market moved hours earlier. The
  public inputs that could explain that are schedules, press previews and live coverage, which is unstructured
  text and video: the kind of source a language model reads well and a simple feed-watcher does not.
- A test that could fail, for later: record the President's public schedule and the first press mention of a
  planned signing with timestamps, going forward, and compare each with the time this market crosses 80 cents.
  Pass rule to fix before the first week: in at least 10 orders, the recorded public signal precedes the crossing
  by 10 minutes or more in at least half. If the price moves first in most, the early movers are not reading
  those sources.
- The same measurement applies to any series that settles on a timestamped public record. Candidates are in the
  agents' reports.

## 5. The legal line

Stated from the statutes and cases as generally understood; I did not re-read each one today, and this is not
legal advice.

- **Lawful:** reading public records, feeds, filings and trade tapes, and acting on them faster or more carefully
  than others. Members' published disclosures are public by statute (STOCK Act, Pub. L. 112-105).
- **Unlawful:** trading on material non-public information obtained in breach of a duty, or on a tip from someone
  who breached one, when the trader knows or should know where it came from (*Dirks v. SEC*, 463 U.S. 646;
  *Salman v. United States*, 580 U.S. 39; *United States v. O'Hagan*, 521 U.S. 642). The STOCK Act confirms that
  members and staff owe that duty. Posting a tip in an obscure place does not make it public; information is public
  when it has been effectively disseminated to the market.
- **Prediction markets are covered.** The Commodity Exchange Act bars government officials from using non-public
  government information in commodity contracts (7 U.S.C. § 6c(a)(4)), and the CFTC's anti-fraud rule
  (17 CFR 180.1) reaches event contracts. The CFTC's enforcement staff said so in an advisory on February 25, 2026,
  and has since brought a case over misuse of government information on event contracts (read in law-firm
  summaries and the CFTC press release, not the filings). Kalshi's own rules prohibit it and it has suspended
  users in 2026.
- This project stays on the first bullet: no leaked or hidden channels, nothing behind a login.

## Sources

Studies and data: [NBER w35041](https://www.nber.org/papers/w35041) ·
[Eggers and Hainmueller](https://www.mit.edu/~jhainm/Paper/Eggmueller_CapitolLosses.pdf) ·
[NBER w26975](https://www.nber.org/papers/w26975.pdf) · [NBER w34524](https://www.nber.org/papers/w34524) ·
[CEPR column on w34524](https://cepr.org/index%2Ephp/voxeu/columns/political-power-and-profitable-trades-us-congress) ·
[Dave Manuel, Pelosi filings](https://www.davemanuel.com/2026/11/29/nancy-pelosi-stock-trading-record/) ·
[GovGreed](https://www.govgreed.com/stories/how-congress-got-rich) ·
[etf.com on NANC and KRUZ](https://www.etf.com/sections/etf-basics/nanc-vs-kruz-battle-congress-stock-trackers) ·
[stockanalysis.com NANC vs SPY](https://stockanalysis.com/etf/compare/nanc-vs-spy/) ·
[GAO-13-389](https://www.gao.gov/products/gao-13-389) · [Grotteria, lobbying](https://www.restud.com/follow-the-money/) ·
[FactSet on contract awards](https://insight.factset.com/government-receivables-as-a-stock-market-signal?hs_amp=true)

Feeds used in the test: [White House presidential actions feed](https://www.whitehouse.gov/presidential-actions/feed/) ·
[Federal Register API](https://www.federalregister.gov/reader-aids/developer-resources/rest-api) ·
[Kalshi KXEOWEEK contract terms](https://assets.kalshi.com/regulatory/product-certifications/EOPERIOD.pdf)

Law: [CFTC press release 9158-26](https://www.cftc.gov/PressRoom/PressReleases/9158-26) ·
[Gibson Dunn on the advisory](https://www.gibsondunn.com/the-cftc-advises-prediction-market-users-insider-information-is-not-fair-game/) ·
[Foley on the first action](https://www.foley.com/insights/publications/2026/05/insider-predicting-cftcs-first-action-and-how-we-got-here/)
