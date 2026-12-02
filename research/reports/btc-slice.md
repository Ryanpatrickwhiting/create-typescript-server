# BTC slice — Kalshi / Polymarket BTC ladders vs Coinbase BTC-USD spot

Generated 2026-12-01T23:55:12.790Z by `src/leadlag/btcSlice.ts --days 2 --hourly-every 6`. All times UTC. 1-minute grid 2026-11-29 16:00 → 2026-12-01 21:00 (3181 minutes).

<!-- BOTTOM-LINE -->

## 1. Data coverage

Spot: Coinbase BTC-USD 1-minute candles, 4439 bars stored for the window; 3181/3181 grid minutes have a quote ≤ 2 min old.

| signal | ladders | first fixing | last fixing | strikes used (sum over ladders) | quote candles/points loaded | grid minutes covered by a ladder | minutes with implied median | with probit centre | median 1-min changes (within ladder) | of which exactly zero |
|---|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily | 2 | 2026-11-30 22:00 | 2026-12-01 22:00 | 62 | 81095 | 2880 | 2878 | 2878 | 2876 | 30.4% |
| kalshi-hourly | 8 | 2026-11-30 00:00 | 2026-12-01 18:00 | 139 | 8104 | 440 | 431 | 427 | 423 | 0.5% |
| poly-noon | 2 | 2026-11-30 17:00 | 2026-12-01 17:00 | 22 | 32043 | 2880 | 2880 | 2875 | 2878 | 25.2% |
| poly-noon-LOOKAHEAD | 2 | 2026-11-30 17:00 | 2026-12-01 17:00 | 22 | 32043 | 2880 | 2880 | 2875 | 2878 | 25.3% |

Polymarket history samples are not on minute boundaries: second-of-minute offset median 15s, IQR [12, 25]s (n = 30833). Causal as-of sampling therefore uses each Polymarket price ~45s after it was observed, which by itself makes Polymarket look up to one minute late. The `poly-noon-LOOKAHEAD` rows re-label each sample to the start of its minute (using it ~15s *before* it existed): the truth lies between the two alignments. LOOKAHEAD rows are a sensitivity bound only and are excluded from the Granger family.
Fetch this run: Kalshi 139 of 201 strike markets fetched (8240 candles; the rest were already cached), Polymarket 0 of 22 tokens (0 points).

Sanity check — implied price minus Coinbase spot (levels, $), median and IQR over covered minutes:

| variant | n | median gap $ | IQR $ | median |gap| % of spot |
|---|---|---|---|---|
| kalshi-daily median | 2878 | 32 | [15, 48] | 0.05% |
| kalshi-daily probit | 2878 | 4 | [-12, 19] | 0.03% |
| kalshi-hourly median | 431 | 6 | [-2, 12] | 0.01% |
| kalshi-hourly probit | 427 | 7 | [2, 11] | 0.01% |
| poly-noon median | 2880 | 95 | [-2, 175] | 0.18% |
| poly-noon probit | 2875 | 69 | [20, 117] | 0.12% |
| poly-noon-LOOKAHEAD median | 2880 | 94 | [-0, 176] | 0.17% |
| poly-noon-LOOKAHEAD probit | 2875 | 69 | [27, 111] | 0.12% |

## 2. Incorporation: how much of a 1-minute spot move is in the contract by t+h?

Regression ln M(t+h) − ln M(t−1) = a + β_h · r(t) + e, where r(t) = ln S(t) − ln S(t−1) is the Coinbase return in minute t and M is the implied price. β_0 is the same-minute response; β_h is the cumulative response h minutes later. "spot β_h" is the same regression with S in place of M over the same rows (≈1 if spot neither continues nor reverses); "ratio" = β_h / spot β_h is the fraction of the *persistent* spot move reflected in the contract. "post β" is the specification's [t, t+h] part, ln M(t+h) − ln M(t), on r(t) (= β_h − β_0 up to sample). HAC (Newey–West) SEs with lag ≥ h+1. IS/OOS = β on the first 2/3 / last 1/3 of the grid.

| variant | h (min) | n | β_h | HAC se | R² | spot β_h | ratio | β IS | β OOS | post β [t,t+h] (se) |
|---|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily median | 0 | 2876 | 0.844 | 0.012 | 0.830 | 1.000 | 84% | 0.829 | 0.878 | — |
| kalshi-daily median | 1 | 2874 | 1.005 | 0.033 | 0.538 | 1.078 | 93% | 0.982 | 1.059 | 0.161 (0.029) |
| kalshi-daily median | 5 | 2866 | 0.976 | 0.062 | 0.168 | 0.994 | 98% | 1.021 | 0.873 | 0.132 (0.062) |
| kalshi-daily median | 15 | 2846 | 0.962 | 0.093 | 0.064 | 0.982 | 98% | 1.017 | 0.836 | 0.118 (0.094) |
| kalshi-daily median | 30 | 2816 | 0.889 | 0.124 | 0.029 | 0.899 | 99% | 0.974 | 0.697 | 0.047 (0.128) |
| kalshi-daily probit | 0 | 2876 | 0.733 | 0.018 | 0.786 | 1.000 | 73% | 0.723 | 0.756 | — |
| kalshi-daily probit | 1 | 2874 | 0.960 | 0.034 | 0.567 | 1.078 | 89% | 0.940 | 1.006 | 0.227 (0.028) |
| kalshi-daily probit | 5 | 2866 | 1.002 | 0.063 | 0.184 | 0.994 | 101% | 1.046 | 0.902 | 0.269 (0.064) |
| kalshi-daily probit | 15 | 2846 | 0.997 | 0.093 | 0.068 | 0.982 | 101% | 1.053 | 0.867 | 0.263 (0.097) |
| kalshi-daily probit | 30 | 2816 | 0.934 | 0.125 | 0.031 | 0.899 | 104% | 1.014 | 0.752 | 0.203 (0.134) |
| kalshi-hourly median | 0 | 423 | 0.958 | 0.007 | 0.979 | 1.000 | 96% | 0.962 | 0.945 | — |
| kalshi-hourly median | 1 | 415 | 1.097 | 0.067 | 0.572 | 1.148 | 96% | 1.113 | 1.022 | 0.136 (0.069) |
| kalshi-hourly median | 5 | 383 | 1.091 | 0.113 | 0.180 | 1.149 | 95% | 1.113 | 0.937 | 0.127 (0.117) |
| kalshi-hourly median | 15 | 303 | 1.163 | 0.325 | 0.082 | 1.191 | 98% | 1.305 | 0.353 | 0.200 (0.330) |
| kalshi-hourly median | 30 | 183 | 1.145 | 0.496 | 0.023 | 1.154 | 99% | 1.193 | 0.699 | 0.184 (0.503) |
| kalshi-hourly probit | 0 | 419 | 0.952 | 0.007 | 0.985 | 1.000 | 95% | 0.953 | 0.951 | — |
| kalshi-hourly probit | 1 | 411 | 1.115 | 0.068 | 0.584 | 1.149 | 97% | 1.127 | 1.054 | 0.163 (0.065) |
| kalshi-hourly probit | 5 | 379 | 1.124 | 0.119 | 0.186 | 1.145 | 98% | 1.149 | 0.955 | 0.171 (0.117) |
| kalshi-hourly probit | 15 | 299 | 1.189 | 0.337 | 0.081 | 1.197 | 99% | 1.314 | 0.416 | 0.241 (0.335) |
| kalshi-hourly probit | 30 | 179 | 1.168 | 0.532 | 0.023 | 1.177 | 99% | 1.207 | 0.684 | 0.229 (0.533) |
| poly-noon median | 0 | 2878 | 0.180 | 0.036 | 0.035 | 1.000 | 18% | 0.168 | 0.217 | — |
| poly-noon median | 1 | 2876 | 0.775 | 0.066 | 0.314 | 1.068 | 73% | 0.772 | 0.785 | 0.595 (0.045) |
| poly-noon median | 5 | 2868 | 0.962 | 0.081 | 0.166 | 0.977 | 98% | 1.012 | 0.798 | 0.782 (0.065) |
| poly-noon median | 15 | 2848 | 0.965 | 0.109 | 0.063 | 0.973 | 99% | 1.063 | 0.641 | 0.784 (0.092) |
| poly-noon median | 30 | 2818 | 0.971 | 0.143 | 0.031 | 0.945 | 103% | 1.059 | 0.674 | 0.790 (0.126) |
| poly-noon probit | 0 | 2872 | 0.191 | 0.038 | 0.033 | 1.000 | 19% | 0.161 | 0.289 | — |
| poly-noon probit | 1 | 2869 | 0.843 | 0.068 | 0.323 | 1.065 | 79% | 0.789 | 1.023 | 0.652 (0.047) |
| poly-noon probit | 5 | 2860 | 1.071 | 0.082 | 0.175 | 0.980 | 109% | 1.066 | 1.087 | 0.878 (0.064) |
| poly-noon probit | 15 | 2843 | 1.082 | 0.106 | 0.067 | 0.973 | 111% | 1.148 | 0.859 | 0.888 (0.092) |
| poly-noon probit | 30 | 2813 | 1.056 | 0.138 | 0.032 | 0.944 | 112% | 1.118 | 0.846 | 0.867 (0.128) |
| poly-noon-LOOKAHEAD median | 0 | 2878 | 0.596 | 0.045 | 0.382 | 1.000 | 60% | 0.605 | 0.567 | — |
| poly-noon-LOOKAHEAD median | 1 | 2876 | 0.770 | 0.047 | 0.310 | 1.068 | 72% | 0.798 | 0.679 | 0.174 (0.043) |
| poly-noon-LOOKAHEAD median | 5 | 2868 | 0.778 | 0.072 | 0.108 | 0.977 | 80% | 0.859 | 0.512 | 0.180 (0.069) |
| poly-noon-LOOKAHEAD median | 15 | 2848 | 0.781 | 0.099 | 0.041 | 0.973 | 80% | 0.885 | 0.434 | 0.180 (0.101) |
| poly-noon-LOOKAHEAD median | 30 | 2818 | 0.791 | 0.129 | 0.021 | 0.945 | 84% | 0.898 | 0.429 | 0.186 (0.134) |
| poly-noon-LOOKAHEAD probit | 0 | 2872 | 0.653 | 0.047 | 0.389 | 1.000 | 65% | 0.628 | 0.733 | — |
| poly-noon-LOOKAHEAD probit | 1 | 2869 | 0.831 | 0.040 | 0.314 | 1.065 | 78% | 0.821 | 0.865 | 0.178 (0.043) |
| poly-noon-LOOKAHEAD probit | 5 | 2859 | 0.884 | 0.072 | 0.119 | 0.981 | 90% | 0.933 | 0.721 | 0.230 (0.072) |
| poly-noon-LOOKAHEAD probit | 15 | 2843 | 0.882 | 0.100 | 0.045 | 0.973 | 91% | 0.968 | 0.593 | 0.228 (0.106) |
| poly-noon-LOOKAHEAD probit | 30 | 2813 | 0.866 | 0.131 | 0.022 | 0.944 | 92% | 0.962 | 0.539 | 0.211 (0.146) |

## 3. Cross-correlation of 1-minute changes

r(k) = corr(x_t, y_{t+k}) with x = implied-price log change, y = spot log return; **k > 0 ⇒ the prediction market leads spot**, k < 0 ⇒ spot leads. Bartlett band (±1.96·se, robust to each series' own autocorrelation) shown for lag 0; per-lag bands at other lags are about the same width. LLR = Σ_{k=1..15} r(k)² / Σ_{k=1..15} r(−k)² (>1 ⇒ PM leads).

| variant | n | r(0) | band | r(−5..−1) | r(+1..+5) | Σ r(−15..−1) | Σ r(+1..+15) | peak lag | peak r | LLR | lags with |r|>band (neg / pos) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily median | 2876 | 0.911 | ±0.037 | 0.011, -0.032, 0.001, -0.014, 0.179 | 0.065, -0.042, 0.009, -0.037, -0.016 | 0.131 | -0.025 | 0 | 0.911 | 0.34 | 2 / 4 |
| kalshi-daily probit | 2876 | 0.887 | ±0.037 | 0.013, -0.016, 0.014, 0.036, 0.279 | 0.044, -0.042, 0.001, -0.040, -0.014 | 0.323 | -0.056 | 0 | 0.887 | 0.15 | 1 / 5 |
| kalshi-hourly median | 423 | 0.990 | ±0.097 | -0.058, 0.060, 0.115, -0.067, 0.157 | 0.140, -0.087, 0.094, 0.064, -0.049 | 0.250 | 0.309 | 0 | 0.990 | 0.97 | 3 / 3 |
| kalshi-hourly probit | 419 | 0.993 | ±0.098 | -0.042, 0.069, 0.108, -0.057, 0.187 | 0.148, -0.098, 0.097, 0.069, -0.044 | 0.295 | 0.332 | 0 | 0.993 | 1.03 | 3 / 3 |
| poly-noon median | 2878 | 0.186 | ±0.037 | 0.006, -0.019, 0.023, 0.181, 0.617 | -0.026, -0.019, -0.006, -0.013, -0.009 | 0.805 | -0.003 | -1 | 0.617 | 0.03 | 4 / 3 |
| poly-noon probit | 2872 | 0.183 | ±0.037 | 0.008, -0.006, 0.041, 0.171, 0.622 | -0.039, -0.006, -0.012, -0.012, -0.009 | 0.842 | -0.005 | -1 | 0.622 | 0.03 | 5 / 3 |
| poly-noon-LOOKAHEAD median | 2878 | 0.618 | ±0.037 | -0.005, 0.006, -0.019, 0.023, 0.181 | 0.186, -0.026, -0.020, -0.006, -0.012 | 0.183 | 0.140 | 0 | 0.618 | 1.15 | 3 / 3 |
| poly-noon-LOOKAHEAD probit | 2872 | 0.623 | ±0.037 | 0.003, 0.007, -0.006, 0.041, 0.171 | 0.182, -0.039, -0.007, -0.012, -0.011 | 0.210 | 0.116 | 0 | 0.623 | 1.05 | 4 / 2 |

## 4. Granger causality (HAC Wald), whole family Holm-adjusted (m = 42 tests)

Changes within a ladder only (roll steps are NaN, and a lag never bridges a NaN). "Σ coef" = sum of the cause-lag coefficients (for PM → spot: spot return per unit implied-price log change; for spot → PM: implied-price change per unit spot return, i.e. the *delayed* incorporation). ΔR² IS = in-sample R² gain over own lags. IS p / OOS p = HAC p on the first 2/3 / last 1/3; OOS ΔR² = out-of-sample forecast improvement over the own-lags model fitted on the first 2/3.

| cause → effect | lags | n | p (HAC) | p (Holm) | Σ coef | ΔR² IS | IS p | OOS p | OOS ΔR² |
|---|---|---|---|---|---|---|---|---|---|
| kalshi-daily median → spot | 1 | 2876 | 0.6477 | 1.0000 | -0.0363 | 0.02% | 0.3412 | 0.2148 | -0.46% |
| spot → kalshi-daily median | 1 | 2874 | 4.3e-11 | 1.2e-9 | 0.4664 | 4.33% | 1.0e-7 | 3.0e-10 | 2.58% |
| kalshi-daily median → spot | 5 | 2868 | 0.3640 | 1.0000 | -0.1201 | 0.17% | 0.4357 | 0.1258 | -0.83% |
| spot → kalshi-daily median | 5 | 2866 | 0.0e+0 | 0.0e+0 | 1.4608 | 5.78% | 3.1e-12 | 1.3e-12 | 3.04% |
| kalshi-daily median → spot | 15 | 2848 | 0.6970 | 1.0000 | 0.0698 | 0.42% | 0.9590 | 0.0144 | -0.80% |
| spot → kalshi-daily median | 15 | 2846 | 3.3e-16 | 9.7e-15 | 2.7319 | 6.43% | 2.0e-9 | 8.3e-12 | 4.40% |
| kalshi-daily probit → spot | 1 | 2876 | 0.0384 | 0.9971 | -0.1410 | 0.29% | 0.0289 | 0.5393 | -0.14% |
| spot → kalshi-daily probit | 1 | 2874 | 0.0e+0 | 0.0e+0 | 0.4033 | 5.11% | 3.1e-14 | 2.0e-9 | 4.87% |
| kalshi-daily probit → spot | 5 | 2868 | 0.4020 | 1.0000 | -0.3107 | 0.26% | 0.3206 | 0.0435 | -1.23% |
| spot → kalshi-daily probit | 5 | 2866 | 0.0e+0 | 0.0e+0 | 1.3019 | 7.14% | 0.0e+0 | 5.6e-11 | 4.94% |
| kalshi-daily probit → spot | 15 | 2848 | 0.1646 | 1.0000 | -0.6387 | 0.87% | 0.1995 | 0.0352 | -1.73% |
| spot → kalshi-daily probit | 15 | 2846 | 0.0e+0 | 0.0e+0 | 2.8105 | 8.41% | 0.0e+0 | 6.2e-13 | 7.06% |
| kalshi-hourly median → spot | 1 | 423 | 0.7890 | 1.0000 | -0.1012 | 0.02% | 0.5318 | 0.2541 | -1.11% |
| spot → kalshi-hourly median | 1 | 415 | 0.0531 | 1.0000 | 0.7386 | 1.18% | 0.0396 | 0.8882 | -3.54% |
| kalshi-hourly median → spot | 5 | 391 | 0.8053 | 1.0000 | -0.8371 | 0.54% | 0.8242 | 0.4820 | -3.33% |
| spot → kalshi-hourly median | 5 | 383 | 0.2848 | 1.0000 | 1.9804 | 1.76% | 0.4839 | 0.5358 | -3.79% |
| kalshi-hourly median → spot | 15 | 311 | 0.0442 | 1.0000 | -7.4983 | 9.71% | 0.0299 | 0.0172 | -24.47% |
| spot → kalshi-hourly median | 15 | 303 | 0.0594 | 1.0000 | 8.1410 | 10.48% | 0.0599 | 0.0123 | -24.16% |
| kalshi-hourly probit → spot | 1 | 419 | 0.7828 | 1.0000 | 0.1586 | 0.03% | 0.5111 | 0.1979 | -1.82% |
| spot → kalshi-hourly probit | 1 | 411 | 0.5187 | 1.0000 | 0.3367 | 0.18% | 0.8518 | 0.0967 | 0.48% |
| kalshi-hourly probit → spot | 5 | 387 | 0.2095 | 1.0000 | -1.0992 | 1.37% | 0.2010 | 0.2739 | -7.36% |
| spot → kalshi-hourly probit | 5 | 379 | 0.2012 | 1.0000 | 1.9381 | 1.35% | 0.2744 | 0.0965 | -3.92% |
| kalshi-hourly probit → spot | 15 | 307 | 0.1383 | 1.0000 | -9.9686 | 6.89% | 0.0027 | 0.2723 | -35.53% |
| spot → kalshi-hourly probit | 15 | 299 | 0.2731 | 1.0000 | 11.7379 | 5.60% | 0.0141 | 0.0364 | -31.94% |
| poly-noon median → spot | 1 | 2878 | 0.0680 | 1.0000 | -0.0411 | 0.15% | 0.2087 | 0.0801 | 0.30% |
| spot → poly-noon median | 1 | 2876 | 0.0e+0 | 0.0e+0 | 0.6118 | 38.84% | 0.0e+0 | 0.0e+0 | 55.06% |
| poly-noon median → spot | 5 | 2870 | 0.9284 | 1.0000 | 0.0089 | 0.05% | 0.9923 | 0.2201 | -0.07% |
| spot → poly-noon median | 5 | 2868 | 0.0e+0 | 0.0e+0 | 1.6034 | 49.51% | 0.0e+0 | 0.0e+0 | 50.34% |
| poly-noon median → spot | 15 | 2850 | 0.0518 | 1.0000 | 0.5441 | 1.20% | 0.0598 | 0.0191 | -0.58% |
| spot → poly-noon median | 15 | 2848 | 0.0e+0 | 0.0e+0 | 2.2429 | 50.11% | 0.0e+0 | 0.0e+0 | 48.72% |
| poly-noon probit → spot | 1 | 2872 | 0.0328 | 0.8849 | -0.0505 | 0.27% | 0.1355 | 0.0615 | 0.52% |
| spot → poly-noon probit | 1 | 2869 | 0.0e+0 | 0.0e+0 | 0.6739 | 40.01% | 0.0e+0 | 0.0e+0 | 48.67% |
| poly-noon probit → spot | 5 | 2862 | 0.8450 | 1.0000 | -0.0202 | 0.09% | 0.9381 | 0.0253 | -0.75% |
| spot → poly-noon probit | 5 | 2860 | 0.0e+0 | 0.0e+0 | 1.8834 | 52.25% | 0.0e+0 | 0.0e+0 | 53.69% |
| poly-noon probit → spot | 15 | 2842 | 0.2705 | 1.0000 | 0.4388 | 1.23% | 0.3108 | 0.0006 | -2.06% |
| spot → poly-noon probit | 15 | 2840 | 0.0e+0 | 0.0e+0 | 3.0709 | 53.66% | 0.0e+0 | 0.0e+0 | 53.70% |
| kalshi-daily median → poly-noon median | 1 | 2573 | 0.0e+0 | 0.0e+0 | 0.7159 | 43.12% | 0.0e+0 | 0.0e+0 | 46.47% |
| poly-noon median → kalshi-daily median | 1 | 2574 | 0.6044 | 1.0000 | -0.0126 | 0.02% | 0.9629 | 0.2528 | -0.01% |
| kalshi-daily median → poly-noon median | 5 | 2561 | 0.0e+0 | 0.0e+0 | 1.4849 | 49.06% | 0.0e+0 | 0.0e+0 | 48.27% |
| poly-noon median → kalshi-daily median | 5 | 2562 | 0.7157 | 1.0000 | 0.0165 | 0.19% | 0.5843 | 0.7690 | -0.47% |
| kalshi-daily median → poly-noon median | 15 | 2531 | 0.0e+0 | 0.0e+0 | 1.9310 | 48.98% | 0.0e+0 | 0.0e+0 | 45.59% |
| poly-noon median → kalshi-daily median | 15 | 2532 | 0.2933 | 1.0000 | 0.5438 | 0.93% | 0.3444 | 0.3051 | -0.56% |

## 5. Method notes

- **Ladders and roll.** kalshi-daily uses the next 5pm-ET KXBTCD ladder from 25h to 1h before its fixing ([T−25h, T−1h)); the next ladder opens exactly at T−1h, so the series is continuous, with one roll per day at 21:00 UTC. poly-noon uses the next noon-ET Polymarket ladder on [T−25h, T−1h) (roll at 16:00 UTC). kalshi-hourly uses hourly ladders on [T−55m, T−1m], sampled on UTC hours divisible by 6 (hour % 6 = 0, 5pm ET excluded). Every change is computed within one ladder; the minute that crosses a roll is dropped, and Granger lags/HAC windows never span a NaN.
- **Strike selection.** Kalshi strikes within ±4% (daily) / ±1% (hourly) of the Coinbase low/high over the ladder's segment were fetched (the 0.5 crossing is always well inside that band); all 11 Polymarket strikes were fetched.
- **Quotes.** Kalshi: yes bid/ask closes of 1-minute candles (emitted only when the book or a trade changes, so as-of forward fill is the true state); a one-sided quote makes that strike missing. Polymarket: displayed price (no bid/ask history), as-of with a 5-minute staleness cap.
- **Implied price.** Isotonic (PAVA) monotone P(above K), then (a) median = linear interpolation of the 0.5 crossing (bracket ≤ 2 spacings), (b) probit = centre of a weighted probit line through strikes with P in [0.02, 0.98]. The probit centre uses more strikes and is less exposed to the 1¢ tick on the two bracketing strikes, but on Polymarket's $2000 grid it often rests on 2 strikes.
- **Spot.** Coinbase BTC-USD 1-minute close (bar end time, value known at the bar end); as-of with a 2-minute staleness cap. Kalshi settles on CF BRTI (a multi-exchange index that includes Coinbase); Polymarket on Binance BTC/USDT.

