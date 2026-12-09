# Futures-linked angles: what could be established on 2026-12-09

## Result

Partial. The study was given to Codex, which stopped after seven minutes and 39 logged steps when it reached its
usage limit (it resets on December 10 at 11:18 local time). It wrote no report. I followed up the one concrete
thread in what it had saved, and that thread is closed for now:

- **Kalshi's short-dated commodity, FX and rate contracts do not settle on a futures price.** The series records
  name a Pyth index feed as the settlement source for all twelve series checked (gold, silver, copper, WTI, Brent,
  natural gas, palladium, EUR/USD and the 10-year yield, at 15-minute, hourly and daily horizons). A 15-minute gold
  market asks whether the one-minute close of the feed at the end of the window is at least the one-minute close at
  its start.
- **That feed's prices are not freely public.** The feed list is public and shows the settlement feeds
  (`Metal.Index.1OZGOLD/USD`, `Commodities.Index.PYTHOIL/USD`) on a 50 to 200 millisecond channel. Requests for a
  price, latest or at a past timestamp, returned HTTP 401 "unauthorized" on both public hosts, and the minute-history
  endpoint returned 404 for every symbol tried, including bitcoin.
- **So a lag test against the true underlying cannot be run from public data.** A free proxy exists (delayed
  one-minute futures bars), but the members quoting these markets see the real feed several times a second. The two
  markets I looked at traded 363,000 and 132,000 contracts in their 15 minutes at a one-cent spread. A test built on
  slower data than the quoters have would be the esports test again, and that lost 3.8 cents a contract.
- **Evidence already in hand points the same way.** Test S covered these series from the resting side: break-even
  on 350 million contracts, which means takers as a group lost their fees. An earlier calibration survey found 0 of
  250 series-by-price cells beating fees.

No outcome was computed in this study and no trade is suggested.

## What was not done

- Fair value of the daily and weekly index, gold, oil and rate contracts from public options or realized
  volatility, compared with quoted prices at fixed times.
- Traditional futures on their own for a small account (bitcoin basis, calendar spreads, micro against full-size
  contracts, the VIX roll, settlement-window effects). Codex had fetched public sources for this (exchange fee and
  margin pages, a central-bank paper on the bitcoin basis, product pages) but had not written anything.
- CME's own event contracts and ForecastEx's against their underlyings.

These go to the next agent run.

## What I checked myself

| Check | Observed |
|---|---|
| Series records (`/series/<ticker>`, saved by Codex) | Settlement source "Pyth" with a feed link for each of the twelve series; fee type quadratic, multiplier 1 |
| Market record `KXGOLD15M-26DEC011845-45` (already in the Test S sample) | One market per event; rule text compares two one-minute Pyth closes 15 minutes apart; 363,169 contracts; one-cent spread in every minute |
| Market record `KXWTI15M-26DEC011515-15` (already in the Test S sample) | Same structure on the PYTHOIL feed; 132,468 contracts |
| `hermes.pyth.network/v2/price_feeds?query=gold` and `?query=oil` | Lists the settlement feeds and their channels |
| `hermes.pyth.network/v2/updates/price/<time>` and `/latest`, `benchmarks.pyth.network/v1/updates/price/<time>` | HTTP 401 "unauthorized" |
| `benchmarks.pyth.network/v1/shims/tradingview/history` | HTTP 404 for gold index, spot gold and bitcoin |

Codex's partial probe scripts are in `scripts/futures-angles/`; the pages it saved (exchange fee schedules, product
pages, a Treasury yield file, about 12 MB) are outside the repository in `research-ideas-data/futures-angles`.
