# Brief F: venue access and legal research (read-only)

You are a research subagent. You cannot see any prior conversation. Everything you need is in this file.
Today's date is 2026-12-02.

## Goal

Write a sourced research note answering, for a US-based individual retail trader:

1. Can a US-based individual legally trade on the **international Polymarket** venue (polymarket.com, the Polygon/USDC CLOB at `clob.polymarket.com`)? What do Polymarket's own terms say about US persons, and what have US regulators (primarily the CFTC) ordered or stated?
2. What is **Polymarket US**? Who operates it, under what CFTC registration(s), when did it launch, who may use it, which markets does it list, and what are its fees?
3. Does Polymarket US **share order books or liquidity** with the international venue, or are they separate books? Are the contracts fungible between the two? Do they share market IDs, token IDs or resolution rules?
4. What does Kalshi's member agreement say that bears on running cross-venue positions (for example restrictions on who may trade, or on automated/API use)?
5. **Implications for cross-venue arbitrage.** The trader's research so far measured price gaps between Kalshi order books and the *international* Polymarket CLOB order books (for example FOMC rate-decision markets). State plainly what your findings on 1 to 3 imply: is the Polymarket leg of those gaps reachable by a US-based individual, and if only Polymarket US is reachable, do the measured international-book gaps say anything about what is executable there?

The trader's US state is not known. Cover federal-level rules first, then list any state-level restrictions you can source for either venue (Kalshi, Polymarket US), and say clearly that state applicability has not been determined.

## Ground rules (mandatory)

- Read-only research. Never place orders. Never create an account, sign in, authenticate to any Kalshi or Polymarket API, accept terms of service, or move money.
- Never fabricate or simulate anything. Every factual claim needs a URL you actually fetched and, for the key claims, a short verbatim quote. If a page cannot be fetched or is ambiguous, say so and skip it; do not fill the gap from memory.
- Prefer primary sources: venue terms of service and rulebooks, venue help-centre pages, CFTC orders, press releases, no-action letters and the CFTC registry of designated contract markets. Secondary sources (news) may be used for dates and context, but must be labelled as secondary.
- Where sources are thin, conflicting, undated, or secondary only, mark the statement with the literal label **UNVERIFIED**.
- Record the date you accessed each source. Rules in this area change; note the "last updated" date printed on each terms page.
- This is not legal advice; say so once at the top of the note.
- No secrets in any file. Do not read anything under `C:\Users\Ryanp\.keys` or any credential store.
- Write only inside this folder: `C:\Users\Ryanp\Projects\create-typescript-server\.holding\`. Do not modify, stage or commit anything else, and do not run git commands that change state.

## Deliverables

1. `C:\Users\Ryanp\Projects\create-typescript-server\.holding\access.md` with these sections:
   - Summary (at most 10 lines, answering questions 1 to 5 directly, each tagged VERIFIED or UNVERIFIED)
   - International Polymarket and US persons
   - Polymarket US: operator, registration, launch, eligibility, markets, fees
   - Shared or separate liquidity
   - Kalshi terms that matter
   - State-level restrictions found
   - Implications for the Kalshi/Polymarket arbitrage research
   - Open questions the trader should put to a lawyer or to the venues
   - Sources: a table of URL, document title, publisher, last-updated date shown on the page, date accessed, and whether primary or secondary
2. A progress log at `C:\Users\Ryanp\Projects\create-typescript-server\.holding\access-progress.log`: append one line per step in the form `HH:MM:SS <step> <status>`, and write `DONE` as its last line when `access.md` is complete.

## Definition of done

- `access.md` exists with all sections above.
- Every claim in the Summary is backed by at least one fetched source listed in the Sources table.
- Anything you could not confirm from a primary source is labelled **UNVERIFIED**.
- The progress log ends with `DONE`.
- Your final printed message lists: sources that failed to load, and the three claims you are least sure of.
