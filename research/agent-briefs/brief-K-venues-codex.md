# Brief K (Codex): prices implied by other markets, and crypto-native venues

First read the shared brief `C:\Users\Ryanp\Projects\create-typescript-server\.holding\brief-venues-common.md` in
full, and the sections of `brief-ideas-common.md` it names. Their ground rules bind you.

- Your worktree: `C:\Users\Ryanp\Projects\wt-venues-codex`, branch `task/venues-codex`. The project is in
  `research/` inside it; dependencies are installed.
- Your new files go ONLY in: `research/scripts/venues-codex/`, `research/reports/venues-codex.md`, and (if you add
  library code with tests) `research/src/venues-codex/`. Modify no existing file.
- Your data folder: `C:\Users\Ryanp\Projects\research-ideas-data\codex-venues\`.

## Your area

Another agent is mapping the whole landscape of event-contract exchanges, apps and betting exchanges. The main
session is checking sports betting exchanges against Kalshi's sports markets. You cover two things where careful
arithmetic decides the answer:

1. **Markets that price the same event differently by construction.** Kalshi lists thousands of threshold
   contracts on things that also have deep derivatives markets. Seeds, to rank with your own additions:
   - Crypto options (for example Deribit's public API, unauthenticated): the risk-neutral probability that BTC or
     ETH finishes above a strike at an expiry, from a tight call spread or a fitted smile, against Kalshi's daily,
     weekly, monthly and yearly crypto threshold contracts. Mind the differences: settlement index and averaging
     window, expiry time (Deribit 08:00 UTC), discounting, and that a risk-neutral probability is a hedgeable
     price, not a forecast. Say what the hedge would actually be and what it would cost a US person (Deribit is
     not open to US persons; CME options are). If there is a persistent gap, is it bigger than Kalshi's fee plus
     the hedge's bid/ask?
   - Index and rates: Kalshi's S&P 500 / Nasdaq range and threshold contracts against SPX option prices, and its
     Fed decision contracts against fed funds futures, where you can get the option or futures prices from a
     public unauthenticated source. Earlier work in this project looked at lead-lag between Treasury futures and
     Kalshi around releases, not at level differences against option-implied probabilities.
   - "One-touch" barrier contracts (for example Kalshi "how low will BTC get this year") against the barrier
     probability implied by vanilla option prices (roughly twice the digital under driftless assumptions; state
     the approximation).
2. **Crypto-native and on-chain prediction venues** other than Polymarket: whatever exists today with real volume
   and a public API or readable chain data. For each: who can use it, what it lists that overlaps Kalshi, fees,
   and at least one live same-event price comparison with depth if you can read the book.

You choose what to test. Prefer the comparison with the most liquid contracts on both sides, and do the fee and
hedge arithmetic fully for at least one case.
