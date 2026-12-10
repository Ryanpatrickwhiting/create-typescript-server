# Brief E: resolution-rule audit and candidate pair discovery (read-only)

You are a research subagent. You cannot see any prior conversation. Everything you need is in this file.
Today's date is 2026-12-02. Your working directory is the folder that contains this file; write only there.

## Background

A research project measures price gaps between matched contracts on three prediction-market venues:

- **Kalshi** (CFTC-regulated, US).
- **Polymarket international** (polymarket.com, the Polygon CLOB). Not open to US persons.
- **Polymarket US** (polymarket.us, a separate CFTC-regulated exchange with its own order books, slugs and rules).

Two contracts only form an arbitrage pair if they pay out on exactly the same outcome. Small differences in
resolution rules (which data release counts, what happens on a cancelled meeting, bucket boundaries, revision
handling, time zone of the cut-off) are where "risk-free" trades lose money. Your job is to collect the exact
rule text and identify those differences. You are not asked to price anything.

## Goal

### Part 1 (do first): audit the FOMC rate-decision markets across all three venues

For the December 9, 2026 FOMC meeting and the January 2027 FOMC meeting, collect the verbatim resolution rules
of every bucket on every venue that lists it, and answer, with quotes:

1. Which rate defines the change (for example the upper bound of the federal funds target range)?
2. Bucket boundaries: does "Hike >25bps" on Kalshi cover exactly the same outcomes as "50+ bps increase" on
   Polymarket? Same for cuts. What happens with a move that is not a multiple of 25 bps?
3. What happens if the meeting is cancelled, postponed, or the decision is made at an unscheduled meeting
   before or after the scheduled date?
4. What source and what time settle the market, and who decides (Kalshi, UMA optimistic oracle, the exchange)?
5. Can the market close or settle early?
6. Any other difference that could make one venue's bucket resolve Yes while the matching bucket elsewhere resolves No.

Known starting points (verified working today, no authentication needed):

- Kalshi: `https://api.elections.kalshi.com/trade-api/v2/markets?event_ticker=KXFEDDECISION-26DEC` and
  `...event_ticker=KXFEDDECISION-27JAN`. Each market has `rules_primary` and `rules_secondary`. Tickers end in
  `-C26` (cut more than 25), `-C25`, `-H0` (no change), `-H25`, `-H26` (hike more than 25). Events also carry a
  link to a full contract-terms PDF in the series record: `.../trade-api/v2/series/KXFEDDECISION`.
- Polymarket international: `https://gamma-api.polymarket.com/events?slug=fed-decision-in-december-20260729232808632`
  and `https://gamma-api.polymarket.com/events?slug=fed-decision-in-january-20260729233815502`. Each market has
  `description` (the rules), `conditionId`, `clobTokenIds` (a JSON string, `[yesToken, noToken]`), `resolutionSource`.
- Polymarket US: `https://gateway.polymarket.us/v1/events/slug/usfed-fomc-2026-12-09` (markets
  `rdc-usfed-fomc-2026-12-09-{hike50,hike25,nochng,cut25,cut50}`), search at
  `https://gateway.polymarket.us/v1/search?query=<text>`. No January 2027 FOMC event was listed as of today; check
  again and say what you find.

### Part 2: discover candidate pairs in other categories

Find contracts that appear to ask the same question on Kalshi and on at least one Polymarket venue (international,
US, or both). Work through these categories in this order and stop a category after about 8 good candidates:

1. FOMC March 2027 (and any later meeting listed on two or more venues)
2. US CPI releases (the next two monthly releases)
3. US nonfarm payrolls / unemployment rate (the next two releases)
4. BTC and ETH price at a fixed date (end of December 2026, end of January 2027), and "will BTC hit X by date" markets
5. US politics with a fixed settlement date in the next six months

Discovery endpoints you may use (all public GETs):

- Kalshi: `/series?category=Economics` (also `Crypto`, `Politics`), `/events?series_ticker=<S>&status=open`,
  `/events?status=open&limit=200&cursor=<c>`, `/markets?event_ticker=<E>`. Base as above.
- Polymarket international: `https://gamma-api.polymarket.com/events?closed=false&tag_slug=<tag>&limit=100`,
  `https://gamma-api.polymarket.com/public-search?q=<text>`, `/events?slug=<slug>`.
- Polymarket US: the search and event endpoints above. You may try other read-only GET paths under
  `https://gateway.polymarket.us/v1/`; record which ones worked.

For every candidate, fetch the rule text of each leg and classify the pair:

- `equivalent`: same outcome set, same source, same cut-off; you found no difference.
- `equivalent_with_caveats`: same question in substance, with at least one rule difference. List each difference.
- `not_equivalent`: looks similar but can resolve differently in a plausible scenario. Say which scenario.

## Ground rules (mandatory)

- Read-only research. Public, unauthenticated GET requests only. Never place orders, never create an account,
  sign in, send API keys, accept terms, or move money.
- Never fabricate, guess or reconstruct anything. Every ticker, slug, condition ID and token ID must be copied
  from an API response you actually received in this run. Every rule quote must be verbatim from a response.
  If you cannot fetch something, write `NOT FETCHED` with the URL and the error, and move on.
- Do not use any credentials. Do not read any key files, credential stores or `.keys` folders on this machine.
- Be polite to the APIs: at most 2 requests per second per venue; back off on HTTP 429.
- Write only inside the working directory (the folder containing this brief). Do not modify, stage or commit
  anything else. Do not run git commands that change state. Do not install packages.
- No secrets and no personal information in any file.

## Deliverables (all in the working directory)

1. `catalog-candidates.json`: a JSON array. One object per candidate pair (Part 1 buckets included), shaped as:

```json
{
  "id": "fomc-2026-12-hike25",
  "category": "fomc | cpi | nfp | crypto | politics",
  "question": "plain-English statement of the shared outcome",
  "settles": "YYYY-MM-DD (expected), or null if not stated",
  "kalshi": {
    "event_ticker": "", "ticker": "", "title": "", "yes_sub_title": "", "close_time": "",
    "rules_primary": "verbatim", "rules_secondary": "verbatim", "fetched_url": ""
  },
  "polymarket": {
    "event_slug": "", "market_slug": "", "condition_id": "", "yes_token_id": "", "no_token_id": "",
    "question": "", "description": "verbatim", "resolution_source": "", "end_date": "", "neg_risk": true,
    "fetched_url": ""
  },
  "polymarket_us": {
    "event_slug": "", "market_slug": "", "question": "", "rules": "verbatim", "fetched_url": ""
  },
  "classification": "equivalent | equivalent_with_caveats | not_equivalent",
  "caveats": [
    { "issue": "short label", "detail": "what differs and when it would matter", "quotes": { "kalshi": "", "polymarket": "", "polymarket_us": "" } }
  ]
}
```

   Use `null` for a venue that does not list the contract. Write the file after each category so that partial
   work survives if you run out of time. The file must always be valid JSON.

2. `catalog-candidates.md`: a short report. Part 1 answers to questions 1 to 6 with quotes, then one table per
   category (id, venues present, classification, the single most important caveat), then a list of everything
   marked `NOT FETCHED`, then the endpoints that worked for Polymarket US discovery.

3. `catalog-progress.log`: append one line per step as `HH:MM:SS <step> <status>`. Write `DONE` as the last line
   when both files are complete.

## Definition of done

- Part 1 covers every Dec 2026 bucket on all three venues and every Jan 2027 bucket on the venues that list it.
- Every identifier and quote in the JSON came from a response fetched in this run.
- `catalog-candidates.json` parses as JSON; each object has a classification, and each non-`equivalent` object
  has at least one caveat with quotes.
- The progress log ends with `DONE`.
- Your final printed message lists: categories completed, counts per classification, sources that failed, and
  the three classifications you are least sure of.
