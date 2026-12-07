# Can public sources match what the best-placed members of Congress know?

Written 2026-12-07. Read-only research: published studies, public government feeds, Kalshi's public market list and
anonymous trade tape. Nothing here is advice. Two other agents (Codex and Gemini) were given the same question; their reports are
[`congress-codex.md`](congress-codex.md) and [`congress-gemini.md`](congress-gemini.md). Sections 3b and 3c say what
each added and how it held up when I re-fetched the sources.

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
matches a technology index fund. The one study that finds large outperformance covers 20 party leaders in 1995 to
2021 and points to control of the agenda and access to companies, not to briefings; a second study of 2012 to 2023
finds leaders' trades did worse than the market. Funds that copy members' disclosures have not beaten a benchmark
that matches what they hold. A real gap does exist in law: for some grant and contract programs, committees are told
the winners days or weeks before the public (section 3c).

## 1. Who gets rich, and why

| Claim | What the evidence shows | Source |
|---|---|---|
| Members beat the market | No, on average. No outperformance for 2012 to 2023, nor for 2004 to 2008 | NBER w35041; Eggers and Hainmueller |
| Committee members profit in the industries they oversee | Not found. Senators' picks from 2012 to March 2020 showed no skill inside their committees' industries | Belmont, Sacerdote and Van Hoek, NBER w26975 |
| Party leaders beat the market | The two studies disagree. For 20 leaders who traded before and after promotion (1995 to 2021), purchases did 47.4 points better over a year than matched non-leaders after promotion (standard error 15). For 2012 to 2023, leaders' trades did 4.37 points worse than the market over a year (standard error 1.28), and trades inside a member's committee area did 2.77 points worse | Wei and Zhou, NBER w34524; Chen and Sacerdote, NBER w35041 (figures as read by the Codex agent; I confirmed the w35041 wording in its saved copy) |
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

Every source in this table returned data today without a key or an account, to me or to one of the agents.

| What a leader has | Nearest lawful public source | Status | How close it gets |
|---|---|---|---|
| Knows what the President will sign and when | White House feed of presidential actions (`whitehouse.gov/presidential-actions/feed/`, timestamped to the second) | Fetched | Same fact, same second it is official. Measured in section 3 |
| Knows what will be published as law or rule | Federal Register API: documents with signing dates, and the public-inspection desk with the filing time (`/api/v1/public-inspection-documents/…`) | Fetched | One to five days ahead of publication; behind the White House post for executive orders (order 14439: posted Nov 20 at 9:31 pm Eastern, on public inspection Nov 24 at 11:15 am, published Nov 25) |
| Controls the floor and committee schedule | Majority leader's weekly schedule, Rules Committee postings, committee notices, discharge petitions | Fetched by both agents | Days ahead for the schedule; a House hearing was posted 7 days 15 hours before it began. On the day of a vote, live video is ahead of every record |
| Sees bill text and amendments early | Congress.gov and Rules Committee prints | Fetched by the Gemini agent | Hours to days after insiders, before most coverage |
| Knows contract and grant decisions | Pentagon daily contract announcements (5 pm Eastern), USAspending | Fetched by both agents | The law gives committees a head start: at least 30 days for one transport grant program (49 U.S.C. § 6701(k)), 3 business days for other large transport awards (49 U.S.C. § 311). After the public announcement there is little left: military awards moved shares 3.67% on the day and −0.21% over the next four (1990 to 1998 sample). Spending databases lag, by up to 90 days for defense contracts |
| Talks to regulated companies | Lobbying filings, campaign contributions | Fetched by the Gemini agent | Quarterly; a published study reports 6% to 8% a year for high- against low-lobbying firms |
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

## 3b. What the Gemini agent added, and how it checked out

Full report: [`congress-gemini.md`](congress-gemini.md). It ran the same executive-order comparison independently on
the five October and November orders and got the same picture (two silent evening posts swept 1.08 and 1.64 seconds
after the feed; the others priced 83 to 540 minutes before it). I re-fetched the items below myself.

**Funds that sell this idea, since inception to 2026-12-07 (dividend-adjusted, Yahoo's public price history).**
My own fetch matched each figure within 0.2 points.

| Fund | What it follows | Fund | Benchmark | Difference |
|---|---|---|---|---|
| NANC (from 2023-02-07) | Democratic members' disclosed trades | +86.9% | S&P 500 (SPY) +82.0% | +4.9 points, with a beta of 1.08 |
| NANC | | +86.9% | Nasdaq-100 (QQQ) +112.2% | −25.4 points |
| GOP, formerly KRUZ (from 2023-02-07) | Republican members' disclosed trades | +62.0% | SPY +82.0% | −19.9 points |
| SAGP (from 2022-01-25) | Companies ranked by lobbying intensity | +60.8% | World index (ACWI) +64.5% | −3.7 points |

None beat a benchmark that matches what it holds. The agent's alpha estimates (−0.37% and −0.49% a year against
SPY) are its own regression and I did not recompute them.

**Lead times on other kinds of government action.**

| Action | Public record | When Kalshi moved | Checked |
|---|---|---|---|
| Senate confirmation (Hegseth, January 24, 2025; market on one senator's vote) | Senate roll-call XML: vote opened 8:57 pm, record posted 10:00 pm Eastern | 98 cents on 6,799 contracts at 9:09 pm, 51 minutes before the record | Senate XML and Kalshi tape re-fetched; matches |
| Supreme Court tariff ruling (February 20, 2026) | Opinion released on the 10:00 am hour; the site shows only the date | 21 to 15 cents on 24,947 contracts in the minute starting 10:01, 2 cents by 10:02 | Tape re-fetched. The agent's report puts this a minute later than the tape shows |
| Funding bill signed (April 30, 2026) | Public-law feeds update hours to weeks later | 99.9 cents the same afternoon | Not re-fetched |
| Contract cancellation (Moderna, May 28, 2025) | Spending databases lag by weeks; press reported it first | 8 to 86 cents within minutes of the press report, on about 140 contracts | Not re-fetched |

The pattern is the same as in section 3. The official record is the settlement source and is slow; live video,
press and the agency's own first post are what move the price.

**The source map.** The agent fetched 37 federal endpoints without a key. Working: Senate and House roll-call XML,
Senate hearing schedule, House floor and Rules Committee pages, CBO's feed, the lobbying API at `lda.gov`
(84,367 filings for 2026 on my re-fetch; latest posted minutes earlier), foreign-agent registrations, the House
Clerk's disclosure index (1,898 filings for 2026, 495 of them trade reports; re-counted from its download), the
Pentagon's daily contract feed, USAspending, the Federal Register's public-inspection list, the regulatory review
dashboard at `reginfo.gov`, FDA, Federal Reserve, SEC and sanctions pages, and Supreme Court slip opinions. Behind a
free key or a click-through agreement, and so not used: Congress.gov's API, the FEC API, Regulations.gov, SAM.gov,
CourtListener, and the Senate's disclosure search.

**Where it says an edge could still be.** Earlier in the pipeline and on feeds fewer people watch: regulatory
reviews concluding at the White House budget office, the Federal Register's 8:45 am public-inspection list, House
Rules Committee postings, and court dockets. It proposes four tests with pass rules. None has been run.

**Corrections and caveats.** Its count of Kalshi series by settlement source (for example 335 citing the White
House) is its own keyword match and I did not recount it. It says its pass rule was fixed before the tapes were
pulled; I cannot confirm the order, and the test failed in any case. The two 2026 CFTC cases it cites are real
(checked against the CFTC's releases 9276-26 and 9289-26): a former White House teleprompter operator paid $172,539
for trading on advance knowledge of speeches, and a former congressman paid $35,000 for manipulating a contract on
his own attendance. The second is a manipulation case, not an insider-information case.

## 3c. What the Codex agent added, and how it checked out

Full report: [`congress-codex.md`](congress-codex.md). It leaned on measurement, and the figures I re-fetched matched.

**How common is a large gain?** Matching the same 303 members across 2004 and 2012 in a published compilation of
disclosure estimates (inflation-adjusted bracket midpoints, a secondary source):

| Group | Members | At least doubled | At least 5 times | At least 10 times |
|---|---|---|---|---|
| Positive starting wealth | 303 | 63 (20.8%) | 20 (6.6%) | 8 (2.6%) |
| Started above $1m | 153 | 16 (10.5%) | 2 (1.3%) | 0 |

The median gain over the eight years was 7.4%, and 137 lost ground. The tenfold cases started small. I did not
re-run this panel.

**What individual filings show.** Mullin's reported assets rose from $4.2m to $15.0m (2016) to $31.6m to $75.9m
(2021), with over $5m of business income reported: a family business, not trading. The Pelosi household's
midpoint estimate rose 3.26 times from 2016 to 2025 while $1 in the S&P 500 became $3.52 and $1 in a technology
fund became $6.54 (both re-fetched and matched). A reported $6m to $30m in an Omar spouse's businesses was amended
to "None" for the same year, so a series built from first filings invents a fortune that the record later removes.

**How fast do disclosures arrive?** From all 510 House trade reports filed in 2025 (444 readable forms, 7,620
transaction rows, 96 filers): the median row was filed 28 days after the trade, the middle half 21 to 40 days,
3.0% within three days, and 16.1% after more than 45 days. One member (Greene) had a median of 3 days. I confirmed
the totals against the agent's output file and read one form; I did not re-parse the 510.

**Funds against a benchmark with the same sector mix** (fiscal years to September 30; my price check of the fund
and index columns matched within 0.4 points):

| Year | NANC | Same sectors | GOP (formerly KRUZ) | Same sectors | S&P 500 |
|---|---|---|---|---|---|
| 2024 | 40.10% | 32.05% | 28.39% | 29.27% | 36.35% |
| 2025 | 20.04% | 17.53% | 16.65% | 14.01% | 17.60% |
| 2026 | 17.24% | 18.55% | 23.17% | 13.58% | 15.74% |

The funds beat their sector mix in four of six fund-years. The sector benchmark is the agent's construction and I
did not rebuild it; six fund-years cannot separate skill from chance, and the Gemini agent's since-inception
comparison (section 3b) shows no gain against the indexes.

**A test on a thin market.** A House discharge petition needs 218 signatures, and Kalshi listed a market on one
reaching it. The Clerk's page showed 216 on September 16, 2026. In the next day's window the market had no trades
at all; the last print before was 94 cents for 1.34 contracts on September 10, the next was 64 cents on October 1,
and the market settled yes after the 218th signature on November 11. The whole market traded 2,978 contracts. I
re-fetched the tape and it matches. The public signal was there and nobody was trading, so nothing can be said
about profit; the 64-cent print two weeks later suggests the price did not follow the count, but one print is not
a test. Another petition stands at 214 now with a live market (`KXAFGHANTPSSIGS`), which is the agent's first
proposed forward test.

**Two legal points I had missed.** Federal law bars using members' financial disclosure reports "for any commercial
purpose" other than news reporting (5 U.S.C. § 13107(c); text confirmed). Whether trading for your own account on
them counts is not something I can settle; building a product on them plainly raises it. And the Senate adopted a
rule on April 30, 2026 restricting senators and staff from prediction markets (S. Res. 708; I confirmed the
document exists and concerns prediction markets, not its details).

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
- Thin markets are the other opening. The petition market had the answer in a public count and no trading at all.
  The agents propose eight forward tests between them (petition counts, Rules Committee postings, Senate time
  agreements, FDA advisory votes, the Federal Register's public-inspection list, regulatory reviews, Supreme Court
  releases), each with a pass rule. All need quotes recorded live, because a last trade is not a price you could
  have had. None has been run.

## 4b. Recording for the first two forward tests (started 2026-12-07 21:25 UTC)

The rules are in [`src/presignal/rules.ts`](../src/presignal/rules.ts), committed (`8eacf33`) before the recorder
wrote a line. The recorder is [`src/presignal/recorder.ts`](../src/presignal/recorder.ts), running as the scheduled
task `PredictionMarketPresignalRecorder`. It is read-only, writes `data/presignal/`, and does not touch the
database. Remove it with `scriptsegister-presignal-recorder-task.ps1 -Unregister`.

| Recorded | How often |
|---|---|
| Order books of every open executive-order market and the petition market, in one request | 30 seconds |
| White House presidential-actions feed (a line when a new item appears) | 60 seconds |
| The President's public schedule as compiled by Roll Call (a line when an entry appears or changes) | 5 minutes |
| News headlines from a search feed for executive-order signings | 5 minutes |
| House Clerk's page for petition 28: the signature count, and the page itself when the count changes | 10 minutes |

- **Executive-order test.** Signal: a schedule entry naming an executive order, or a fresh headline saying one is
  about to be signed. Entry: the offered price of the next undecided strike in the first book at least a minute
  later. Pass needs 10 entered signals, a mean profit above 2 cents with t of 2.5 or more clustered by week,
  both halves positive, and the signal at least 10 minutes ahead of the market in half of the decided cases.
- **Petition test.** Signal: the recorder sees the count rise while it is between 200 and 217. Petition 28 stood at
  214 when recording began, so only signatures from here on count. The pass rule needs 30 petitions, which will
  take years. What this recording can show soon is narrower and descriptive: whether there was a price to take
  when a signature appeared, and whether it moved.

Scoring code is not written yet; it will read these files and Kalshi's public tape once there are events to score.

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
