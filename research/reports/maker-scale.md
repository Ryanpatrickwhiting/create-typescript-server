# Test S: Resting-Order Profitability Across Price Bands at Scale (Kalshi Zero-Maker-Fee Series)

## Final result on all 40 series (added by the main agent, 2026-12-09)

**FAIL.** The download of ranks 20 to 40 finished on 2026-12-09 at 04:24 UTC and the unchanged scorer was re-run on
the whole pre-declared sample. This section is the verdict that counts; everything below it, written by Gemini, is
the interim result on the first 20 series and is kept as written.

- **Coverage:** 40 of 40 series, 4,620 of 4,620 events (2,340 discovery, 2,280 confirmation), 27,611 markets
  (16,485 with no volume, 11 cut at the 20,000-trade cap), 5,040,621 trades, 350,437,646 contracts. 17,340 requests,
  no HTTP 429 or 5xx.
- **Discovery (events closing 2026-09-01 to 10-31):** 37 of 237 eligible cells were selected. Pooled, resting orders
  in them made +8.53c a contract (t 3.12; $1,932,269 on 22,644,215 contracts in 1,334 events).
- **Confirmation (2026-11-01 to 12-05), same 37 cells:** -0.304c a contract (SE 1.455c, **t -0.21**; -$84,743 on
  27,838,015 contracts in 1,397 events). 22 of 37 cells were positive.

| Pre-declared criterion | Threshold | Observed | Met? |
| --- | --- | --- | --- |
| Selected cells | at least 1 | 37 | Yes |
| Pooled confirmation mean | at least +1.0c | -0.304c | **No** |
| Pooled confirmation t, clustered by event | at least 2.5 | -0.21 | **No** |
| Selected cells positive | at least half | 22 of 37 | Yes |

- **Whole tape:** resting orders lost $275,462 in discovery and made $266,644 in confirmation, -$8,818 in all on
  350 million contracts. Before any queue or selection effect, resting in these series is a break-even activity.
- **Secondary cut, 1 to 5 cents, all series:** +1.16c (t 3.03) in discovery, +0.23c (t 0.38) in confirmation. The
  positive reading on the first 20 series (+0.71c) did not hold on all 40.
- **Secondary cut, print size, selected cells in confirmation:** -0.12c under 500 contracts, -0.47c at 500 or more.
- One selected cell (`KXMLBINNINGTOTAL`, 65 to 84 cents) had no events in the confirmation period.
- Leaving out the 11 capped markets (not pre-declared): +0.07c, t 0.05. Same verdict.

**My check of the full result.** Separate code over `markets.jsonl` gives the same 37 cells, 1,397 events,
27,838,015 contracts, -$84,743, -0.304c, t -0.21 and 22 positive cells. A fresh download of one market from the
newly covered series (`KXNCAAWBGAME-26DEC02MIAFLA-MIA`, 1,567 trades) matches the stored contracts and resting-side
result in all seven price bands.

**Not a result, a lead (exploratory).** Five selected cells were positive in both periods with t above 4 in
confirmation. Four are 1 to 5 cent cells with a few thousand dollars at stake across all resting orders and almost
no long-shot wins in the sample, so their t-statistics say little. The fifth is `KXDOTA2MAP` at 16 to 35 cents
(+16.6c then +16.8c). Looking at the esports map series across all bands, the side priced as the favourite was the
better side to hold in most cells: in `KXCS2MAP`, takers paying 85 to 94 cents gained 8.5c and 8.1c a contract in
the two periods (t about 7 both times). I picked this pattern out after seeing the data, and tape prices are
weighted to the moments when better-informed traders chose to trade. It is tested on fresh events, at quoted prices
rather than tape prices, as Test F in the pre-declaration.

## Interim verdict on the first 20 series (superseded by the section above)

**FAIL** against the pre-declared rule in [predeclared-2026-12-08-makers.md](predeclared-2026-12-08-makers.md).

In the discovery period (events closing 2026-09-01 to 2026-10-31 UTC), **21** `(series, taker-price band)` cells met all four selection criteria (`>= 20` events, `>= 5,000` contracts, contract-weighted maker mean `>= 1.0` cent, event-clustered `t >= 2.0`), with a pooled discovery maker mean of `+8.988c`/contract (`t = 2.99`, `$1,837,600` across `20,444,975` contracts in `818` events).

On the confirmation period (events closing 2026-11-01 to 2026-12-05 UTC), pooled across those 21 selected cells and clustered by `event_ticker`:

- **Pooled maker mean:** `-0.938c`/contract (`SE = 1.553c`, **`t = -0.60`**; `-$199,634` across `21,292,355` contracts in `849` events).
- **Individually positive cells:** `11 / 21` (`52.4%`).

| Pre-declared confirmation criterion | Threshold | Observed | Met? |
| --- | --- | --- | --- |
| Selected cells in discovery | `>= 1` | `21` | Yes |
| Pooled confirmation maker mean | `>= +1.000c` | `-0.938c` | **No** |
| Pooled confirmation event-clustered `t` | `>= 2.50` | `-0.60` | **No** |
| Share of selected cells individually positive | `>= 50.0%` | `52.4%` (`11/21`) | Yes |

The discovery winners did not persist out-of-sample. Across the full covered tape (`274,615,031` contracts in `2,373` events), aggregate resting-order gross P&L was `-$75,116` (`-0.228c`/contract, `t = -0.57` in discovery; `+0.222c`/contract, `t = 0.70` in confirmation).

Every number in this report is traceable to `C:\Users\Ryanp\Projects\research-ideas-data\maker-scale\score.json` (and `hand-check.json` for the fresh tape verification).

---

## Sample and Coverage

### Universe Ranking and Frozen Sample (`sample.json`)

From `GET /series?include_volume=true` (`17,559` total series), **`17,086`** series satisfied the pre-declared universe filter (`fee_type === "quadratic"` and `category !== "Crypto"`). Using a 36-slice settled-market sweep across 2026-10-09 to 2026-12-05 combined with all `fifteen_min` and `hourly` eligible series and the top 220 eligible series by lifetime volume, **830** candidate series were evaluated before fetching any trade tape: **363** were fully counted across live (`/markets`, `/events`) and historical (`/historical/markets`, cutoff `2026-10-09T00:00:00Z`) listings, and **467** were proved strictly below the 40th-ranked series threshold (`1,531` settled events in window) via a 1-request `/events?status=settled&limit=200` exact bound.

The Top 40 series (`totalEventsInWindow` from `13,487` down to `1,531`) and up to 60 lowest-SHA-1 events per series per period (`4,620` planned events, `27,611` planned binary settled markets) were written to `sample.json` before any trade tape was requested and were never modified thereafter.

### Trade Tape Coverage and HTTP Request Budget

Series were processed strictly in pre-ranked order (rank 1 onward), with events in ascending SHA-1 order (discovery then confirmation per series). The fetcher stopped cleanly at the budget cap (`8,950` cumulative requests, leaving headroom under the `9,000` limit for the fresh hand-check).

| Metric | Discovery | Confirmation | Total |
| --- | ---: | ---: | ---: |
| Series fully fetched (of 40 planned) | — | — | `19` (plus `1` partial: #20) |
| Events planned (top 40) | `2,340` | `2,280` | `4,620` |
| Complete events fetched | `1,200` | `1,173` | `2,373` (`0` partial events excluded) |
| Complete events with `>= 1` trade | `1,163` | `1,173` | `2,336` |
| Markets fetched (of `27,611` planned) | — | — | `3,426` |
| Zero-volume markets skipped (verified) | — | — | `139` |
| Markets with fetch errors | — | — | `0` |
| Truncated markets (`20,000`-trade cap) | `8` | `3` | `11` |
| Trades aggregated | `1,809,026` | `2,099,217` | `3,908,243` |
| Contracts aggregated | `151,961,682` | `122,653,349` | `274,615,031` |
| Aggregate maker P&L (USD) | `-$346,811` | `+$271,695` | `-$75,116` |

- **Total HTTP requests:** `8,955` total (`30` initial endpoint probes + `2,696` Phase 1 listing requests + `6,224` Phase 2 trade-tape requests + `5` fresh hand-check requests), strictly sequential at `>= 1,050` ms pacing, `0` HTTP 429 responses, `0` HTTP 5xx responses, `0` network errors.
- **Data directory size:** `65.34 MB` (`C:\Users\Ryanp\Projects\research-ideas-data\maker-scale`).

### Per-Series Coverage (Ranks 1–20 Covered; Ranks 21–40 Unreached at Budget)

| Rank | Series | Category | Window Events (D / C) | Fetched Events (D / C) | Markets Fetched | Truncated | Contracts | Maker Mean |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | `KXESOCCERGAME` | Sports | 438 / 13,049 | 60 / 60 | 360 / 360 | 0 | 229,571 | +1.60c |
| 2 | `KXITFMATCH` | Sports | 4,956 / 2,812 | 60 / 60 | 240 / 240 | 2 | 35,711,058 | +0.25c |
| 3 | `KXITFWMATCH` | Sports | 5,054 / 2,648 | 60 / 60 | 240 / 240 | 2 | 39,448,237 | +0.74c |
| 4 | `KXNATGAS15M` | Commodities | 4,361 / 2,480 | 60 / 60 | 120 / 120 | 0 | 2,862,829 | +0.91c |
| 5 | `KXWTI15M` | Commodities | 4,361 / 2,480 | 60 / 60 | 120 / 120 | 0 | 11,509,317 | +0.12c |
| 6 | `KXLIGAPROMATCH` | Sports | 2,428 / 4,090 | 60 / 60 | 240 / 240 | 0 | 651,295 | +2.43c |
| 7 | `KXGOLD15M` | Commodities | 4,291 / 2,216 | 60 / 60 | 120 / 120 | 0 | 49,570,075 | -0.15c |
| 8 | `KXCS2MAP` | Sports | 4,270 / 2,090 | 60 / 60 | 240 / 240 | 0 | 1,728,917 | -1.41c |
| 9 | `KXCOPPER15M` | Commodities | 4,132 / 2,216 | 60 / 60 | 120 / 120 | 0 | 2,095,286 | +0.31c |
| 10 | `KXSILVER15M` | Commodities | 4,132 / 2,216 | 60 / 60 | 120 / 120 | 0 | 8,314,904 | -0.02c |
| 11 | `KXEBASKETBALLGAME` | Sports | 2,180 / 3,198 | 60 / 60 | 240 / 240 | 0 | 1,002,748 | +0.76c |
| 12 | `KXPALLADIUM15M` | Commodities | 2,772 / 2,216 | 60 / 60 | 120 / 120 | 0 | 1,313,974 | +2.23c |
| 13 | `KXPLATINUM15M` | Commodities | 2,772 / 2,216 | 60 / 60 | 120 / 120 | 0 | 1,095,632 | +1.42c |
| 14 | `KXEURUSD15M` | Financials | 2,534 / 2,355 | 60 / 60 | 120 / 120 | 0 | 1,142,501 | +0.57c |
| 15 | `KXGBPUSD15M` | Financials | 2,534 / 2,355 | 60 / 60 | 120 / 120 | 0 | 1,331,991 | -1.22c |
| 16 | `KXUSDJPY15M` | Financials | 2,534 / 2,355 | 60 / 60 | 120 / 120 | 0 | 991,273 | +3.73c |
| 17 | `KXCS2GAME` | Sports | 2,700 / 1,364 | 60 / 60 | 240 / 240 | 0 | 10,510,095 | +2.10c |
| 18 | `KXAUDUSD15M` | Financials | 1,595 / 2,355 | 60 / 60 | 120 / 120 | 0 | 675,498 | -0.41c |
| 19 | `KXUSDCAD15M` | Financials | 1,595 / 2,355 | 60 / 60 | 120 / 120 | 0 | 775,937 | +0.19c |
| 20 | `KXATPCHALLENGERMATCH` | Sports | 2,328 / 1,512 | 60 / 33 | 186 / 240 | 7 | 103,653,894 | -0.70c |

Unreached at the 8,950-request cap (ranks 21–40): `KXMLBINNINGTOTAL` (3,732), `KXMLBINNINGWIN` (3,732), `KXBRENT15M` (3,191), `KXCS2TOTALMAPS` (3,170), `KXITFDOUBLES` (2,559), `KXITFWDOUBLES` (2,318), `KXTEMPMIAH` (2,268), `KXTEMPCHIHS` (2,042), `KXTEMPLAXHS` (2,039), `KXTEMPNYCHS` (2,011), `KXDOTA2MAP` (1,834), `KX10YRRATE15M` (1,754), `KX2YRRATE15M` (1,754), `KX30YRRATE15M` (1,754), `KX5YRRATE15M` (1,754), `KXEFOOTBALLGAME` (1,614), `KXNCAAWBGAME` (1,542), `KXWTIH` (1,539), `KXPALLADIUMH` (1,534), `KXATPSETWINNER` (1,531).

---

## Discovery Selected Cells and Confirmation Results

Out of `140` `(series, band)` cells with discovery trades (`134` meeting the `>= 20` events and `>= 5,000` contracts floor), **21** cells met the pre-declared discovery selection thresholds (`mean >= +1.0c` and event-clustered `t >= 2.0`). All 21 cells are shown below, ordered by discovery `t`, alongside their out-of-sample confirmation performance.

| Series | Band | Disc Ev | Disc Contracts | Disc Maker P&L | Disc Mean | Disc SE | Disc `t` | Conf Ev | Conf Contracts | Conf Maker P&L | Conf Mean | Conf SE | Conf `t` | Conf > 0? |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| `KXGOLD15M` | 1–5 | 59 | 3,772,740 | +$44,347 | +1.18c | 0.07c | 16.90 | 60 | 7,690,534 | +$20,827 | +0.27c | 0.80c | 0.34 | Yes |
| `KXEBASKETBALLGAME` | 1–5 | 36 | 14,893 | +$192 | +1.29c | 0.08c | 16.16 | 58 | 108,166 | +$693 | +0.64c | 0.96c | 0.66 | Yes |
| `KXITFWMATCH` | 1–5 | 60 | 1,653,160 | +$37,249 | +2.25c | 0.18c | 12.55 | 59 | 1,564,900 | -$8,445 | -0.54c | 2.69c | -0.20 | No |
| `KXEBASKETBALLGAME` | 6–15 | 32 | 8,105 | +$795 | +9.81c | 0.83c | 11.81 | 53 | 60,957 | +$2,795 | +4.59c | 3.02c | 1.52 | Yes |
| `KXPLATINUM15M` | 1–5 | 58 | 54,586 | +$1,245 | +2.28c | 0.20c | 11.64 | 60 | 73,098 | +$1,555 | +2.13c | 0.19c | 11.10 | Yes |
| `KXITFMATCH` | 1–5 | 59 | 1,898,519 | +$41,515 | +2.19c | 0.22c | 10.04 | 59 | 2,416,933 | +$30,206 | +1.25c | 0.87c | 1.44 | Yes |
| `KXPLATINUM15M` | 6–15 | 56 | 31,598 | +$2,636 | +8.34c | 0.95c | 8.77 | 60 | 53,158 | -$734 | -1.38c | 4.82c | -0.29 | No |
| `KXEURUSD15M` | 1–5 | 53 | 36,548 | +$919 | +2.51c | 0.37c | 6.72 | 60 | 68,873 | +$186 | +0.27c | 1.56c | 0.17 | Yes |
| `KXCS2MAP` | 6–15 | 34 | 32,371 | +$3,321 | +10.26c | 1.60c | 6.43 | 48 | 45,683 | +$1,703 | +3.73c | 3.72c | 1.00 | Yes |
| `KXSILVER15M` | 1–5 | 60 | 554,249 | +$6,826 | +1.23c | 0.21c | 5.99 | 60 | 1,306,536 | +$10,232 | +0.78c | 0.34c | 2.32 | Yes |
| `KXUSDCAD15M` | 1–5 | 51 | 16,417 | +$394 | +2.40c | 0.43c | 5.65 | 60 | 61,155 | -$199 | -0.33c | 1.38c | -0.24 | No |
| `KXCS2MAP` | 16–35 | 41 | 98,536 | +$17,902 | +18.17c | 4.51c | 4.03 | 51 | 200,053 | -$21,787 | -10.89c | 13.17c | -0.83 | No |
| `KXGBPUSD15M` | 6–15 | 56 | 29,935 | +$2,065 | +6.90c | 2.13c | 3.24 | 60 | 75,103 | -$5 | -0.01c | 4.13c | -0.00 | No |
| `KXITFWMATCH` | 6–15 | 60 | 2,243,601 | +$144,196 | +6.43c | 2.04c | 3.15 | 59 | 2,147,189 | -$53,362 | -2.49c | 8.27c | -0.30 | No |
| `KXLIGAPROMATCH` | 6–15 | 38 | 14,128 | +$1,071 | +7.58c | 2.77c | 2.74 | 46 | 32,771 | +$390 | +1.19c | 7.02c | 0.17 | Yes |
| `KXGBPUSD15M` | 1–5 | 57 | 37,142 | +$768 | +2.07c | 0.83c | 2.50 | 59 | 58,395 | -$863 | -1.48c | 2.12c | -0.70 | No |
| `KXPALLADIUM15M` | 85–94 | 60 | 59,118 | +$12,047 | +20.38c | 8.18c | 2.49 | 60 | 66,070 | +$544 | +0.82c | 4.07c | 0.20 | Yes |
| `KXCS2GAME` | 6–15 | 51 | 280,242 | +$19,069 | +6.80c | 2.92c | 2.33 | 60 | 234,718 | -$4,927 | -2.10c | 9.12c | -0.23 | No |
| `KXITFMATCH` | 16–35 | 56 | 2,991,191 | +$395,425 | +13.22c | 5.85c | 2.26 | 56 | 3,097,962 | -$150,470 | -4.86c | 6.88c | -0.71 | No |
| `KXNATGAS15M` | 16–35 | 60 | 131,902 | +$10,178 | +7.72c | 3.61c | 2.14 | 60 | 284,991 | +$5,105 | +1.79c | 5.08c | 0.35 | Yes |
| `KXATPCHALLENGERMATCH` | 85–94 | 59 | 6,485,995 | +$1,095,440 | +16.89c | 8.16c | 2.07 | 33 | 1,645,109 | -$33,080 | -2.01c | 5.96c | -0.34 | No |
| **Pooled (21 selected)** | — | **818** | **20,444,975** | **+$1,837,600** | **+8.988c** | **3.010c** | **2.99** | **849** | **21,292,355** | **-$199,634** | **-0.938c** | **1.553c** | **-0.60** | **11/21** |

Notice why discovery `t`-statistics looked huge in several `1–5c` cells (`KXGOLD15M` `t = 16.90`, `KXEBASKETBALLGAME` `t = 16.16`, `KXITFWMATCH` `t = 12.55`): in a 60-event sample, an outcome with a 1–2% true upset rate frequently has zero upsets during discovery, which makes both the sample mean high and the sample standard error artificially tiny. Once confirmation includes even a single upset (at `-95c` to `-99c` per contract), the confirmation SE explodes 10× and the mean collapses (`+1.18c` to `+0.27c` in `KXGOLD15M`; `+2.25c` to `-0.54c` in `KXITFWMATCH`). Similarly, large `16–35c` and `85–94c` discovery winners (`KXITFMATCH` 16–35, `KXITFWMATCH` 6–15, `KXATPCHALLENGERMATCH` 85–94) reversed sharply in confirmation.

**Post hoc sensitivity (excluding truncated markets):** Dropping the 3 truncated confirmation markets from the pooled selected-cell confirmation calculation yields `848` events, `20,668,879` contracts, maker P&L `-$96,731`, mean `-0.468c` (`SE = 1.534c`, `t = -0.31`) — still negative and still a clear FAIL.

---

## Pre-Declared Secondary Cuts

### Secondary Cut 1: All Series Pooled at `1–5` and `6–15` Cents per Period

| Period | Band | Events | Contracts | Maker P&L | Maker Mean | Cluster SE | `t` | Avg Taker Price | Taker Win Rate |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Discovery | **1–5** | 1,047 | 15,181,979 | +$168,404 | **+1.109c** | 0.421c | **2.63** | 1.94c | 0.83% |
| Discovery | **6–15** | 1,031 | 14,296,119 | -$1,135,851 | **-7.945c** | 6.223c | **-1.28** | 10.49c | 18.44% |
| Confirmation | **1–5** | 1,142 | 17,813,424 | +$127,130 | **+0.714c** | 0.444c | **1.61** | 1.69c | 0.98% |
| Confirmation | **6–15** | 1,123 | 10,092,224 | +$140,594 | **+1.393c** | 2.366c | **0.59** | 10.22c | 8.83% |

In the extreme `1–5c` longshot band, resting orders were mildly positive in both periods (`+1.109c`, `t = 2.63` in discovery; `+0.714c`, `t = 1.61` in confirmation), but confirmation fell below `1.0c` and was not statistically significant at `t >= 2.5`. The `6–15c` band was noisy and signed oppositely across the two periods (`-7.945c` in discovery vs `+1.393c` in confirmation).

**Full 7-band pooled context (post hoc beyond the 1–5 and 6–15 pre-declared cuts):**

| Band | Disc Contracts | Disc Mean | Disc `t` | Conf Contracts | Conf Mean | Conf `t` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1–5 | 15,181,979 | +1.109c | 2.63 | 17,813,424 | +0.714c | 1.61 |
| 6–15 | 14,296,119 | -7.945c | -1.28 | 10,092,224 | +1.393c | 0.59 |
| 16–35 | 27,326,887 | -4.073c | -1.18 | 19,251,907 | +5.213c | 2.28 |
| 36–64 | 41,701,344 | -0.759c | -0.68 | 34,383,779 | +0.327c | 0.47 |
| 65–84 | 24,044,677 | +3.733c | 0.97 | 17,224,013 | -6.595c | -2.52 |
| 85–94 | 13,503,991 | +7.470c | 1.61 | 8,618,813 | +0.600c | 0.23 |
| 95–99 | 15,906,686 | +0.905c | 0.73 | 15,269,190 | -0.183c | -0.39 |
| **All bands** | **151,961,682** | **-0.228c** | **-0.57** | **122,653,349** | **+0.222c** | **0.70** |

### Secondary Cut 2: Large Trades (`>= 500` Contracts) vs Smaller Trades (`< 500` Contracts)

Large taker prints reach resting orders deeper in the queue, where a newcomer without queue priority is most likely to be filled.

| Period | Slice | `< 500` Contracts | `< 500` Mean | `< 500` `t` | `>= 500` Contracts | `>= 500` Mean | `>= 500` `t` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Discovery | All bands | 70,122,221 | +0.133c | 0.57 | 81,839,460 | -0.538c | -0.81 |
| Discovery | Band 1–5 | 6,214,249 | +1.266c | 3.72 | 8,967,730 | +1.001c | 2.05 |
| Discovery | Band 6–15 | 6,782,776 | -4.327c | -1.03 | 7,513,343 | -11.212c | -1.40 |
| Discovery | Selected cells | 9,303,308 | +7.640c | 3.69 | 11,141,667 | +10.114c | 2.60 |
| Confirmation | All bands | 69,175,894 | +0.305c | 1.34 | 53,477,455 | +0.113c | 0.19 |
| Confirmation | Band 1–5 | 8,474,348 | +0.735c | 1.27 | 9,339,076 | +0.695c | 1.97 |
| Confirmation | Band 6–15 | 6,392,746 | +1.486c | 0.74 | 3,699,478 | +1.232c | 0.38 |
| Confirmation | Selected cells | 10,375,654 | -0.552c | -0.37 | 10,916,702 | -1.304c | -0.78 |

In every confirmation slice (all bands, `1–5`, `6–15`, and selected cells), resting orders hit by `>= 500`-contract taker trades performed worse than resting orders hit by `< 500`-contract trades — consistent with higher adverse selection on large sweeps that reach the back of the queue.

---

## Independent Hand-Check from Fresh Tapes

To verify end-to-end correctness of trade fetching, settlement sign, band assignment, size splitting, and clustered statistics, selected cell **`KXSILVER15M | 1–5`** was audited by freshly fetching both market metadata and complete trade tapes for two of its markets — one pre-cutoff discovery market (`/historical/markets` + `/historical/trades`) and one post-cutoff confirmation market (`/markets` + `/markets/trades`) — using a standalone script (`5` HTTP requests, stored in `hand-check.json`):

1. **`KXSILVER15M-26SEP150130-30`** (Discovery, pre-cutoff, `result = "no"`):
   - Fresh tape: `908` unique trades, `35,694.57` total contracts, `+$1,316.37758` total maker P&L.
   - Band `1–5`: `130` small trades (`7,850.21` contracts, `+$172.40186`), `0` large trades.
   - Difference vs `markets.jsonl`: **`0`** on result, trades, total contracts, total P&L, band `1–5` small/large contracts, and band `1–5` P&L.
2. **`KXSILVER15M-26NOV231315-15`** (Confirmation, post-cutoff, `result = "yes"`):
   - Fresh tape: `1,547` unique trades, `64,927.02` total contracts, `-$724.27929` total maker P&L.
   - Band `1–5`: `263` small trades (`14,875.14` contracts, `+$213.84451`) and `5` large trades (`5,841.13` contracts, `+$8.54427`), total `20,716.27` contracts, `+$222.38878`.
   - Difference vs `markets.jsonl`: **`0`** on every field.
3. **Cell-level recomputation (`KXSILVER15M | 1–5`):**
   - Discovery: `60` events, `554,248.70` contracts, `+$6,826.33`, mean `+1.2316c`, `SE = 0.2057c`, `t = 5.9887` — exact match to `score.json`.
   - Confirmation: `60` events, `1,306,535.92` contracts, `+$10,232.38`, mean `+0.7832c`, `SE = 0.3372c`, `t = 2.3225` — exact match to `score.json`.

---

## Limitations

1. **Queue position is invisible in the trade tape:** Even where aggregate resting orders earn a positive mean (e.g., `+0.71c` in `1–5c` during confirmation), the tape records all resting fills together and does not distinguish front-of-queue market makers from a newcomer joining the back of the queue. As Secondary Cut 2 shows, large sweeps (`>= 500` contracts) earn less than small prints across every confirmation cut.
2. **Budget stop at series #20 of 40:** The 9,000-request cap was reached after `19` complete series and `33/60` confirmation events of rank #20 (`KXATPCHALLENGERMATCH`). Ranks 21–40 (including MLB inning markets, hourly weather series `KXTEMPMIAH`/`KXTEMPCHIHS`/`KXTEMPLAXHS`/`KXTEMPNYCHS`, and hourly commodities `KXWTIH`/`KXPALLADIUMH`) were not fetched. The sample was not shrunk by choice: processing proceeded strictly in pre-ranked order and SHA-1 hash order until the budget cap.
3. **20,000-trade truncation:** `11` of `3,426` fetched markets (`8` discovery, `3` confirmation — all in tennis: `KXITFMATCH` 2, `KXITFWMATCH` 2, `KXATPCHALLENGERMATCH` 7) hit the pre-declared `20,000`-trade cap (newest first), omitting their earliest trades. Post-hoc exclusion of the 3 truncated confirmation markets leaves the confirmation verdict unchanged (`-0.468c`, `t = -0.31`, FAIL).
4. **Sub-cent (`deci_cent` / `tapered_deci_cent`) prices:** Kalshi 15-minute commodity/FX markets trade in `0.001` increments near the tails. Across the dataset, `9,703,583` contracts traded below `1.0c` (`0.001–0.009`) and `7,127,186` traded above `99.0c` (`0.991–0.999`). Using symmetric half-cent band boundaries (`< 0.055`, `< 0.155`, `< 0.355`, `< 0.645`, `< 0.845`, `< 0.945`, `< 1.0`), these were retained inside `1–5` and `95–99` respectively rather than dropped; `0` trades were dropped as invalid.
5. **Zero-volume fast path:** After verifying on the first 5 zero-volume markets (`volume_fp === 0`) that `/trades` returned `0` trades, the remaining `139` zero-volume markets were recorded as `0` trades without spending a `/trades` request.
6. **Candidate series discovery:** Counting all `17,086` eligible series individually would exceed the 9,000-request cap. Candidate selection combined all `fifteen_min` and `hourly` series, a 36-slice settled-market sweep across 2026-10-09 to 2026-12-05, and the top 220 eligible series by lifetime volume (`830` candidates total, `40th` threshold = `1,531` events). A series active only in September–early October with low lifetime volume (outside the top 220) and `> 1,531` events in 38 days could in theory be missed, though `1,531` events in 38 days (`> 40` events/day) is unlikely without high volume or `fifteen_min`/`hourly` frequency.

---

## Commands to Reproduce

Run from `C:\Users\Ryanp\Projects\create-typescript-server\research`:

```powershell
# 1. Run unit tests for Test S rules
node --import tsx --test src/makerscale/*.test.ts

# 2. Phase 1: list eligible series, rank top 40, and freeze sample.json (before any tape)
node --import tsx scripts/maker-scale/fetch.ts --data-dir C:/Users/Ryanp/Projects/research-ideas-data/maker-scale --sample-only --max-requests 8950 --prior-requests 30

# 3. Phase 2: resumable trade-tape fetch and per-market aggregation up to budget cap
node --import tsx scripts/maker-scale/fetch.ts --data-dir C:/Users/Ryanp/Projects/research-ideas-data/maker-scale --max-requests 8950 --prior-requests 30

# 4. Score frozen sample and aggregated markets -> writes score.json
node --import tsx scripts/maker-scale/score.ts C:\Users\Ryanp\Projects\research-ideas-data\maker-scale
```

---

## Check by the main agent (2026-12-09)

- `npm run typecheck` passes and the 9 unit tests in `src/makerscale/` pass. The rules file matches the
  pre-declaration (universe, bands, the 60-event cap by SHA-1, the 20,000-trade cap, selection and pass thresholds).
- I recomputed the verdict from `markets.jsonl` with separate code: 21 selected cells; pooled confirmation 849
  events, 21,292,355 contracts, −$199,634, −0.938c, t −0.60; 11 of 21 cells positive. Identical to the report.
- I re-downloaded the tape of a market of my choosing (`KXITFMATCH-26DEC02ORLROD-ROD`, 2,464 trades): contracts and
  resting-side result match the stored figures in all seven price bands.
- *(Superseded: the full 40-series result is at the top of this report.)* **The verdict covers 20 of the 40 pre-declared series.** The 9,000-request cap was mine, and the sample needed
  more. The fetch for ranks 20 to 40 was resumed on 2026-12-09 about 02:00 UTC with the same script and sample
  file; the test will be re-scored on all 40 when it finishes, and that is the verdict that counts. On the covered
  half the result is a clear fail, and nothing in it suggests the other half would reverse it.
- One reading to note: resting orders in the 1–5 cent band were positive in both periods (+1.11c and +0.71c per
  contract), as in the earlier long-shot studies, but the confirmation figure is below the 1.0c bar with t 1.61,
  and prints of 500 contracts or more, the ones that reach the back of the queue, earn less than small ones.
