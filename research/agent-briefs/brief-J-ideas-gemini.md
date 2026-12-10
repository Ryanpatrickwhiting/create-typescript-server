# Brief J (Gemini): breadth ideas across the whole market universe

First read the shared brief `C:\Users\Ryanp\Projects\create-typescript-server\.holding\brief-ideas-common.md` in
full. Its ground rules bind you.

- Your worktree: `C:\Users\Ryanp\Projects\wt-ideas-gemini`, branch `task/ideas-gemini`. The project is in
  `research/` inside it; dependencies are installed.
- Your new files go ONLY in: `research/scripts/ideas-gemini/`, `research/reports/ideas-gemini.md`, and (if you add
  library code with tests) `research/src/ideas-gemini/`. Modify no existing file.
- Your data folder for anything you download or cache: `C:\Users\Ryanp\Projects\research-ideas-data\gemini\`.

## Your area

Another agent is covering depth on the 15-minute crypto contracts (maker markouts, spot lead, the final minute).
You cover breadth: everything else listed on Kalshi and Polymarket US. The structural screens so far (YES/NO sets,
strike ladders, deadline ladders, cross-venue label matches) found nothing; the ideas below are of a different
kind.

Start from these seeds, then add your own ideas and rank them all. You choose which to test; the seeds are not
mandatory, but say why if you drop one.

1. **Calibration by series (favourite/long-shot bias).** The project tested only the 15-minute BTC and ETH
   contracts and found prices fair after fees. Kalshi has hundreds of recurring series (daily weather highs, daily
   index ranges, gas prices, sports props, economic releases). For settled markets, Kalshi's public API gives the
   result and one-minute candles with bid/ask. Pick a broad sample of high-volume recurring series, and for each
   price band and time-to-close measure the win rate of buying at the ask against break-even after that series'
   fee. Look for series and bands where a taker wins, and check them out of sample (split by date). With many
   cells some will look good by chance: use a market-level bound and say how many cells you tested.
2. **Decided but still trading.** Markets whose outcome is already public (a game that has ended, a number that
   has been released, a deadline that has passed or a threshold already crossed) but that still offer the winning
   side below $1 minus the fee. Measure how often this happens, the size on offer, the time to settlement and the
   annualized yield. The risk is that the "known" outcome is wrong or the rules differ from the title: read the
   rules of every case you report.
3. **Near-certain carry.** Contracts at 0.93-0.99 with a short, known horizon. Is the yield after fees above a
   Treasury bill once you count the historical loss rate of such contracts in that series? (This overlaps with
   seed 1; treat it as its high-price corner, with a longer history.)
4. **Combination products.** If either venue lists multi-leg or parlay contracts whose legs also trade singly,
   compare the combination's price with bounds from the legs (a parlay can never be worth more than its cheapest
   leg). Check the rules for how a void leg is treated.
5. **Your own ideas** across the universe: new listings, illiquid series with wide stale quotes, rule quirks,
   anything where you can name who is on the other side and why they would misprice.

The universe download on disk (`...\research\data\universe\`) lets you survey every open market without calling
the APIs. Use it to choose series before fetching history.
