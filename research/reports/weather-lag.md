# Weather-station readings against Kalshi's daily temperature markets (2026-12-08)

## Result

The test failed. Kalshi's daily high-temperature markets do not lag the public hourly weather reports. They are
hours ahead of them.

- **No cheap winners.** In 1,429 markets that an hourly report had already decided, the winning side was never
  bought below 95 cents after the report, except in one market.
- **That one market was a loss.** In Louisville on Nov 23 the station's own reports said the day's high was at
  least 55°F, the official figure came in at 53°F, and the rule's side lost $3,186 on 13,388 contracts.
- **The market leads the report.** In the 104 city-days checked for timing, the last market to be decided had
  reached 95 cents a median of 4.4 hours before the hourly report that decided it.
- **Nothing here reaches the alert thresholds**, and no trade is suggested.

The rules, thresholds and pass rule were committed (`af4d369`) before any event, settlement or trade tape for the
sample was requested. They are in [rules.ts](../src/weather/rules.ts). A background agent wrote the rules and
scripts and downloaded half the tapes before the machine shut down; the rest of the run and every figure below were
produced and checked afterwards from the same committed rules.

## What was tested

Each city has a daily event with six markets: one "below", four two-degree ranges and one "above". The markets
settle on the maximum temperature at a named station "according to The Weather Company", which relays the official
daily climate report. A day's high can only rise, so a reading already above a threshold decides some markets
early: "above 61°" is a certain yes once the station reads 62°, and "54° to 55°" is a certain no once it reads 56°.

The signal is the first routine hourly or special station report whose temperature is at least one degree
Fahrenheit past the deciding value, counted as public 10 minutes after the time stamped in the report. The test then
looks for trades, from 5 minutes after that, in which someone bought the decided side below 95 cents.

To pass, the test needed at least 100 city-days with a signal, the decided side wrong in at most 1% of markets, at
least 100 contracts a day available below 95 cents, at least 2 cents of profit per contract after fees with a
day-clustered t statistic of 2.5, and a profit in both halves of the sample.

## Sample

| | Count |
|---|---|
| Cities (series with a named station) | 24 |
| Dates, Oct 25 to Dec 5 | 42 |
| City-days | 1,007 |
| Markets | 6,042 |
| Station reports read | 29,136 |
| Markets with a signal at the one-degree margin | 1,429 on 775 city-days |
| Trade tapes downloaded | 1,895 |

## Numbers

At the one-degree margin (primary):

| | Value |
|---|---|
| Decided side wrong | 1 of 1,429 markets (0.07%) |
| Markets with a trade before the signal | 1,007 |
| Median price of the decided side at that last trade | 99c |
| Markets where that last trade was below 95c | 1 |
| Markets with a buy of the decided side below 95c, 5 minutes or more after the signal | 1 |
| Contracts in those buys | 13,388, at an average 22.6c |
| Profit after fees | −$3,186 |

The figures are identical at delays of 1 and 15 minutes, because the only such trades came 15 hours after the
signal.

Other margins (secondary):

| Margin | Signal markets | Wrong | Markets with a buy below 95c after the signal | Profit |
|---|---|---|---|---|
| 0°F | 1,893 | 1 | 1 (the same market) | −$3,186 |
| 1°F (primary) | 1,429 | 1 | 1 | −$3,186 |
| 2°F | 1,007 | 0 | 0 | $0 |

Counting trades on either side of the book at the 0°F margin adds two or three markets and $10 to $18 of profit
where the rule was right.

The verdict fails on profit per contract (−23.8 cents), the t statistic (−1.0) and profit by half ($0 and
−$3,186).

## How far ahead the market is

This part was not in the pre-declared rules; it describes the data. For Dec 1 to Dec 5, the whole tape of the last
market decided in each city-day was downloaded (104 city-days).

- In all 104, the decided side had reached 95 cents before the time stamped in the deciding report.
- The median lead was 263 minutes. It was at least 30 minutes in 103 and at least an hour in 93.
- 25 of the 104 never traded below 95 cents on the decided side at all.

The hourly report is not what moves these markets. Forecasts and faster station data get there first: the National
Weather Service's own public feed carries readings every 5 minutes for some of these stations.

## The Louisville case

On Nov 23 the Louisville station reported 59°F at 12:18 a.m. and 55°F at 1:17 a.m. local time, then cooled all day.
By those reports the high was at least 55°F, and the "52° to 53°" contract traded at 1 cent for most of the day.
The official daily climate report gives the high as 53°F at 12:12 a.m., and the market settled on 53°F. At
21:28 UTC (4:28 p.m. local) 563 contracts still changed hands at 1 cent. By 21:33:03 the price was 78 cents, and it
reached 97 cents that evening.

The station's reports and the official record disagreed, and the official record is what pays. A rule built on
station reports took the wrong side here, and one such day cost more than every other day could have earned.

## Checks

- A second script that does not use the scoring function found the same picture: after the signal, the lowest
  price of the decided side was 99 cents or more in 1,211 markets, 95 to 96 cents in 2, and below 90 cents only in
  the Louisville market. The other 217 had no trade after the signal.
- The strike rules were checked against settlements: the stated yes/no rule matches the settled value in all 6,036
  two-outcome markets.
- The weather archive was compared with the National Weather Service's own feed for three station-days: of 82
  reports present in both, the temperature matched in 81.
- One signal was recomputed by hand from the raw station file (Chicago, Oct 25: 70.0°F at 17:53 UTC is not enough,
  73°F at 18:53 UTC is).
- The highest hourly reading was compared with the settled value on 1,006 city-days: equal on 470, one degree
  below the settled value on 457, two degrees below on 67, three or more below on 11, and above it on 1
  (Louisville). The official high is usually a little above the hourly readings, which is why the margin exists.
- All 1,895 tapes parse. One cache file damaged by the shutdown was downloaded again. No request failed or was
  rate-limited.

## What this does and does not show

- Trade tapes show what traded, not what was resting. A resting offer below 95 cents that nobody took would not
  appear, although takers leaving free money untouched for long is unlikely in markets this active.
- The 10-minute publication allowance is an assumption; the archive keeps each report's own time, not the time it
  reached readers.
- Only the "already decided" case was tested. Whether the market misprices the high before it is decided, against
  forecasts, was not.
- Only the 24 US high-temperature series with a named station were covered, not low-temperature, rain or snow
  markets.
- The sample is six weeks in autumn. Summer afternoons with late highs may behave differently.

## How to reproduce

```
node scripts/weather-lag/probe-series.mjs ../../research-ideas-data/weather-lag
node scripts/weather-lag/fetch-events.mjs ../../research-ideas-data/weather-lag 2026-10-25 2026-12-05
node scripts/weather-lag/fetch-obs.mjs ../../research-ideas-data/weather-lag 2026-10-25 2026-12-05
node --import tsx scripts/weather-lag/tapes.ts ../../research-ideas-data/weather-lag
node --import tsx scripts/weather-lag/score.ts ../../research-ideas-data/weather-lag
node --import tsx scripts/weather-lag/lead.ts ../../research-ideas-data/weather-lag 2026-12-01 2026-12-05
```

## Sources

- Kalshi public API: series and event listings for the `KXHIGH*` series, `/markets/trades`, `/historical/trades`
- [Iowa Environmental Mesonet ASOS archive](https://mesonet.agron.iastate.edu/request/download.phtml) (routine and
  special station reports) and its archive of National Weather Service daily climate reports
- [National Weather Service API](https://api.weather.gov), station observations
