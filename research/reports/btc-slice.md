# BTC slice — Kalshi / Polymarket BTC ladders vs Coinbase BTC-USD spot

Generated 2026-12-01T23:59:28Z (run start) by `src/leadlag/btcSlice.ts --days 30 --hourly-every 2`. All times UTC. 1-minute grid 2026-11-01 16:00 → 2026-12-01 21:00 (43501 minutes).

## Bottom line (written by hand from this run's tables; rerunning the script regenerates everything below and drops this section)

**Prediction markets lag spot. They do not lead it.** At 1-minute resolution, Coinbase BTC-USD moves first and the Kalshi and Polymarket implied BTC prices follow. They follow fast: the lag is at most about a minute on Kalshi. No test shows a prediction-market signal forecasting spot in a way that survives both the Holm correction and the out-of-sample check.

**How stale (fraction of a 1-minute spot move reflected in the implied price; median estimator, HAC se):**

| signal | same minute (β₀) | by +1 min | by +5 min | by +15 min |
|---|---|---|---|---|
| Kalshi daily 5pm ladder (1–25h to fixing) | 0.83 (0.008) | 93% | 97% | 98% |
| Kalshi hourly ladders (1–55 min to fixing) | 0.94 (0.003), R² 0.98 | 95% | 95% | 97% |
| Polymarket noon ladder, causal alignment | 0.13 (0.014) | 88% | ≈100% | ≈100% |
| Polymarket, look-ahead alignment (bound) | 0.78 (0.014) | — | — | — |

Percentages are β_h divided by spot's own β_h over the same rows, i.e. the share of the *persistent* spot move. The ±1 se band is about ±1.5 pp at 1 min and ±4 pp at 15 min.

- **Kalshi daily:** about 83% of a spot minute shows up in the same minute. Another 12% (±1.2%) arrives in the next minute, and almost all of the rest within 5 minutes. Staleness grows with time to fixing: β₀ = 0.89 at 1–6h but 0.76 at 18–25h. That fits the 1¢ tick. Further out the distribution is wider, so one tick on a strike stands for a larger dollar move, and 31% of minutes show no change at all.
- **Kalshi hourly:** essentially a live BRTI tracker. 94% arrives in the same minute and only 1.2% of minutes show no change. The near-money strikes are $100 apart and move many ticks per minute.
- **Polymarket:** it incorporates spot within about a minute, but this data cannot resolve the timing below one minute. The price history is sampled at arbitrary seconds (median :17), so causal sampling uses each Polymarket price about 43s after it was observed. With look-ahead re-labelling (≈17s early), the same-minute share is 78%. The truth lies between 13% and 78% for the same minute. By +1 min it is ≥ 88%, and by +5 min it is complete.

**Lead–lag tests (42 Granger tests, Holm across the family):**
- spot → Kalshi daily: p ≈ 0 at lags 1, 5 and 15, both in-sample and out-of-sample. OOS ΔR² is +3.8% to +5.0%. Reverse direction (Kalshi daily → spot): p = 0.25–0.60, OOS ΔR² ≈ 0. Cross-correlation is concentrated at r(0) = 0.90 and r(−1) = 0.13 (spot leads by one minute). r(+1..+5) are all ≤ 0.016.
- spot → Polymarket: p ≈ 0 with OOS ΔR² of 57–61%. Most of that comes from the sampling offset above, not from economics.
- Polymarket probit → spot passes Holm at lags 5 and 15 (Holm p = 0.036 and 6e-5). It is **not robust**: OOS p = 0.32 and 0.60, OOS ΔR² is 0.01–0.03%, it does not appear with the median estimator (p = 0.68 and 0.35), and the in-sample R² gain is ≤ 0.2%. I read it as noise from fitting a probit on a coarse $2000 grid with heavy tails.
- Kalshi hourly → spot is the closest thing to a lead: r(+1) = 0.064, and Granger p = 0.007 at 5 lags with OOS ΔR² +0.3–0.5%. It does **not** survive Holm (p = 0.16), and the probit variant does not confirm it (p = 0.08–0.27). If it is real, the likely cause is mechanical: Kalshi tracks BRTI, a multi-exchange index, and the index may move a few seconds ahead of the Coinbase 1-minute close. That is not information that originates in the prediction market.
- Kalshi daily → Polymarket looks like a strong "lead" (OOS ΔR² of about 50%). This is the same Polymarket sampling artifact and is not evidence that one venue leads the other.

**Effect size in plain terms:** a $100 spot move is about $83 in the Kalshi daily implied median within the same minute, about $95 one minute later and about $98 within 5 minutes. On the hourly ladders the figures are about $94 and $95. Nothing in this data lets anyone predict spot from these contracts.

**Caveats.** (1) Kalshi's 1¢ tick and sparse 1-minute candles mean β₀ is measured on a discretised signal. The two estimators bracket the effect: the median uses two strikes, while the probit is smoother but slower (β₀ 0.71 against 0.83). (2) Roll handling: changes are taken only within a ladder, and the 30 daily roll minutes are dropped (the next ladder opens exactly at T−1h). Daily ladders are never used in their last hour. Hourly ladders skip their first 5 minutes and stop at T−1m, so the 60-second settlement-averaging window never enters the sample. (3) Kalshi settles on the CF BRTI average and Polymarket on the Binance BTC/USDT 1-minute close at noon ET. Both are compared with Coinbase, which is part of BRTI and is a different venue and quote currency from Binance. Polymarket level gaps (median +$106) reflect the different underlying and fixing time; only changes are tested. (4) Polymarket history is a displayed price (the mid, or the last trade when the spread is above 10¢), not bid/ask, and its strikes are $2000 apart. (5) The hourly ladders are a systematic sample: UTC hours divisible by 2, with 5pm ET excluded (322 of the roughly 690 hourly ladders). (6) This is one 30-day window (2026-11-01 → 2026-12-01). The IS and OOS betas agree to within about 0.05.

## 1. Data coverage

Spot: Coinbase BTC-USD 1-minute candles, 44759 bars stored for the window; 43501/43501 grid minutes have a quote ≤ 2 min old.

| signal | ladders | first fixing | last fixing | strikes used (sum over ladders) | quote candles/points loaded | grid minutes covered by a ladder | minutes with implied median | with probit centre | median 1-min changes (within ladder) | of which exactly zero |
|---|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily | 30 | 2026-11-02 22:00 | 2026-12-01 22:00 | 938 | 1157292 | 43200 | 41734 | 43174 | 41705 | 31.3% |
| kalshi-hourly | 322 | 2026-11-02 00:00 | 2026-12-01 20:00 | 6050 | 348944 | 17710 | 17326 | 17110 | 16999 | 1.2% |
| poly-noon | 30 | 2026-11-02 17:00 | 2026-12-01 17:00 | 330 | 487069 | 43200 | 39820 | 39829 | 39760 | 15.0% |
| poly-noon-LOOKAHEAD | 30 | 2026-11-02 17:00 | 2026-12-01 17:00 | 330 | 487069 | 43200 | 39824 | 39814 | 39768 | 15.1% |

Polymarket history samples are not on minute boundaries: second-of-minute offset median 17s, IQR [14, 22]s (n = 467973). Causal as-of sampling therefore uses each Polymarket price ~43s after it was observed, which by itself makes Polymarket look up to one minute late. The `poly-noon-LOOKAHEAD` rows re-label each sample to the start of its minute (using it ~17s *before* it existed): the truth lies between the two alignments. LOOKAHEAD rows are a sensitivity bound only and are excluded from the Granger family.
Fetch this run: Kalshi 6705 of 6988 strike markets fetched (1418993 candles; the rest were already cached), Polymarket 308 of 330 tokens (455345 points).

Sanity check — implied price minus Coinbase spot (levels, $), median and IQR over covered minutes:

| variant | n | median gap $ | IQR $ | median |gap| % of spot |
|---|---|---|---|---|
| kalshi-daily median | 41734 | 27 | [8, 52] | 0.04% |
| kalshi-daily probit | 43174 | 7 | [-11, 27] | 0.03% |
| kalshi-hourly median | 17326 | 5 | [-2, 12] | 0.01% |
| kalshi-hourly probit | 17110 | 4 | [-2, 11] | 0.01% |
| poly-noon median | 39820 | 106 | [9, 187] | 0.18% |
| poly-noon probit | 39829 | 86 | [26, 137] | 0.15% |
| poly-noon-LOOKAHEAD median | 39824 | 105 | [17, 181] | 0.18% |
| poly-noon-LOOKAHEAD probit | 39814 | 87 | [33, 130] | 0.14% |

## 2. Incorporation: how much of a 1-minute spot move is in the contract by t+h?

Regression ln M(t+h) − ln M(t−1) = a + β_h · r(t) + e, where r(t) = ln S(t) − ln S(t−1) is the Coinbase return in minute t and M is the implied price. β_0 is the same-minute response; β_h is the cumulative response h minutes later. "spot β_h" is the same regression with S in place of M over the same rows (≈1 if spot neither continues nor reverses); "ratio" = β_h / spot β_h is the fraction of the *persistent* spot move reflected in the contract. "post β" is the specification's [t, t+h] part, ln M(t+h) − ln M(t), on r(t) (= β_h − β_0 up to sample). HAC (Newey–West) SEs with lag ≥ h+1. IS/OOS = β on the first 2/3 / last 1/3 of the grid.

| variant | h (min) | n | β_h | HAC se | R² | spot β_h | ratio | β IS | β OOS | post β [t,t+h] (se) |
|---|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily median | 0 | 41705 | 0.826 | 0.008 | 0.803 | 1.000 | 83% | 0.834 | 0.815 | — |
| kalshi-daily median | 1 | 41676 | 0.946 | 0.015 | 0.496 | 1.021 | 93% | 0.929 | 0.971 | 0.119 (0.012) |
| kalshi-daily median | 5 | 41560 | 0.980 | 0.026 | 0.167 | 1.010 | 97% | 0.963 | 1.008 | 0.154 (0.025) |
| kalshi-daily median | 15 | 41270 | 1.003 | 0.039 | 0.064 | 1.024 | 98% | 1.015 | 0.983 | 0.177 (0.037) |
| kalshi-daily median | 30 | 40835 | 1.023 | 0.064 | 0.034 | 1.038 | 99% | 1.042 | 0.991 | 0.198 (0.062) |
| kalshi-daily probit | 0 | 43144 | 0.705 | 0.009 | 0.791 | 1.000 | 71% | 0.701 | 0.712 | — |
| kalshi-daily probit | 1 | 43114 | 0.878 | 0.014 | 0.529 | 1.026 | 86% | 0.858 | 0.912 | 0.173 (0.011) |
| kalshi-daily probit | 5 | 42994 | 0.970 | 0.027 | 0.181 | 1.015 | 96% | 0.945 | 1.012 | 0.265 (0.024) |
| kalshi-daily probit | 15 | 42694 | 1.004 | 0.038 | 0.067 | 1.023 | 98% | 1.007 | 0.996 | 0.299 (0.036) |
| kalshi-daily probit | 30 | 42244 | 1.035 | 0.063 | 0.035 | 1.046 | 99% | 1.049 | 1.009 | 0.332 (0.060) |
| kalshi-hourly median | 0 | 16999 | 0.939 | 0.003 | 0.976 | 1.000 | 94% | 0.931 | 0.954 | — |
| kalshi-hourly median | 1 | 16675 | 1.002 | 0.029 | 0.527 | 1.055 | 95% | 0.965 | 1.070 | 0.064 (0.027) |
| kalshi-hourly median | 5 | 15394 | 0.967 | 0.030 | 0.161 | 1.015 | 95% | 0.962 | 0.977 | 0.029 (0.030) |
| kalshi-hourly median | 15 | 12174 | 1.023 | 0.054 | 0.069 | 1.054 | 97% | 1.076 | 0.918 | 0.085 (0.053) |
| kalshi-hourly median | 30 | 7344 | 0.965 | 0.102 | 0.029 | 0.986 | 98% | 1.046 | 0.823 | 0.027 (0.101) |
| kalshi-hourly probit | 0 | 16768 | 0.931 | 0.003 | 0.979 | 1.000 | 93% | 0.920 | 0.952 | — |
| kalshi-hourly probit | 1 | 16441 | 1.013 | 0.028 | 0.539 | 1.055 | 96% | 0.973 | 1.085 | 0.083 (0.026) |
| kalshi-hourly probit | 5 | 15176 | 0.979 | 0.030 | 0.163 | 1.017 | 96% | 0.968 | 0.998 | 0.050 (0.030) |
| kalshi-hourly probit | 15 | 11958 | 1.023 | 0.053 | 0.069 | 1.054 | 97% | 1.075 | 0.922 | 0.097 (0.053) |
| kalshi-hourly probit | 30 | 7128 | 0.966 | 0.104 | 0.029 | 0.989 | 98% | 1.054 | 0.811 | 0.044 (0.103) |
| poly-noon median | 0 | 39760 | 0.132 | 0.014 | 0.016 | 1.000 | 13% | 0.108 | 0.163 | — |
| poly-noon median | 1 | 39708 | 0.908 | 0.023 | 0.366 | 1.038 | 88% | 0.890 | 0.932 | 0.777 (0.014) |
| poly-noon median | 5 | 39559 | 1.047 | 0.041 | 0.156 | 1.010 | 104% | 1.017 | 1.086 | 0.916 (0.030) |
| poly-noon median | 15 | 39253 | 1.045 | 0.047 | 0.060 | 1.017 | 103% | 1.048 | 1.041 | 0.915 (0.041) |
| poly-noon median | 30 | 38815 | 1.066 | 0.078 | 0.033 | 1.039 | 103% | 1.073 | 1.054 | 0.935 (0.069) |
| poly-noon probit | 0 | 39734 | 0.118 | 0.021 | 0.005 | 1.000 | 12% | 0.096 | 0.155 | — |
| poly-noon probit | 1 | 39648 | 0.943 | 0.037 | 0.175 | 1.023 | 92% | 0.963 | 0.911 | 0.824 (0.040) |
| poly-noon probit | 5 | 39474 | 1.141 | 0.051 | 0.089 | 1.006 | 113% | 1.153 | 1.121 | 1.023 (0.048) |
| poly-noon probit | 15 | 39148 | 1.208 | 0.079 | 0.035 | 1.036 | 117% | 1.286 | 1.080 | 1.091 (0.080) |
| poly-noon probit | 30 | 38710 | 1.263 | 0.108 | 0.020 | 1.069 | 118% | 1.368 | 1.090 | 1.141 (0.103) |
| poly-noon-LOOKAHEAD median | 0 | 39768 | 0.775 | 0.014 | 0.553 | 1.000 | 78% | 0.780 | 0.769 | — |
| poly-noon-LOOKAHEAD median | 1 | 39720 | 0.894 | 0.021 | 0.354 | 1.038 | 86% | 0.897 | 0.889 | 0.117 (0.015) |
| poly-noon-LOOKAHEAD median | 5 | 39573 | 0.917 | 0.031 | 0.120 | 1.012 | 91% | 0.924 | 0.908 | 0.142 (0.025) |
| poly-noon-LOOKAHEAD median | 15 | 39267 | 0.915 | 0.042 | 0.046 | 1.016 | 90% | 0.937 | 0.884 | 0.143 (0.040) |
| poly-noon-LOOKAHEAD median | 30 | 38829 | 0.959 | 0.075 | 0.027 | 1.051 | 91% | 0.991 | 0.915 | 0.192 (0.072) |
| poly-noon-LOOKAHEAD probit | 0 | 39724 | 0.823 | 0.040 | 0.238 | 1.000 | 82% | 0.864 | 0.756 | — |
| poly-noon-LOOKAHEAD probit | 1 | 39643 | 0.950 | 0.036 | 0.178 | 1.024 | 93% | 0.982 | 0.897 | 0.129 (0.018) |
| poly-noon-LOOKAHEAD probit | 5 | 39470 | 1.037 | 0.056 | 0.074 | 1.003 | 103% | 1.089 | 0.950 | 0.218 (0.033) |
| poly-noon-LOOKAHEAD probit | 15 | 39142 | 1.080 | 0.077 | 0.028 | 1.029 | 105% | 1.169 | 0.933 | 0.259 (0.065) |
| poly-noon-LOOKAHEAD probit | 30 | 38705 | 1.159 | 0.108 | 0.017 | 1.070 | 108% | 1.276 | 0.963 | 0.335 (0.095) |

### 2b. Incorporation by time to the ladder's fixing (median estimator)

| variant | hours to fixing | n (h=0) | β_0 (se) | β_1 | β_5 | ratio at 5 min |
|---|---|---|---|---|---|---|
| kalshi-daily median | 1–6 h | 8700 | 0.888 (0.006) | 0.970 | 0.932 | 98% |
| kalshi-daily median | 6–12 h | 10440 | 0.869 (0.008) | 0.994 | 1.024 | 96% |
| kalshi-daily median | 12–18 h | 10440 | 0.783 (0.016) | 0.904 | 0.981 | 97% |
| kalshi-daily median | 18–25 h | 12125 | 0.761 (0.022) | 0.896 | 0.955 | 97% |
| poly-noon median | 1–6 h | 8216 | 0.159 (0.035) | 0.989 | 1.146 | 106% |
| poly-noon median | 6–12 h | 10017 | 0.092 (0.018) | 0.923 | 1.065 | 105% |
| poly-noon median | 12–18 h | 10047 | 0.153 (0.020) | 0.853 | 1.001 | 103% |
| poly-noon median | 18–25 h | 11480 | 0.100 (0.015) | 0.839 | 0.943 | 99% |
| kalshi-hourly median | 0–10 min | 2831 | 0.949 (0.011) | 1.179 | 0.896 | 98% |
| kalshi-hourly median | 10–30 min | 6440 | 0.937 (0.004) | 0.999 | 1.001 | 95% |
| kalshi-hourly median | 30–60 min | 7728 | 0.937 (0.005) | 0.950 | 0.950 | 95% |

## 3. Cross-correlation of 1-minute changes

r(k) = corr(x_t, y_{t+k}) with x = implied-price log change, y = spot log return; **k > 0 ⇒ the prediction market leads spot**, k < 0 ⇒ spot leads. Bartlett band (±1.96·se, robust to each series' own autocorrelation) shown for lag 0; per-lag bands at other lags are about the same width. LLR = Σ_{k=1..15} r(k)² / Σ_{k=1..15} r(−k)² (>1 ⇒ PM leads).

| variant | n | r(0) | band | r(−5..−1) | r(+1..+5) | Σ r(−15..−1) | Σ r(+1..+15) | peak lag | peak r | LLR | lags with |r|>band (neg / pos) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily median | 41705 | 0.896 | ±0.010 | -0.007, -0.005, 0.027, 0.022, 0.129 | 0.016, 0.002, 0.008, -0.013, -0.010 | 0.195 | 0.028 | 0 | 0.896 | 0.06 | 6 / 4 |
| kalshi-daily probit | 43144 | 0.889 | ±0.009 | 0.003, 0.012, 0.042, 0.058, 0.218 | 0.020, 0.002, 0.009, -0.009, -0.012 | 0.380 | 0.025 | 0 | 0.889 | 0.02 | 6 / 4 |
| kalshi-hourly median | 16999 | 0.988 | ±0.015 | 0.007, -0.015, 0.014, 0.019, 0.067 | 0.064, 0.021, 0.010, -0.011, -0.005 | 0.109 | 0.087 | 0 | 0.988 | 1.18 | 2 / 4 |
| kalshi-hourly probit | 16768 | 0.990 | ±0.015 | 0.005, -0.015, 0.013, 0.020, 0.088 | 0.062, 0.024, 0.010, -0.014, -0.003 | 0.118 | 0.084 | 0 | 0.990 | 0.75 | 3 / 4 |
| poly-noon median | 39760 | 0.127 | ±0.010 | -0.007, 0.017, 0.018, 0.112, 0.744 | 0.005, 0.008, -0.005, -0.008, -0.004 | 0.884 | -0.020 | -1 | 0.744 | 0.00 | 5 / 2 |
| poly-noon probit | 39734 | 0.070 | ±0.010 | 0.015, 0.003, 0.031, 0.076, 0.488 | -0.009, 0.018, 0.002, 0.010, -0.015 | 0.644 | 0.023 | -1 | 0.488 | 0.01 | 6 / 5 |
| poly-noon-LOOKAHEAD median | 39768 | 0.744 | ±0.010 | -0.004, -0.007, 0.016, 0.018, 0.112 | 0.126, 0.005, 0.007, -0.005, -0.008 | 0.140 | 0.098 | 0 | 0.744 | 1.20 | 4 / 3 |
| poly-noon-LOOKAHEAD probit | 39724 | 0.488 | ±0.010 | 0.010, 0.016, 0.003, 0.031, 0.077 | 0.070, -0.010, 0.017, 0.002, 0.011 | 0.156 | 0.098 | 0 | 0.488 | 0.80 | 5 / 8 |

## 4. Granger causality (HAC Wald), whole family Holm-adjusted (m = 42 tests)

Changes within a ladder only (roll steps are NaN, and a lag never bridges a NaN). "Σ coef" = sum of the cause-lag coefficients (for PM → spot: spot return per unit implied-price log change; for spot → PM: implied-price change per unit spot return, i.e. the *delayed* incorporation). ΔR² IS = in-sample R² gain over own lags. IS p / OOS p = HAC p on the first 2/3 / last 1/3; OOS ΔR² = out-of-sample forecast improvement over the own-lags model fitted on the first 2/3.

| cause → effect | lags | n | p (HAC) | p (Holm) | Σ coef | ΔR² IS | IS p | OOS p | OOS ΔR² |
|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily median → spot | 1 | 41705 | 0.5289 | 1.0000 | -0.0157 | 0.00% | 0.9344 | 0.4189 | 0.00% |
| spot → kalshi-daily median | 1 | 41676 | 0.0e+0 | 0.0e+0 | 0.3557 | 2.94% | 0.0e+0 | 0.0e+0 | 3.83% |
| kalshi-daily median → spot | 5 | 41589 | 0.2500 | 1.0000 | -0.0495 | 0.04% | 0.6136 | 0.1880 | 0.01% |
| spot → kalshi-daily median | 5 | 41560 | 0.0e+0 | 0.0e+0 | 1.0978 | 4.14% | 0.0e+0 | 0.0e+0 | 5.00% |
| kalshi-daily median → spot | 15 | 41299 | 0.2924 | 1.0000 | 0.1052 | 0.11% | 0.1330 | 0.4820 | -0.16% |
| spot → kalshi-daily median | 15 | 41270 | 0.0e+0 | 0.0e+0 | 1.6724 | 4.36% | 0.0e+0 | 0.0e+0 | 4.92% |
| kalshi-daily probit → spot | 1 | 43144 | 0.6033 | 1.0000 | -0.0171 | 0.00% | 0.8509 | 0.4636 | 0.01% |
| spot → kalshi-daily probit | 1 | 43114 | 0.0e+0 | 0.0e+0 | 0.2934 | 2.87% | 0.0e+0 | 0.0e+0 | 3.17% |
| kalshi-daily probit → spot | 5 | 43024 | 0.4602 | 1.0000 | 0.0501 | 0.03% | 0.5261 | 0.5649 | -0.01% |
| spot → kalshi-daily probit | 5 | 42994 | 0.0e+0 | 0.0e+0 | 0.8425 | 4.25% | 0.0e+0 | 0.0e+0 | 4.65% |
| kalshi-daily probit → spot | 15 | 42724 | 0.4446 | 1.0000 | -0.0155 | 0.07% | 0.3431 | 0.8053 | -0.14% |
| spot → kalshi-daily probit | 15 | 42694 | 0.0e+0 | 0.0e+0 | 1.7128 | 4.64% | 0.0e+0 | 0.0e+0 | 4.77% |
| kalshi-hourly median → spot | 1 | 16999 | 0.0219 | 0.5075 | 0.2940 | 0.19% | 0.2051 | 0.0139 | 0.34% |
| spot → kalshi-hourly median | 1 | 16675 | 0.0816 | 1.0000 | 0.1795 | 0.09% | 0.1327 | 0.1893 | -0.02% |
| kalshi-hourly median → spot | 5 | 15708 | 0.0066 | 0.1641 | 0.8034 | 0.38% | 0.0262 | 0.0871 | 0.40% |
| spot → kalshi-hourly median | 5 | 15386 | 0.1126 | 1.0000 | 0.5927 | 0.14% | 0.1296 | 0.3396 | 0.01% |
| kalshi-hourly median → spot | 15 | 12488 | 0.0954 | 1.0000 | 0.8769 | 0.64% | 0.2213 | 0.0198 | 0.55% |
| spot → kalshi-hourly median | 15 | 12166 | 0.1210 | 1.0000 | 0.9223 | 0.33% | 0.3086 | 0.0655 | -0.02% |
| kalshi-hourly probit → spot | 1 | 16768 | 0.1531 | 1.0000 | 0.2106 | 0.08% | 0.2705 | 0.5864 | 0.13% |
| spot → kalshi-hourly probit | 1 | 16441 | 0.0211 | 0.5075 | 0.2691 | 0.17% | 0.0904 | 0.0023 | 0.15% |
| kalshi-hourly probit → spot | 5 | 15475 | 0.0758 | 1.0000 | 1.0633 | 0.24% | 0.1185 | 0.9718 | 0.20% |
| spot → kalshi-hourly probit | 5 | 15153 | 0.2247 | 1.0000 | 0.5461 | 0.19% | 0.5740 | 0.0688 | 0.20% |
| kalshi-hourly probit → spot | 15 | 12255 | 0.2673 | 1.0000 | 0.8179 | 0.46% | 0.3931 | 0.1848 | 0.30% |
| spot → kalshi-hourly probit | 15 | 11933 | 0.2994 | 1.0000 | 1.3821 | 0.29% | 0.8240 | 0.1157 | 0.07% |
| poly-noon median → spot | 1 | 39760 | 0.9978 | 1.0000 | 0.0000 | 0.00% | 0.7186 | 0.6093 | -0.01% |
| spot → poly-noon median | 1 | 39708 | 0.0e+0 | 0.0e+0 | 0.7848 | 55.71% | 0.0e+0 | 0.0e+0 | 56.53% |
| poly-noon median → spot | 5 | 39571 | 0.6830 | 1.0000 | 0.0484 | 0.03% | 0.3027 | 0.9824 | -0.09% |
| spot → poly-noon median | 5 | 39527 | 0.0e+0 | 0.0e+0 | 1.4643 | 60.33% | 0.0e+0 | 0.0e+0 | 60.86% |
| poly-noon median → spot | 15 | 39185 | 0.3480 | 1.0000 | -0.0971 | 0.11% | 0.1109 | 0.9888 | -0.18% |
| spot → poly-noon median | 15 | 39148 | 0.0e+0 | 0.0e+0 | 1.9371 | 60.50% | 0.0e+0 | 0.0e+0 | 60.91% |
| poly-noon probit → spot | 1 | 39734 | 0.3286 | 1.0000 | -0.0065 | 0.01% | 0.3713 | 0.5991 | 0.00% |
| spot → poly-noon probit | 1 | 39648 | 0.0e+0 | 0.0e+0 | 0.8413 | 24.72% | 0.0e+0 | 0.0e+0 | 58.23% |
| poly-noon probit → spot | 5 | 39442 | 0.0014 | 0.0363 | 0.0312 | 0.12% | 0.0041 | 0.3242 | 0.01% |
| spot → poly-noon probit | 5 | 39378 | 0.0e+0 | 0.0e+0 | 1.3761 | 27.27% | 0.0e+0 | 0.0e+0 | 63.48% |
| poly-noon probit → spot | 15 | 38852 | 2.3e-6 | 6.3e-5 | 0.0401 | 0.21% | 3.4e-5 | 0.5964 | 0.03% |
| spot → poly-noon probit | 15 | 38796 | 0.0e+0 | 0.0e+0 | 1.3082 | 27.19% | 0.0e+0 | 0.0e+0 | 63.16% |
| kalshi-daily median → poly-noon median | 1 | 37922 | 0.0e+0 | 0.0e+0 | 0.8001 | 48.23% | 0.0e+0 | 0.0e+0 | 49.03% |
| poly-noon median → kalshi-daily median | 1 | 37948 | 0.0652 | 1.0000 | 0.0192 | 0.05% | 0.0571 | 0.6827 | -0.04% |
| kalshi-daily median → poly-noon median | 5 | 37645 | 0.0e+0 | 0.0e+0 | 1.3988 | 51.64% | 0.0e+0 | 0.0e+0 | 52.81% |
| poly-noon median → kalshi-daily median | 5 | 37663 | 0.0216 | 0.5075 | 0.1205 | 0.12% | 0.0026 | 0.3924 | -0.23% |
| kalshi-daily median → poly-noon median | 15 | 37026 | 0.0e+0 | 0.0e+0 | 1.8646 | 51.72% | 0.0e+0 | 0.0e+0 | 52.86% |
| poly-noon median → kalshi-daily median | 15 | 37037 | 0.0954 | 1.0000 | 0.0136 | 0.19% | 0.0028 | 0.7712 | -0.38% |

## 5. Method notes

- **Ladders and roll.** kalshi-daily uses the next 5pm-ET KXBTCD ladder from 25h to 1h before its fixing ([T−25h, T−1h)); the next ladder opens exactly at T−1h, so the series is continuous, with one roll per day at 21:00 UTC. poly-noon uses the next noon-ET Polymarket ladder on [T−25h, T−1h) (roll at 16:00 UTC). kalshi-hourly uses hourly ladders on [T−55m, T−1m], sampled on UTC hours divisible by 2 (hour % 2 = 0, 5pm ET excluded). Every change is computed within one ladder; the minute that crosses a roll is dropped, and Granger lags/HAC windows never span a NaN.
- **Strike selection.** Kalshi strikes within ±4% (daily) / ±1% (hourly) of the Coinbase low/high over the ladder's segment were fetched (the 0.5 crossing is always well inside that band); all 11 Polymarket strikes were fetched.
- **Quotes.** Kalshi: yes bid/ask closes of 1-minute candles (emitted only when the book or a trade changes, so as-of forward fill is the true state); a one-sided quote makes that strike missing. Polymarket: displayed price (no bid/ask history), as-of with a 5-minute staleness cap.
- **Implied price.** Isotonic (PAVA) monotone P(above K), then (a) median = linear interpolation of the 0.5 crossing (bracket ≤ 2 spacings), (b) probit = centre of a weighted probit line through strikes with P in [0.02, 0.98]. The probit centre uses more strikes and is less exposed to the 1¢ tick on the two bracketing strikes, but on Polymarket's $2000 grid it often rests on 2 strikes.
- **Spot.** Coinbase BTC-USD 1-minute close (bar end time, value known at the bar end); as-of with a 2-minute staleness cap. Kalshi settles on CF BRTI (a multi-exchange index that includes Coinbase); Polymarket on Binance BTC/USDT.

