# Brief I (Codex): microstructure and fair-value ideas on the liquid short-dated contracts

First read the shared brief `C:\Users\Ryanp\Projects\create-typescript-server\.holding\brief-ideas-common.md` in
full. Its ground rules bind you.

- Your worktree: `C:\Users\Ryanp\Projects\wt-ideas-codex`, branch `task/ideas-codex`. The project is in `research/`
  inside it; dependencies are installed.
- Your new files go ONLY in: `research/scripts/ideas-codex/`, `research/reports/ideas-codex.md`, and (if you add
  library code with tests) `research/src/ideas-codex/`. Modify no existing file.
- Your data folder for anything you download or cache: `C:\Users\Ryanp\Projects\research-ideas-data\codex\`.

## Your area

Another agent is covering breadth across the whole market universe (settlement lag, calibration by series,
multi-leg products). You cover depth: the heavily traded short-dated contracts, where the taker-side tests so far
came back negative but nothing has been tested from the maker side or against the underlying.

Start from these seeds, then add your own ideas and rank them all. You choose which to test; the seeds are not
mandatory, but say why if you drop one.

1. **Maker-side economics of the 15-minute crypto contracts.** Takers lose about the fee plus half the spread.
   Does a passive quoter keep that, or does adverse selection take it? Kalshi's trade tape has the taker side, so
   for every trade you can compute the maker's markout: the price k seconds later (1, 5, 30, 60 s) and at
   settlement, against the trade price, net of any maker fee for the series (check `GET /series/KXBTC15M`). Do it
   by time-to-expiry and price band. Be explicit that a tape cannot show queue position or fills you would not
   have got; state what would have to be true for a retail-speed maker to capture the average.
2. **Does the underlying lead the contract?** The 15-minute contract settles on the 60-second average of CF
   Benchmarks' BRTI at the window's end against the same average at its start. Public spot trades (for example
   Coinbase Exchange or Kraken public REST, unauthenticated) are a proxy for BRTI, not BRTI itself. Build a simple
   fair value (distance of spot from the target price, time left, recent realized volatility) and test on Kalshi's
   trade tape whether trades printed at prices that a spot-informed taker could have beaten by more than the fee,
   with a realistic delay (1 s and 5 s). Report the proxy error honestly: compare your proxy's 60-second average
   at window ends with Kalshi's published `expiration_value` for those windows.
3. **The final minute.** Once part of the closing 60-second average is already known, the outcome is partly
   determined. Do prices in the last 60, 30, 10 seconds reflect the average-so-far, or is there drift a taker could
   use after fees? (The calibration study only looked at whole minutes, 1 minute or more before the close.)
4. **Your own ideas** in this area, for example hourly strike ladders against the 15-minute contracts that share
   an endpoint, or implied-volatility consistency across strikes and horizons on one venue.

Kalshi trade histories for many windows are expensive to fetch (about 60 requests each for BTC). Use the 36 cached
windows first (`...\research\data\pmus-tape\kalshi-trades\`); fetch more only if a result needs it, within the
rate limit.
