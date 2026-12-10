# Shared brief: find other venues where the same events trade, and test whether they are priced differently

You are a research subagent. You cannot see any prior conversation; everything you need is in this file, in your
own agent brief, in `C:\Users\Ryanp\Projects\create-typescript-server\.holding\brief-ideas-common.md` (read its
"Ground rules", "Facts you can rely on" and "Mistakes already made once" sections: they bind you here too), and in
the reports under `research/reports/` in your worktree. Today is 2026-12-04. Platform: Windows 11, Node 24.

## What the owner wants

Three days of work on Kalshi, Polymarket US and international Polymarket found no trade above the alert
thresholds (net >= $20 on one trade AND >= 15% annualized). The owner's next question, in their words: there have
to be other similar services out there that aren't as efficiently priced, are priced differently, and/or offer
trades on different things. Find them, and test with real data whether any of them gives a US person something
tradable against Kalshi / Polymarket US or on its own.

"Similar services" is broad on purpose: regulated event-contract exchanges, prediction-market apps that route to
an exchange, sports betting exchanges and peer-to-peer books, sportsbooks (as a price reference, or where
promotions and limits matter), crypto and on-chain prediction markets, traditional derivatives that imply the
same probabilities (options, futures), and anything else you can justify.

## Extra ground rules for this task (in addition to the ones in brief-ideas-common.md)

- Do not create an account, sign up, log in, accept terms of service, or pass any identity or age check on any
  site. Public pages and public unauthenticated APIs only. If data sits behind a login, say so and move on.
- Do not bypass a CAPTCHA, a bot check, a geoblock or a paywall. If a site refuses automated reads, record that
  and use another source.
- At most about one request per second to any venue you have not used before, sequential, with back-off on errors.
- Legal access matters as much as price. For every venue, report what the venue's own pages say about who may
  trade (US persons, which states, entity type) and cite the URL. You are not giving legal advice: quote and cite,
  and write "unverified" where you could not find a primary source.
- Your knowledge of this industry may be out of date: it changes monthly. Check what exists TODAY from primary
  sources (the venue's own site, API, regulator filings) and give each fact a URL and the date you read it. Do
  not report a venue's features from memory.
- Read `research/reports/SLICE1-SUMMARY.md`, `structural-scan.md`, `ideas-codex.md` and `ideas-gemini.md` first, so
  you do not re-test what is done.
- Kalshi and Polymarket US rate limits and the read-only database rule are unchanged (see brief-ideas-common.md).
  Budget: about 75 minutes. When it is nearly spent, stop and write up.

## What to deliver

1. `research/reports/<your report name>.md`, result first, plain prose:
   - **Venue table**: every venue you considered, with: what it is; who can trade (with URL); what it lists;
     fees; whether prices are publicly readable without an account (endpoint or page); a rough liquidity signal
     you measured or could cite; and your verdict in a few words.
   - **Ranked shortlist** of the venues or price sources worth real work, with the mechanism: who is on the other
     side there, and why would their price differ from Kalshi's for the same event?
   - **Live tests** on real data for at least two of them (more if time allows): the same event priced on that
     venue and on Kalshi or Polymarket US at the same moment, with both venues' fees and any withdrawal, funding
     or currency cost you can document, sizes available where the data shows them, and the after-cost verdict
     against the thresholds. State the settlement source and rule on each side: a different rule is not an
     arbitrage.
   - **What I could not verify** and **what I would test next**.
2. The scripts that produced every number, in the scripts folder your agent brief names. `npm run typecheck` and
   `npm test` in `research/` must still pass (117 tests pass now).
3. `PROGRESS.log` in the root of your worktree, one line per step (`HH:MM:SS <step> <status>`), `DONE` last.
4. Everything committed on your branch (new files only, no existing file modified); do not push.

Your final printed message: five to ten lines, the result first, then where the report is.
