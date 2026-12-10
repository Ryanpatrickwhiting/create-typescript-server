# Shared brief: find and test new prediction-market inefficiencies (read-only research)

You are a research subagent. You cannot see any prior conversation; everything you need is in this file, in your
own agent brief, and in the reports listed below. Today is 2026-12-03 (evening UTC). Platform: Windows 11, Node 24,
PowerShell and Git Bash available.

## What the owner wants

The owner is looking for market inefficiencies or arbitrage on Kalshi and Polymarket US (the two venues a US
person can use), and secondarily international Polymarket (NOT open to US persons; results there are informative
only). Two days of work have found **nothing tradable above the alert thresholds** (net profit >= $20 on one trade
AND >= 15% annualized). Your job is to come up with ideas that have NOT been tested yet, rank them, and test the
most promising ones on real public data. An honest "tested, no edge after fees, here are the numbers" is a good
result. A plausible-sounding edge that turns out to be an artifact is the worst result.

## Ground rules (absolute)

- Read-only research. Never place orders, never authenticate to any Kalshi or Polymarket API, never move money.
  Use only public, unauthenticated GET endpoints and public files.
- Never fabricate or simulate data. If a source fails, say so in the report and skip it. Every number in your
  report must come from a command you ran; give the command.
- No secrets in files or commits. Do not read any key file, or any
  credentials or key folder (the original brief named the local locations; removed from this copy). Do not print tokens. Do not send the owner's name, email or project name to any
  outside service (use the user-agent `research-readonly/1.0`).
- Work ONLY in your own worktree (given in your agent brief). Do not modify any existing file in the repository:
  add new files only, under the folders your agent brief names. Do not touch the main clone
  `C:\Users\Ryanp\Projects\create-typescript-server` except to READ the data folders listed below.
- Never write to, lock, or open in write mode `C:\Users\Ryanp\Projects\create-typescript-server\research\data\research.db`
  (a collector is writing it). Read the frozen copy instead:
  `C:\Users\Ryanp\Projects\research-db-copy\research.db`, opened read-only and immutable, e.g.
  `new DatabaseSync(pathToFileURL(file).href + "?immutable=1", { readOnly: true })`. It holds order-book snapshots
  from 2026-12-01 22:37 UTC to 2026-12-03 22:40 UTC, every ~20 s, for 91 matched pairs (table `book_snapshots`:
  venue, market_id, ts, yes_bids, yes_asks as JSON `[[price,size],...]`).
- Do not stop, restart or change any scheduled task or running process on this machine.
- **Rate limits. A live collector shares this IP address.** Kalshi answers HTTP 429 when read too fast. Read
  Kalshi sequentially, at most about 2 requests per second, and back off 5 s or more on any 429. Never run two
  Kalshi readers in parallel. Polymarket US allows 25 requests/s per IP; stay under 5.
- Bulk downloads: you may stream public files but keep at most 2 GB of new data, stored OUTSIDE the repository in
  the data folder your agent brief names. List every bulk file you fetched (URL, bytes) in your report.
- Commit your work on your branch with clear messages. Do not push, do not open a pull request, do not merge.
- Budget: about 75 minutes of work. When the budget is nearly spent, stop testing and write up what you have,
  marking unfinished ideas as unfinished.

## Read these first (in your worktree, under `research/reports/`)

1. `SLICE1-SUMMARY.md`: the whole project so far, including the update sections at the end.
2. `structural-scan.md`: today's universe-wide scan, the Polymarket US quote-cache finding, the trade-tape
   comparison of the identical 15-minute contracts, the calibration study, and the stale-quote check.
3. `convergence-book.md`: the early-exit backtest on stored depth.

Do not repeat anything those reports already tested unless you have a specific reason to think it was done wrong
(say what the reason is).

## Facts you can rely on (verified in this project)

- **Fees.** Kalshi taker fee per contract = 0.07 x p x (1 - p), rounded up to the cent per order; series metadata
  (`GET /series/{ticker}`) gives `fee_type` and `fee_multiplier` (some series differ; some have maker fees).
  Polymarket US taker fee = coef x p x (1 - p) with coef 0.0695 (`api`), 0.0695 x 0.3 with the rebate that runs to
  2026-12-31 (`api-rebate`), or 0.11 in the retail app tier. International Polymarket: per-market `feeSchedule`
  (rate x (p(1-p))^exponent), many markets zero. Code: `research/src/venues/fees.ts`.
- **Polymarket US public quotes are not real-time.** `gateway.polymarket.us/v1/markets/{slug}/book` and `/bbo`
  are served through a 30-second CDN cache (`cache-control: max-age=30`; `last-modified` = when the copy was
  stored), and even a freshly fetched copy is 1-2 s behind the exchange. Any "gap" between a Polymarket US quote
  and a live Kalshi quote is suspect until confirmed on the trade tape. Helpers: `getBookWithCacheInfo`,
  `cacheInfo`, `quoteTs` in `research/src/venues/polymarketUs.ts`.
- **Public trade tapes.** Kalshi: `GET https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=T&limit=1000[&cursor=][&min_ts=][&max_ts=]`
  (works for settled markets; `created_time` in microseconds, `yes_price_dollars`, `count_fp`, `taker_side`).
  Polymarket US: one CSV per trade date listed in
  `https://www.polymarketexchange.com/files/time-and-sales/manifest.json` (about 650 MB each; columns Transaction
  Time (ns, -05:00), Symbol (= market slug), Last Price, Last Quantity; no aggressor side; a trade date runs 17:00
  to 17:00 US Eastern and is published about 23:30 UTC). Streamer: `research/scripts/pmus-tape.mjs`.
- **Kalshi history.** `GET /markets?series_ticker=S&status=settled&min_close_ts=&max_close_ts=&limit=1000&cursor=`
  lists settled markets with `result`; `GET /series/{S}/markets/{T}/candlesticks?start_ts=&end_ts=&period_interval=1`
  gives one-minute candles with `yes_bid`/`yes_ask` close prices. Example user: `research/scripts/updown-calibration.ts`.
- **Engine.** `research/src/arb/engine.ts` `findArb(pair, bookA, bookB, feeA, feeB, { maxContracts, maxSkewMs })`
  walks depth and returns fee-aware two-leg fills. Venue readers: `research/src/venues/{kalshi,polymarket,polymarketUs}.ts`.
  HTTP helper with retries: `research/src/lib/http.ts`.
- **Data already on disk (read-only for you), in `C:\Users\Ryanp\Projects\create-typescript-server\research\data\`:**
  - `universe/` : one download (2026-12-03 18:08-18:20 UTC) of every open event and market on Kalshi
    (19,483 events), Polymarket US (4,361) and, in `universe-pm/`, international Polymarket (16,739). See
    `research/scripts/universe.mjs` for the file layout.
  - `pmus-tape/20261202-cpc.csv` and `pmus-tape/20261203-cpc.csv`: the crypto rows (symbols starting `cpc`) of two
    Polymarket US trade dates, about 4 million executions each.
  - `pmus-tape/kalshi-trades/*.json`: full Kalshi trade history of 24 BTC and 12 ETH 15-minute windows of
    2026-12-02 (`{trades:[[ms, yesPrice, count, takerYes]], market:{...}}`).
  - `kalshi-15m/KXBTC15M.jsonl` and `KXETH15M.jsonl`: 30 days of settled 15-minute markets with one-minute
    bid/ask candles and results.
  - `crypto-fresh/cross-2026-12-03.jsonl`: four hours of matched Kalshi / Polymarket US crypto strike books.

## Mistakes already made once in this project (do not repeat them)

- Treating a cached or delayed quote as live (produced a false $400 "edge").
- Matching different questions by similar labels ("Paris FC" with Paris Saint-Germain; "Milan" with Inter Milan).
- Treating a mutually exclusive set as exhaustive (the outcomes listed did not cover every possibility).
- Reading "exactly N" markets as "at least N" thresholds.
- Counting standing liquidity again at every sample, or the same trade twice.
- A standard error of zero when every observation in a cell won (use a market-level bound, e.g. Wilson).
- Ignoring that two contracts with the same title settle on different sources (BRTI index against a Binance wick).
- On this PC: a Bash heredoc mangles regex backslashes in scripts (write script files directly); stopping a shell
  does not stop its `node` child.

## What to deliver

1. `research/reports/<your report name>.md`:
   - **Ranked idea list**: at least eight ideas not already tested, each with one or two lines on the mechanism
     (who is on the other side and why would they misprice?), the public data that could test it, and the main
     reason it might be an artifact.
   - **Tests**: at least three ideas tested on real data. For each: hypothesis; data (source URLs, time range,
     sample size); method; result with numbers; **after-fee verdict** against the thresholds (net >= $20 per trade
     and >= 15% annualized), stating size available where the data shows it; exact command to reproduce;
     limitations; and whether a US person could do it (Kalshi and Polymarket US only).
   - **What I could not verify** and **what I would test next**.
   - Write in plain prose. Lead with the result. No hype, no hedging filler.
2. The scripts that produced every number, in the scripts folder your agent brief names, runnable from `research/`
   with `node --import tsx <script>` or `node <script>`. `npm run typecheck` and `npm test` in `research/` must
   still pass (run both and say so; 113 tests pass now).
3. A progress log `PROGRESS.log` in the root of your worktree: append one line per step,
   `HH:MM:SS <step> <status>`, and write `DONE` as the last line. No secrets in it.
4. Everything committed on your branch; `git status` clean except `PROGRESS.log`.

Your final printed message: five to ten lines, the result first, then where the report is.
