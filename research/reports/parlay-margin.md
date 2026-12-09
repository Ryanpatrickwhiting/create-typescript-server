# Test P — the seller of YES on Kalshi combinations

**FAIL.** Sellers collected $5,425,984.14 in scored YES premium. Settlement payouts exceeded premium by $68,925.07 before fees. The declared taker fee brought the net result to **−$296,563.60**, or **-5.47% of premium**. Both halves lost money.

| Pre-declared criterion | Threshold | Observed | Met |
|---|---|---|---|
| Unfinalized share of in-scope premium | ≤ 2.00% | 0.00% | Yes |
| UTC days with scored trades | ≥ 45 | 57 | Yes |
| Pooled net margin | ≥ 2.00% | -5.47% | No |
| Day-clustered t-statistic | ≥ 2.5 | -1.616 | No |
| Days with positive net result | ≥ 60.00% | 26 of 57 (45.61%) | No |
| Oct 10–Nov 6 net margin | > 0% | -4.29% | No |
| Nov 7–Dec 5 net margin | > 0% | -6.31% | No |

The decision uses the thresholds declared before collection. Dollar tables show US dollars to cents. The scorer uses unrounded fees and retains full precision in its output. [Pre-declaration, Test P](predeclared-2026-12-08-makers.md#test-p-is-there-a-margin-in-being-short-kalshis-combination-parlay-markets-declared-2026-12-09) · [Full score and daily totals](../../../research-ideas-data/parlay-test/score.json)

## Which trades entered the test

All 228 of 228 windows reached the end of their cursors. The tape returned 939,751 rows across all products. The half-open time filter excluded 0 rows. The KXMVE roster contained 166,124 unique trade IDs and 0 duplicates. Every one of the 139,060 distinct KXMVE tickers matched a market record.

| Population | Trades | Contracts | Distinct markets | YES premium |
|---|---|---|---|---|
| All sampled KXMVE trades | 166,124 | 142,664,819.05 | 139,060 | $5,472,819.64 |
| In scope | 163,749 | 139,136,967.18 | 137,276 | $5,425,984.14 |
| Out of scope | 2,375 | 3,527,851.87 | 1,784 | $46,835.50 |
| Schedule unknown | 0 | 0.00 | 0 | $0.00 |
| In scope, unfinalized | 0 | 0.00 | 0 | $0.00 |
| In scope, finalized without a cash value | 0 | 0.00 | 0 | $0.00 |
| Scored | 163,749 | 139,136,967.18 | 137,276 | $5,425,984.14 |

Scope uses scheduled expiration strictly before 2026-12-07T00:00:00Z. All 139,060 records supplied `expected_expiration_time`. If absent, the rule uses the latest available scheduled expiration or close. An early loss can close a long-dated combination while the winning paths remain open. Selecting on actual close would favor the seller. Only `status=finalized` and a numeric YES settlement qualified a trade for scoring. [Frozen rules](../src/parlay/rules.ts) · [Feasibility study and main-agent check](parlay-feasibility.md)

## Pooled result and both halves

| UTC period | Scored days | Positive days | YES premium | Payout | Fees | Seller net | Net / premium | t |
|---|---|---|---|---|---|---|---|---|
| Full sample | 57 | 26/57 | $5,425,984.14 | $5,494,909.21 | $227,638.53 | −$296,563.60 | -5.47% | -1.616 |
| Oct 10–Nov 6 | 28 | 12/28 | $2,273,064.59 | $2,272,880.07 | $97,802.13 | −$97,617.60 | -4.29% | -0.878 |
| Nov 7–Dec 5 | 29 | 14/29 | $3,152,919.55 | $3,222,029.15 | $129,836.40 | −$198,946.00 | -6.31% | -1.356 |

For quantity q, YES price p and YES cash settlement v, premium is q × p, payout is q × v and seller net is q × [p − v − 0.07 × p × (1 − p)]. Every print contributes the YES seller’s position. The split by resting or taking side appears below.

The pooled ratio R equals total net divided by total premium. For each scored UTC day i, the residual is netᵢ − R × premiumᵢ. With n scored days, the standard error is √[n/(n−1) × Σ residualᵢ²] divided by total premium. It was 3.38% of premium, giving t = R / SE = -1.616. For the positive-day rule the denominator is all 57 scheduled days. A day with no scored trades would count as nonpositive. Every day here had scored trades. [Full score and daily totals](../../../research-ideas-data/parlay-test/score.json)

## Fee sensitivity

| Fee per contract | Fees | Seller net | Net / premium | Positive days | t |
|---|---|---|---|---|---|
| 0.07 × p × (1 − p) | $227,638.53 | −$296,563.60 | -5.47% | 26/57 | -1.616 |
| 0.035 × p × (1 − p) | $113,819.26 | −$182,744.34 | -3.37% | 29/57 | -0.997 |
| Before fees | $0.00 | −$68,925.07 | -1.27% | 30/57 | -0.376 |

## Execution side, collection and allowed misses

The tape’s `taker_outcome_side` gives the taking exposure, with `taker_side` as a legacy fallback. A YES taker leaves the seller of YES resting. A NO taker holds the selling exposure. These are execution roles. The tape omits RFQ participant identities. Each descriptive row below uses the primary fee.

| YES seller | Trades | Contracts | YES premium | Payout | Fees | Seller net | Net / premium |
|---|---|---|---|---|---|---|---|
| resting | 140,310 | 125,274,706.68 | $3,848,131.41 | $3,844,236.06 | $186,040.44 | −$182,145.09 | -4.73% |
| taking | 23,439 | 13,862,260.50 | $1,577,852.73 | $1,650,673.15 | $41,598.09 | −$114,418.51 | -7.25% |

| Collection | Trades | Contracts | YES premium | Payout | Fees | Seller net | Net / premium |
|---|---|---|---|---|---|---|---|
| KXMVECROSSCATEGORY-1MISS-R | 9 | 384.27 | $113.48 | $215.78 | $4.68 | −$106.98 | -94.27% |
| KXMVECROSSCATEGORY-R | 163,740 | 139,136,582.91 | $5,425,870.66 | $5,494,693.43 | $227,633.85 | −$296,456.62 | -5.46% |

| Market rule | Trades | Contracts | YES premium | Payout | Fees | Seller net | Net / premium |
|---|---|---|---|---|---|---|---|
| standard | 163,740 | 139,136,582.91 | $5,425,870.66 | $5,494,693.43 | $227,633.85 | −$296,456.62 | -5.46% |
| miss-tolerant | 9 | 384.27 | $113.48 | $215.78 | $4.68 | −$106.98 | -94.27% |

The market’s explicit `allowed_leg_misses` distinguishes standard from miss-tolerant combinations. The leg-count table at the end includes every observed count and uses the length of `mve_selected_legs`.

## YES price and day of week

| YES price | Trades | Contracts | YES premium | Payout | Fees | Seller net | Net / premium |
|---|---|---|---|---|---|---|---|
| <2c | 57,756 | 109,839,606.71 | $357,171.17 | $309,515.33 | $24,791.23 | $22,864.61 | 6.40% |
| 2 to <5c | 22,982 | 10,072,074.01 | $316,131.11 | $246,082.99 | $21,382.90 | $48,665.23 | 15.39% |
| 5 to <15c | 33,079 | 9,313,190.52 | $820,157.66 | $848,744.41 | $51,831.25 | −$80,418.00 | -9.81% |
| 15 to 50c | 38,487 | 7,405,207.98 | $2,101,355.05 | $2,152,000.87 | $100,252.77 | −$150,898.59 | -7.18% |
| >50c | 11,445 | 2,506,887.96 | $1,831,169.15 | $1,938,565.61 | $29,380.39 | −$136,776.85 | -7.47% |

Exact prices of 2¢, 5¢ and 15¢ enter the interval beginning at that price. Exactly 50¢ stays in the 15–50¢ interval. Weekend means Saturday or Sunday UTC.

| Trade day | Trades | Contracts | YES premium | Payout | Fees | Seller net | Net / premium |
|---|---|---|---|---|---|---|---|
| weekend | 67,307 | 58,529,038.25 | $2,282,576.65 | $2,383,442.77 | $97,956.57 | −$198,822.69 | -8.71% |
| weekday | 96,442 | 80,607,928.93 | $3,143,407.49 | $3,111,466.45 | $129,681.96 | −$97,740.92 | -3.11% |

## Largest day and largest market

The declaration leaves “largest” unspecified. The first calculation removes the largest positive net contribution, the removal most adverse to the seller. The second ranks by YES premium. Each pair of exclusions is applied directly to the original scored trades, so overlap is removed once.

**Largest by seller net.** The selected day is 2026-11-17 UTC. The market is `KXMVECROSSCATEGORY-S2026YHLGT4PJW2X2UKGD-FYEBA5BPN`.

| Trades included | YES premium | Payout | Fees | Seller net | Net / premium | t |
|---|---|---|---|---|---|---|
| Selected day alone | $101,888.83 | $53,021.54 | $4,615.72 | $44,251.57 | 43.43% | — |
| Selected market alone | $23,942.38 | $0.00 | $1,057.53 | $22,884.85 | 95.58% | — |
| Without the day | $5,324,095.31 | $5,441,887.68 | $223,022.81 | −$340,815.18 | -6.40% | -1.934 |
| Without the market | $5,402,041.76 | $5,494,909.21 | $226,580.99 | −$319,448.45 | -5.91% | -1.755 |
| Without both | $5,300,152.93 | $5,441,887.68 | $221,965.27 | −$363,700.02 | -6.86% | -2.084 |

**Largest by YES premium.** The selected day is 2026-11-15 UTC. The market is `KXMVECROSSCATEGORY-S20267UGTKUKV4FTBQ6HK-FSS4LQ7ZL`.

| Trades included | YES premium | Payout | Fees | Seller net | Net / premium | t |
|---|---|---|---|---|---|---|
| Selected day alone | $214,388.30 | $279,265.56 | $10,235.71 | −$75,112.96 | -35.04% | — |
| Selected market alone | $75,369.45 | $82,101.80 | $432.62 | −$7,164.97 | -9.51% | — |
| Without the day | $5,211,595.84 | $5,215,643.66 | $217,402.82 | −$221,450.64 | -4.25% | -1.291 |
| Without the market | $5,350,614.69 | $5,412,807.41 | $227,205.91 | −$289,398.64 | -5.41% | -1.573 |
| Without both | $5,136,226.38 | $5,133,541.86 | $216,970.20 | −$214,285.68 | -4.17% | -1.245 |

A dash marks a t-statistic with fewer than two day clusters.

## Three trades checked against their market records

These are the earliest scored examples with zero, full and fractional payouts. All times are UTC. The calculations use the stored decimal quantities, prices and cash settlements.

**NO** · Trade `0725ac1f-b5c1-9e90-0055-a58acf6f75e1` executed at 2026-10-10T04:02:00.936858Z on `KXMVECROSSCATEGORY-S2026D8837E2F2CA-29672B1B48E`. The market had `expected_expiration_time=2026-10-10T08:15:00Z`, `status=finalized`, `result=no`, and `settlement_value_dollars=0.0000`.

Premium = 28.85 × 0.3310 = $9.54935. Payout = 28.85 × 0.0000 = $0. Fee = 28.85 × 0.07 × 0.3310 × (1 − 0.3310) = $0.4471960605. Seller net = 9.54935 − 0 − 0.4471960605 = **9.1021539395 dollars**.

**YES** · Trade `0725ac1f-b5c1-a1a6-8718-24922b703cb1` executed at 2026-10-10T04:02:00.936874Z on `KXMVECROSSCATEGORY-S2026BC61E4F1593-875C134A5E4`. The market had `expected_expiration_time=2026-10-10T08:15:00Z`, `status=finalized`, `result=yes`, and `settlement_value_dollars=1.0000`.

Premium = 4901.96 × 0.9310 = $4563.72476. Payout = 4901.96 × 1.0000 = $4901.96. Fee = 4901.96 × 0.07 × 0.9310 × (1 − 0.9310) = $22.0427905908. Seller net = 4563.72476 − 4901.96 − 22.0427905908 = **-360.2780305908 dollars**.

**SCALAR** · Trade `0725ac1f-d809-a9e3-990b-219c9f38abfc` executed at 2026-10-10T04:02:01.951919Z on `KXMVECROSSCATEGORY-S202676142A0CE43-7972D0E2215`. The market had `expected_expiration_time=2026-10-11T01:00:00Z`, `status=finalized`, `result=scalar`, and `settlement_value_dollars=0.3700`.

Premium = 35.68 × 0.1320 = $4.70976. Payout = 35.68 × 0.3700 = $13.2016. Fee = 35.68 × 0.07 × 0.1320 × (1 − 0.1320) = $0.2861650176. Seller net = 4.70976 − 13.2016 − 0.2861650176 = **-8.7780050176 dollars**.

## Collection, verification and limits

The frozen manifest used seed `test-p-v1`. Each of the 57 UTC days from 2026-10-10 through 2026-12-05 had 4 six-hour blocks. The 1,080 disjoint 20-second candidates in each block were ranked by the SHA-256 digest of the UTF-8 string `seed|prints|YYYY-MM-DD|blockStartSecondsFromMidnight|zeroBasedIndex`. The lowest digest won. The rules hash was `614b899a8c93c66e113d0d9a0eb9e5223dbe12ae75ba57c4943907c30413d058`. The manifest hash was `0099dc41bed1030b1095d217b32efe88560dd485220c70df4a139e2572e84e93`. The collector saved the manifest before its first request, and the progress log records the rule hash before tape collection. [Window manifest](../../../research-ideas-data/parlay-test/windows.json) · [Frozen scoring rules](../src/parlay/rules.ts)

From 2026-12-09T05:05:04.242Z through 2026-12-09T05:51:28.708Z, the collector made 2,446 public, unauthenticated GET requests against a cap of 8,000. The tape used 1,054 calls to `/markets/trades`. Market records used 1,392 calls to `/markets?tickers=…`. The probe returned all 3 requested tickers. Each subsequent batch matched its complete requested roster. HTTP 200 responses totaled 2,446, with zero errors. All calls used `research-readonly/1.0`. The minimum logged start spacing was 1,121 ms. Data acquisition used 23,798,460 bytes before the score file. The lowest hundred-request disk check was 10.23 GiB. [Request ledger](../../../research-ideas-data/parlay-test/requests.jsonl) · [Response ledger](../../../research-ideas-data/parlay-test/responses.jsonl) · [Progress log](../../.holding/parlay-test-progress.log)

An independent decimal calculation from the saved tape and market records reproduced the pooled dollars, daily totals, positive-day count, clustered statistic and three trades above. Each reported breakdown reconciled to the scored population at the displayed precision. The focused tests also check a fractional payout, an early-finalized long-dated loser, an unfinalized in-scope market and a hand-calculated clustered ratio. [Rule tests](../src/parlay/rules.test.ts)

The sample covers 80 seconds per UTC day. Games and legs recur across trades. Clustering by day accounts for within-day dependence, while combinations can share events across dates. The sample loss establishes failure of this positive-margin test. Its size and sign remain uncertain beyond the observed trades.

The tape contains completed executions. Requesters chose the legs and timing, and the public record omits declined requests, losing quotes and the opportunities available to a particular respondent. The quadratic fees are the declared scenarios. Actual member fees can depend on execution role, rounding and adjustments. These results describe the sampled sellers collectively. [Feasibility study and sources](parlay-feasibility.md)

## Reproduction

From the repository’s `research/` directory, run the focused checks and then the two fetch stages in order. Each stage reuses verified checkpoints in the study’s data directory. With the complete saved snapshot, scoring and verification are offline. One scoring invocation produced this report’s figures.

```powershell
node --import tsx --test src/parlay/*.test.ts
npm run typecheck
node --import tsx scripts/parlay-test/fetch.ts A
node --import tsx scripts/parlay-test/fetch.ts B
node --import tsx scripts/parlay-test/score.ts
```

[Fetcher](../scripts/parlay-test/fetch.ts) · [Offline scorer](../scripts/parlay-test/score.ts) · [Full score and daily totals](../../../research-ideas-data/parlay-test/score.json)

## Results by number of selected legs

Each row is an observed leg count. Sparse rows can be dominated by a single payout. This breakdown has no role in the verdict.

| Selected legs | Trades | Contracts | YES premium | Payout | Fees | Seller net | Net / premium |
|---|---|---|---|---|---|---|---|
| 2 | 20,817 | 6,100,795.90 | $1,591,393.68 | $1,691,817.77 | $51,936.63 | −$152,360.72 | -9.57% |
| 3 | 18,273 | 6,194,758.77 | $970,609.39 | $1,035,751.60 | $36,871.17 | −$102,013.39 | -10.51% |
| 4 | 16,753 | 7,249,547.53 | $731,545.42 | $758,599.25 | $29,971.88 | −$57,025.71 | -7.80% |
| 5 | 13,251 | 5,992,512.09 | $430,799.19 | $474,178.04 | $19,225.02 | −$62,603.87 | -14.53% |
| 6 | 13,478 | 7,081,210.41 | $355,242.61 | $367,923.74 | $17,287.60 | −$29,968.73 | -8.44% |
| 7 | 9,757 | 6,320,254.43 | $256,542.43 | $234,844.88 | $12,218.77 | $9,478.78 | 3.69% |
| 8 | 9,238 | 6,641,460.56 | $184,643.10 | $164,148.74 | $9,738.31 | $10,756.05 | 5.83% |
| 9 | 9,801 | 9,053,172.97 | $184,379.81 | $149,229.15 | $9,690.13 | $25,460.52 | 13.81% |
| 10 | 7,710 | 8,645,665.24 | $143,665.65 | $134,511.16 | $8,087.88 | $1,066.62 | 0.74% |
| 11 | 5,402 | 6,352,662.43 | $92,844.35 | $75,081.29 | $5,045.30 | $12,717.76 | 13.70% |
| 12 | 4,748 | 5,967,438.61 | $73,313.75 | $86,571.08 | $4,100.83 | −$17,358.16 | -23.68% |
| 13 | 3,975 | 5,136,188.60 | $59,447.62 | $54,712.71 | $3,275.44 | $1,459.47 | 2.46% |
| 14 | 3,644 | 5,695,262.25 | $61,520.88 | $45,987.98 | $2,985.87 | $12,547.03 | 20.39% |
| 15 | 3,205 | 5,449,799.25 | $52,316.78 | $48,014.74 | $2,880.39 | $1,421.65 | 2.72% |
| 16 | 2,810 | 4,816,548.04 | $33,461.56 | $25,233.59 | $1,974.65 | $6,253.32 | 18.69% |
| 17 | 2,220 | 3,762,761.51 | $31,098.37 | $17,398.56 | $1,635.64 | $12,064.17 | 38.79% |
| 18 | 2,118 | 3,944,270.72 | $22,525.95 | $26,922.32 | $1,357.35 | −$5,753.72 | -25.54% |
| 19 | 1,713 | 3,280,108.99 | $19,401.04 | $18,207.57 | $1,133.89 | $59.58 | 0.31% |
| 20 | 1,661 | 3,083,021.01 | $18,526.84 | $12,368.97 | $1,060.49 | $5,097.38 | 27.51% |
| 21 | 1,355 | 2,525,128.63 | $15,735.84 | $5,469.71 | $967.75 | $9,298.38 | 59.09% |
| 22 | 1,166 | 2,311,919.17 | $12,009.14 | $6,715.59 | $726.28 | $4,567.27 | 38.03% |
| 23 | 1,049 | 1,915,189.75 | $9,723.13 | $4,300.18 | $634.18 | $4,788.77 | 49.25% |
| 24 | 830 | 1,957,299.39 | $6,710.17 | $11,328.24 | $440.09 | −$5,058.16 | -75.38% |
| 25 | 782 | 1,672,738.62 | $7,087.70 | $3,407.61 | $457.47 | $3,222.62 | 45.47% |
| 26 | 679 | 1,492,993.34 | $7,677.19 | $5,902.77 | $447.18 | $1,327.24 | 17.29% |
| 27 | 569 | 1,285,320.22 | $4,859.21 | $1,073.30 | $324.25 | $3,461.66 | 71.24% |
| 28 | 612 | 1,104,055.16 | $3,966.74 | $2,769.98 | $259.35 | $937.42 | 23.63% |
| 29 | 507 | 1,233,053.91 | $4,518.84 | $553.58 | $290.08 | $3,675.19 | 81.33% |
| 30 | 524 | 832,946.23 | $3,085.63 | $3,847.75 | $206.73 | −$968.86 | -31.40% |
| 31 | 394 | 1,025,172.51 | $4,894.86 | $16,478.57 | $300.20 | −$11,883.91 | -242.78% |
| 32 | 368 | 715,163.47 | $2,385.88 | $1,967.80 | $152.85 | $265.23 | 11.12% |
| 33 | 364 | 1,001,857.75 | $2,412.28 | $0.00 | $160.57 | $2,251.72 | 93.34% |
| 34 | 314 | 702,454.72 | $2,163.55 | $528.58 | $132.40 | $1,502.57 | 69.45% |
| 35 | 293 | 832,892.79 | $2,457.17 | $759.42 | $164.59 | $1,533.17 | 62.40% |
| 36 | 274 | 670,199.57 | $1,581.15 | $4.17 | $107.08 | $1,469.90 | 92.96% |
| 37 | 298 | 612,420.51 | $1,617.27 | $0.00 | $108.03 | $1,509.24 | 93.32% |
| 38 | 221 | 419,383.24 | $1,858.38 | $345.11 | $119.90 | $1,393.36 | 74.98% |
| 39 | 184 | 299,272.59 | $1,265.40 | $109.81 | $78.95 | $1,076.64 | 85.08% |
| 40 | 246 | 511,176.62 | $1,426.16 | $0.00 | $92.36 | $1,333.80 | 93.52% |
| 41 | 152 | 350,879.34 | $812.72 | $3,631.62 | $54.36 | −$2,873.27 | -353.54% |
| 42 | 138 | 360,781.72 | $1,339.45 | $0.00 | $89.84 | $1,249.60 | 93.29% |
| 43 | 110 | 319,617.28 | $720.77 | $89.51 | $47.45 | $583.81 | 81.00% |
| 44 | 109 | 311,483.19 | $1,051.38 | $0.00 | $72.85 | $978.53 | 93.07% |
| 45 | 89 | 165,634.61 | $642.01 | $243.60 | $28.25 | $370.16 | 57.66% |
| 46 | 97 | 208,135.30 | $494.55 | $285.04 | $32.87 | $176.64 | 35.72% |
| 47 | 71 | 119,367.46 | $455.48 | $0.00 | $28.55 | $426.93 | 93.73% |
| 48 | 95 | 243,195.91 | $476.75 | $269.37 | $32.80 | $174.58 | 36.62% |
| 49 | 70 | 274,239.27 | $698.73 | $0.00 | $46.99 | $651.74 | 93.28% |
| 50 | 93 | 209,403.32 | $438.39 | $0.00 | $30.29 | $408.10 | 93.09% |
| 51 | 68 | 177,775.23 | $545.15 | $0.00 | $37.56 | $507.60 | 93.11% |
| 52 | 61 | 145,749.81 | $293.87 | $0.00 | $20.41 | $273.46 | 93.05% |
| 53 | 62 | 89,303.47 | $339.45 | $1,580.14 | $22.45 | −$1,263.14 | -372.11% |
| 54 | 48 | 214,200.63 | $357.45 | $0.00 | $24.81 | $332.64 | 93.06% |
| 55 | 45 | 159,623.06 | $400.92 | $0.00 | $27.42 | $373.51 | 93.16% |
| 56 | 48 | 77,494.62 | $308.89 | $0.00 | $20.59 | $288.30 | 93.34% |
| 57 | 31 | 83,623.21 | $286.81 | $0.00 | $19.12 | $267.70 | 93.33% |
| 58 | 32 | 66,848.02 | $149.26 | $0.36 | $10.40 | $138.50 | 92.79% |
| 59 | 26 | 54,231.79 | $468.50 | $190.00 | $30.10 | $248.40 | 53.02% |
| 60 | 22 | 76,238.81 | $330.48 | $444.24 | $16.88 | −$130.63 | -39.53% |
| 61 | 26 | 59,778.46 | $103.45 | $0.00 | $7.15 | $96.30 | 93.09% |
| 62 | 17 | 33,325.06 | $55.51 | $0.00 | $3.81 | $51.70 | 93.13% |
| 63 | 40 | 131,056.40 | $157.14 | $84.74 | $10.90 | $61.50 | 39.14% |
| 64 | 13 | 17,204.43 | $165.36 | $101.83 | $5.38 | $58.15 | 35.17% |
| 65 | 93 | 53,946.27 | $418.61 | $77.44 | $28.81 | $312.36 | 74.62% |
| 66 | 11 | 52,862.65 | $387.58 | $799.81 | $26.29 | −$438.52 | -113.15% |
| 67 | 20 | 49,558.67 | $81.02 | $0.00 | $5.63 | $75.39 | 93.05% |
| 68 | 27 | 17,801.88 | $53.11 | $0.00 | $3.69 | $49.42 | 93.05% |
| 69 | 19 | 88,811.29 | $192.15 | $0.00 | $13.03 | $179.12 | 93.22% |
| 70 | 27 | 29,774.15 | $69.19 | $0.00 | $4.79 | $64.40 | 93.08% |
| 71 | 10 | 5,381.91 | $11.40 | $0.00 | $0.79 | $10.61 | 93.04% |
| 72 | 16 | 47,761.54 | $68.54 | $0.00 | $4.78 | $63.76 | 93.02% |
| 73 | 41 | 31,122.48 | $83.93 | $0.00 | $5.85 | $78.09 | 93.03% |
| 74 | 16 | 12,035.56 | $29.10 | $0.00 | $2.03 | $27.08 | 93.04% |
| 75 | 11 | 31,520.20 | $26.48 | $0.00 | $1.83 | $24.65 | 93.09% |
| 76 | 12 | 31,292.83 | $126.11 | $0.00 | $7.73 | $118.38 | 93.87% |
| 77 | 8 | 12,206.83 | $28.07 | $0.00 | $1.96 | $26.11 | 93.02% |
| 78 | 8 | 8,058.86 | $14.85 | $0.00 | $1.02 | $13.83 | 93.13% |
| 79 | 4 | 7,057.74 | $11.70 | $0.00 | $0.82 | $10.88 | 93.01% |
| 80 | 5 | 8,634.54 | $119.13 | $0.00 | $7.78 | $111.34 | 93.47% |
| 81 | 6 | 26,849.60 | $800.35 | $0.00 | $39.88 | $760.47 | 95.02% |
| 82 | 5 | 28,066.56 | $100.04 | $0.00 | $6.98 | $93.07 | 93.03% |
| 83 | 4 | 7,803.05 | $11.91 | $0.00 | $0.83 | $11.08 | 93.02% |
| 84 | 10 | 13,219.49 | $68.32 | $46.19 | $3.95 | $18.18 | 26.61% |
| 85 | 10 | 12,704.82 | $46.25 | $0.00 | $3.21 | $43.04 | 93.07% |
| 86 | 8 | 18,629.30 | $109.59 | $0.00 | $6.95 | $102.63 | 93.65% |
| 87 | 7 | 10,131.48 | $99.61 | $0.00 | $6.81 | $92.79 | 93.16% |
| 88 | 6 | 11,311.88 | $26.18 | $0.00 | $1.83 | $24.35 | 93.03% |
| 89 | 5 | 3,164.48 | $20.24 | $0.00 | $1.41 | $18.83 | 93.05% |
| 90 | 5 | 5,542.43 | $15.54 | $0.00 | $1.08 | $14.46 | 93.03% |
| 91 | 9 | 14,073.14 | $85.89 | $0.00 | $5.74 | $80.15 | 93.32% |
| 92 | 3 | 15,008.33 | $15.51 | $0.00 | $1.08 | $14.42 | 93.01% |
| 93 | 9 | 9,216.83 | $41.65 | $0.00 | $2.90 | $38.75 | 93.04% |
| 94 | 9 | 11,436.79 | $31.30 | $0.00 | $2.18 | $29.11 | 93.02% |
| 95 | 4 | 7,420.01 | $35.22 | $0.00 | $2.43 | $32.79 | 93.09% |
| 96 | 2 | 2,961.44 | $47.17 | $0.00 | $3.24 | $43.93 | 93.14% |
| 97 | 6 | 13,100.87 | $45.68 | $0.00 | $3.04 | $42.64 | 93.34% |
| 98 | 2 | 654.44 | $0.55 | $0.00 | $0.04 | $0.51 | 93.03% |
| 99 | 4 | 1,344.10 | $34.42 | $0.00 | $2.29 | $32.12 | 93.33% |
| 100 | 2 | 6,408.62 | $4.80 | $0.00 | $0.34 | $4.47 | 93.01% |
| 102 | 3 | 14,535.34 | $102.92 | $0.00 | $7.07 | $95.86 | 93.13% |
| 104 | 4 | 4,425.62 | $10.07 | $0.00 | $0.68 | $9.39 | 93.27% |
| 105 | 1 | 1,041.66 | $4.58 | $0.00 | $0.32 | $4.26 | 93.03% |
| 106 | 4 | 9,650.43 | $24.85 | $0.00 | $1.70 | $23.14 | 93.14% |
| 107 | 4 | 21,977.07 | $10.77 | $0.00 | $0.75 | $10.01 | 93.01% |
| 108 | 1 | 1,883.33 | $0.94 | $0.00 | $0.07 | $0.88 | 93.00% |
| 109 | 4 | 5,038.87 | $5.21 | $0.00 | $0.36 | $4.84 | 93.02% |
| 110 | 1 | 125.00 | $0.09 | $0.00 | $0.01 | $0.08 | 93.00% |
| 111 | 4 | 111,694.43 | $86.33 | $0.00 | $6.04 | $80.29 | 93.01% |
| 112 | 5 | 4,289.24 | $21.40 | $0.00 | $1.49 | $19.92 | 93.06% |
| 113 | 2 | 491.18 | $5.18 | $0.00 | $0.35 | $4.83 | 93.18% |
| 114 | 2 | 2,063.49 | $2.70 | $0.00 | $0.19 | $2.51 | 93.01% |
| 116 | 5 | 87,428.56 | $94.36 | $0.00 | $6.60 | $87.76 | 93.01% |
| 118 | 1 | 2,941.17 | $9.12 | $0.00 | $0.64 | $8.48 | 93.02% |
| 119 | 1 | 285.71 | $0.17 | $0.00 | $0.01 | $0.16 | 93.00% |
| 122 | 2 | 662.60 | $5.23 | $0.00 | $0.36 | $4.86 | 93.06% |
| 124 | 4 | 884.52 | $2.50 | $0.00 | $0.17 | $2.33 | 93.10% |
| 125 | 3 | 17,974.13 | $14.03 | $0.00 | $0.98 | $13.05 | 93.01% |
| 127 | 2 | 478.83 | $2.04 | $0.00 | $0.14 | $1.89 | 93.08% |
| 128 | 6 | 21,285.69 | $12.90 | $0.00 | $0.90 | $12.00 | 93.00% |
| 129 | 1 | 169.49 | $1.86 | $0.00 | $0.13 | $1.74 | 93.08% |
| 130 | 1 | 80.48 | $0.61 | $0.00 | $0.04 | $0.57 | 93.05% |
| 132 | 1 | 416.66 | $0.92 | $0.00 | $0.06 | $0.85 | 93.02% |
| 133 | 4 | 9,694.33 | $50.34 | $0.00 | $3.50 | $46.84 | 93.05% |
| 135 | 1 | 151.51 | $0.92 | $0.00 | $0.06 | $0.86 | 93.04% |
| 137 | 2 | 1,078.70 | $0.33 | $0.00 | $0.02 | $0.31 | 93.00% |
| 138 | 3 | 18,573.53 | $16.19 | $0.00 | $1.13 | $15.06 | 93.01% |
| 139 | 1 | 500.00 | $1.85 | $0.00 | $0.13 | $1.72 | 93.03% |
| 140 | 1 | 384.61 | $0.46 | $0.00 | $0.03 | $0.43 | 93.01% |
| 141 | 2 | 7,127.19 | $9.02 | $0.00 | $0.63 | $8.39 | 93.02% |
| 142 | 5 | 57,494.31 | $36.30 | $0.00 | $2.54 | $33.76 | 93.01% |
| 143 | 3 | 9,327.03 | $17.51 | $0.00 | $1.22 | $16.29 | 93.02% |
| 144 | 9 | 12,658.90 | $10.46 | $0.00 | $0.73 | $9.72 | 93.01% |
| 145 | 1 | 363.63 | $1.85 | $0.00 | $0.13 | $1.73 | 93.04% |
| 146 | 2 | 44,455.54 | $35.56 | $0.00 | $2.49 | $33.08 | 93.01% |
| 147 | 3 | 16,404.83 | $38.37 | $0.00 | $2.68 | $35.69 | 93.02% |
| 148 | 1 | 677.50 | $2.51 | $0.00 | $0.17 | $2.33 | 93.03% |
| 149 | 3 | 1,508.83 | $1.25 | $0.00 | $0.09 | $1.16 | 93.01% |
| 150 | 6 | 13,754.85 | $10.38 | $0.00 | $0.73 | $9.65 | 93.01% |
| 151 | 1 | 428.57 | $0.26 | $0.00 | $0.02 | $0.24 | 93.00% |
| 153 | 7 | 15,777.75 | $12.99 | $0.00 | $0.91 | $12.08 | 93.01% |
| 154 | 2 | 14,300.00 | $8.58 | $0.00 | $0.60 | $7.98 | 93.00% |
| 160 | 1 | 571.42 | $1.83 | $0.00 | $0.13 | $1.70 | 93.02% |
| 162 | 1 | 252.84 | $4.30 | $0.00 | $0.30 | $4.00 | 93.12% |
| 164 | 1 | 177.77 | $0.75 | $0.00 | $0.05 | $0.69 | 93.03% |
| 167 | 1 | 16,666.66 | $8.33 | $0.00 | $0.58 | $7.75 | 93.00% |
| 168 | 3 | 566.65 | $1.08 | $0.00 | $0.08 | $1.00 | 93.01% |
| 171 | 1 | 50.00 | $0.04 | $0.00 | $0.00 | $0.04 | 93.01% |
| 189 | 1 | 4.23 | $0.09 | $0.00 | $0.01 | $0.09 | 93.15% |
| 194 | 1 | 25,000.00 | $15.00 | $0.00 | $1.05 | $13.95 | 93.00% |
| 196 | 1 | 1,666.66 | $0.83 | $0.00 | $0.06 | $0.78 | 93.00% |
| 200 | 9 | 13,382.88 | $110.23 | $0.00 | $7.65 | $102.58 | 93.06% |

## Check by the main agent (2026-12-09)

- `npm run typecheck` passes and the 7 unit tests in `src/parlay/` pass. Nothing of the run was left running.
- The window list has 228 windows, four per day in the right six-hour blocks, each 20 seconds; every window's last
  page has an empty cursor.
- My own scorer over the saved tape pages and market records gives the same figures: 166,124 combination trades,
  163,749 in scope and all finalized, premium $5,425,984.14, payout $5,494,909.21, fees $227,638.53, net
  −$296,563.60, −5.47% of premium, t −1.616, 26 of 57 days positive; halves −4.29% and −6.31%; −3.37% at the maker
  fee and −1.27% before fees.
- I re-downloaded one window of tape (2026-11-11, 910 combination trades: all identical) and eight market records
  (three settled yes, two fractional, three no): status, result, settlement value, scheduled expiration and leg
  count all agree.
- Reading: buyers of combinations did not overpay in this sample. They received slightly more than they paid
  before fees, so there was no seller's margin to share, and a seller paying either fee lost. The two cheapest
  price bands (under 5 cents) were positive for the seller, but that is one of several cuts read after the
  result, on lottery-like payoffs, and it is not a finding.
