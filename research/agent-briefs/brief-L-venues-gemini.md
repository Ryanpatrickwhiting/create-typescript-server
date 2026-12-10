# Brief L (Gemini): map the landscape of other venues a US person can use

First read the shared brief `C:\Users\Ryanp\Projects\create-typescript-server\.holding\brief-venues-common.md` in
full, and the sections of `brief-ideas-common.md` it names. Their ground rules bind you.

- Your worktree: `C:\Users\Ryanp\Projects\wt-venues-gemini`, branch `task/venues-gemini`. The project is in
  `research/` inside it; dependencies are installed.
- Your new files go ONLY in: `research/scripts/venues-gemini/`, `research/reports/venues-gemini.md`, and (if you
  add library code with tests) `research/src/venues-gemini/`. Modify no existing file.
- Your data folder: `C:\Users\Ryanp\Projects\research-ideas-data\gemini-venues\`.

## Your area

Another agent is covering prices implied by options and futures, and crypto-native on-chain venues. The main
session is checking sports betting exchanges against Kalshi's sports markets. You cover the map itself, and the
regulated and app-based venues on it:

1. **Build the venue table from primary sources as of today.** Start from the regulator: the CFTC's list of
   designated contract markets and its recent event-contract filings show which exchanges may list event
   contracts for US persons. Then the brokers and apps that distribute them (which exchange does each app route
   to, so that two apps showing "different" prices are not counted as two venues), then anything else a US person
   can reach: play-money and reputation markets with real forecasting value, academic or exempt markets, and
   international venues (mark clearly which are closed to US persons).
2. **For each venue that is open to US persons and lists events that Kalshi or Polymarket US also list**: can the
   prices be read without an account? What are the fees, minimums, and position limits? How liquid is it (measure
   a spread and a size if you can read a book; otherwise cite volume)?
3. **Live tests** on the two or three most promising: the same event on that venue and on Kalshi at the same
   moment, both rule texts read, fees on both sides, and the after-cost verdict.
4. **Different things, not only different prices.** List event families that trade somewhere a US person can
   reach but NOT on Kalshi or Polymarket US, and say for each whether a public price reference exists that could
   make it mispriced (for example a liquid option market, a bookmaker line, an official statistic).

Do not spend the budget on venues that are clearly closed to US persons, beyond one table row each.
