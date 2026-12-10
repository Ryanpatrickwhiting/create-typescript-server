# Shared brief: what do the wealthiest-growing members of Congress know, and how close can public sources get?

You are one of two research agents (Codex and Gemini) given the same question. The main session (Claude) is
researching it too and will verify and combine the reports. Work independently; do not read the other agent's files.

## The owner's question, in their words

> "Maybe the average congress person doesn't make that much money but there's a group who's net worth increases
> exponentially when they get into congress. Can you do some thorough research as to how we could get similar info"

Earlier they put it this way: the gap between what members of Congress can learn and what the public can learn is
probably shrinking because of AI and better technology; they are not asking to copy trades 45 days late, and they
know the briefings themselves cannot be obtained. They want to know whether the *ability to get information that
leads to successful trades* can be rebuilt from public sources.

## Context you need

- This is a read-only research project on prediction markets (Kalshi, Polymarket US, Gemini's exchange,
  ForecastEx) and their links to traditional markets. Repository: `research/` in your worktree. Reports are in
  `research/reports/`; `SLICE1-SUMMARY.md` is the running summary and `informed-flow.md` is the most relevant one.
- Already established by the main session (do not redo, but correct it if you find it wrong):
  - Studies of all members: no outperformance on average after the 2012 STOCK Act (NBER w35041, 2012-2023; Eggers and
    Hainmueller for 2004-2008). A 2025 study reports that members who become party leaders outperform afterwards by
    up to 47 points a year, on about 20 lawmakers.
  - A test on Kalshi's anonymous trade tape: following large cheap-side bets in personnel and government-action
    markets earned +5.4 cents a contract with t = 0.89 over 30 events. No finding.

## What to answer

1. **Who.** Which members (and spouses or dependents) show unusual wealth growth or trading results while in
   office, with numbers and sources. For each prominent case, how much is explained by things that are not
   information: wealth held before office, a spouse's own business, concentrated or leveraged positions in a rising
   sector, options, real estate, book deals, IPO allocations. Say plainly where the "exponential" story holds up and
   where it does not.
2. **What they have that the public does not.** Sort the advantage into channels (for example: control of the floor
   and committee agenda, committee jurisdiction over an industry, closed or classified briefings, early sight of
   bill text and amendments, contact with agency heads and regulated companies, knowledge of procurement and grant
   decisions, the timing of announcements). Give documented examples for each channel where they exist.
3. **The closest lawful public proxy for each channel.** For each: the exact source, its URL or endpoint, format,
   update frequency, whether it needs a key or an account, and how far ahead of the market's knowledge it typically
   is. Actually fetch each source you list and say what came back; do not list a source you could not reach without
   saying so. Think beyond the obvious: hearing and markup notices, bill text and amendment filings, Rules
   Committee postings, CBO scores, the Federal Register's public-inspection list, regulatory review logs, federal
   contract awards and the Pentagon's daily contract announcements, lobbying and foreign-agent registrations,
   campaign contributions, members' own disclosures and how quickly each member files, official travel, agency
   calendars and visitor logs, court dockets, trade dockets, FDA calendars, inspector-general and GAO reports.
4. **Evidence that any proxy predicts anything.** Published studies and the measured results of products that try
   this (funds and services that follow congressional disclosures, lobbying or government-contract data), with
   their actual performance against a fair benchmark. Numbers and sources, including the unflattering ones.
5. **Where it could be used in this project.** Prediction-market contracts settle on government actions, and many
   are thinly traded. Name specific Kalshi series (read the public listing; see the pacing rule below) where one of
   your sources would plausibly be known before the market moves. Propose three to five tests that could fail, each
   with its data source and a pass rule stated in advance. If you have time, run ONE small test on real public data
   and report it honestly, including a null result.
6. **The legal line.** What is clearly lawful (public records, published disclosures, public trade tapes), and what
   is not (trading on material non-public information from an insider, including through a tip that was posted
   somewhere obscure). Cite the statute, rule or case for each point. Stay on the lawful side throughout: no hidden
   or leaked channels, nothing behind a login, no attempt to identify private individuals.

## Ground rules (they bind you)

- Read-only research. Never place an order, never authenticate to any trading API, never move money.
- Never fabricate or simulate data, sources or quotations. If a source fails, say so and skip it. Every factual
  claim in your report carries its URL, and says whether you read the primary source or a secondary account.
- Do not create accounts, request API keys, accept terms of service, log in anywhere, or get around a CAPTCHA or a
  geographic block. Public, unauthenticated pages and endpoints only.
- Send no personal details about the owner or this project to any outside service. Use the user agent
  `research-readonly/1.0` for scripted requests.
- If you call Kalshi's public API, leave at least 600 ms between requests and wait 6 seconds after an HTTP 429. A
  collector on this machine shares the address and must not be rate-limited.
- No secrets in files or commits. Do not read key files or credential folders.
- This is research, not advice: describe what the evidence shows; do not tell the owner what to buy or sell.

## Deliverable

- One report at the path your own brief names. Lead with the answer in plain prose. Then the sections above, with
  tables where the content is a comparison. State what you could not verify. Keep it honest about uncertainty: a
  claim you could not source is marked as such or left out.
- If you write helper scripts, put them only in the scripts folder your brief names (plain `.mjs`, no new
  dependencies). Modify no existing file.
- Append one line per step (`HH:MM:SS step status`) to the progress file your brief names, and write `DONE` as its
  last line. Never write secrets to it.
- Commit your files on your branch when finished. Do not push, merge, or touch any other branch or worktree.
