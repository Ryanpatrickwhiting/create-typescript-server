/**
 * Upper-tail / two-sided p-values for the reference distributions used in src/stats.
 * Implemented with regularized incomplete beta/gamma functions (via jstat) rather than
 * `1 - cdf`, so that small p-values keep their relative precision.
 */
import jStat from "jstat";

function checkDf(df: number, name: string): void {
  if (!(df > 0) || !Number.isFinite(df)) throw new Error(`${name}: degrees of freedom must be a positive finite number, got ${df}`);
}

/** Two-sided p-value of a Student-t statistic: P(|T_df| >= |t|) = I_{df/(df+t^2)}(df/2, 1/2). */
export function tTwoSidedP(t: number, df: number): number {
  checkDf(df, "tTwoSidedP");
  if (Number.isNaN(t)) return NaN;
  if (!Number.isFinite(t)) return 0;
  return clamp01(jStat.ibeta(df / (df + t * t), df / 2, 0.5));
}

/** Upper-tail p-value of an F statistic: P(F_{d1,d2} >= f) = I_{d2/(d2+d1 f)}(d2/2, d1/2). */
export function fUpperP(f: number, d1: number, d2: number): number {
  checkDf(d1, "fUpperP(d1)");
  checkDf(d2, "fUpperP(d2)");
  if (Number.isNaN(f)) return NaN;
  if (f <= 0) return 1;
  if (!Number.isFinite(f)) return 0;
  return clamp01(jStat.ibeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2));
}

/** Upper-tail p-value of a chi-square statistic: P(X^2_df >= x) = 1 - P(df/2, x/2). */
export function chi2UpperP(x: number, df: number): number {
  checkDf(df, "chi2UpperP");
  if (Number.isNaN(x)) return NaN;
  if (x <= 0) return 1;
  if (!Number.isFinite(x)) return 0;
  return clamp01(1 - jStat.lowRegGamma(df / 2, x / 2));
}

/** Standard normal CDF. */
export function normCdf(z: number): number {
  return jStat.normal.cdf(z, 0, 1);
}

/** Two-sided normal p-value P(|Z| >= |z|), computed from the upper tail for precision. */
export function normTwoSidedP(z: number): number {
  if (Number.isNaN(z)) return NaN;
  return clamp01(2 * jStat.normal.cdf(-Math.abs(z), 0, 1));
}

/** Standard normal quantile. */
export function normInv(p: number): number {
  return jStat.normal.inv(p, 0, 1);
}

/** log Gamma. */
export function gammaln(x: number): number {
  return jStat.gammaln(x);
}

/**
 * Exact two-sided binomial test of H0: P(success) = 1/2 (the sign test).
 * p = min(1, 2 * P(X <= min(k, n-k))), X ~ Bin(n, 1/2). Computed in log space (safe for large n).
 */
export function binomTwoSidedHalfP(k: number, n: number): number {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || k > n) throw new Error(`binomTwoSidedHalfP: invalid k=${k}, n=${n}`);
  if (n === 0) return 1;
  const m = Math.min(k, n - k);
  const lnHalfN = -n * Math.LN2;
  const lnFactN = gammaln(n + 1);
  let tail = 0;
  for (let i = 0; i <= m; i++) tail += Math.exp(lnFactN - gammaln(i + 1) - gammaln(n - i + 1) + lnHalfN);
  return Math.min(1, 2 * tail);
}

function clamp01(p: number): number {
  return p < 0 ? 0 : p > 1 ? 1 : p;
}
