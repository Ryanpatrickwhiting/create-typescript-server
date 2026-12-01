/**
 * Granger-causality tests for two STATIONARY series on a common regular grid (use returns or
 * differences, never price levels — levels give spurious results).
 *
 * Test "x Granger-causes y" (x -> y) with p lags:
 *   unrestricted: y_t = c + sum_{i=1..p} a_i y_{t-i} + sum_{i=1..p} b_i x_{t-i} + e_t
 *   restricted:   y_t = c + sum_{i=1..p} a_i y_{t-i} + u_t
 *   H0: b_1 = ... = b_p = 0.
 * Contemporaneous x_t is NOT included: co-movement within the same grid interval is invisible to
 * this test (it is measured by xcorr at lag 0). Finer grids reveal more lead-lag; coarser grids
 * push it into lag 0.
 *
 * F test (homoskedastic errors): F = ((SSR_r - SSR_u)/p) / (SSR_u/(n - 2p - 1)) ~ F(p, n - 2p - 1),
 * n = number of usable rows (both models are fit on the SAME rows).
 * HAC Wald (robust to heteroskedasticity/autocorrelation, recommended for high-frequency returns
 * with volatility clustering): W = b' V_HAC(b)^{-1} b ~ chi^2(p) asymptotically, using the
 * Newey–West covariance of the unrestricted model.
 *
 * Rows where y_t or any lag is NaN are dropped after lagging (gaps are never bridged).
 */
import { chi2UpperP, fUpperP } from "./dist.js";
import { assertSameLength, buildLagged, lagTerms } from "./lagged.js";
import { ols, waldZero } from "./ols.js";

export interface GrangerOptions {
  /** Newey–West lag for the HAC Wald test (default automatic). */
  hacLag?: number;
}

export interface GrangerResult {
  /** Human-readable direction, e.g. "x -> y". */
  direction: string;
  p: number;
  /** Usable observations. */
  n: number;
  F: number;
  df1: number;
  df2: number;
  pValue: number;
  /** HAC-robust Wald chi-square statistic, df = p. */
  wald: number;
  waldDf: number;
  waldPValue: number;
  hacLag: number;
  /** Coefficients b_1..b_p on the lags of the cause series (b_i on x_{t-i}). */
  causeLagCoefs: number[];
  /** Their HAC standard errors. */
  causeLagSeHAC: number[];
  /** Sum of b_i (cumulative impact, same units ratio as y/x). */
  sumCauseCoefs: number;
  r2Restricted: number;
  r2Unrestricted: number;
}

/** Test x -> y (x Granger-causes y). Throws on length mismatch, p < 1, or too few rows. */
export function granger(x: ArrayLike<number>, y: ArrayLike<number>, p: number, opts: GrangerOptions = {}, labels: [string, string] = ["x", "y"]): GrangerResult {
  assertSameLength(x, y, "granger");
  if (!Number.isInteger(p) || p < 1) throw new Error(`granger: lag order p must be an integer >= 1, got ${p}`);
  const [lx, ly] = labels;
  const d = buildLagged(y, [...lagTerms(y, p, ly), ...lagTerms(x, p, lx)]);
  const n = d.rows.length;
  const kU = 2 * p + 1;
  if (n < kU + 10) throw new Error(`granger(${lx} -> ${ly}, p=${p}): only ${n} usable rows after lagging/NaN removal; need at least ${kU + 10}`);
  const unres = ols(d.y, d.X, { names: d.names, hac: opts.hacLag === undefined ? {} : { lag: opts.hacLag } });
  const res = ols(d.y, d.X.slice(0, p), { names: d.names.slice(0, p), hac: false });
  const df1 = p, df2 = n - kU;
  const F = ((res.ssr - unres.ssr) / df1) / (unres.ssr / df2);
  const idx = Array.from({ length: p }, (_, i) => 1 + p + i); // const, y lags, then x lags
  const w = waldZero(unres.beta, unres.covHAC!, idx);
  const coefs = idx.map((i) => unres.beta[i]);
  return {
    direction: `${lx} -> ${ly}`,
    p, n, F, df1, df2,
    pValue: fUpperP(F, df1, df2),
    wald: w.stat, waldDf: w.df, waldPValue: chi2UpperP(w.stat, w.df),
    hacLag: unres.hacLag,
    causeLagCoefs: coefs,
    causeLagSeHAC: idx.map((i) => unres.seHAC[i]),
    sumCauseCoefs: coefs.reduce((a, b) => a + b, 0),
    r2Restricted: res.r2, r2Unrestricted: unres.r2,
  };
}

export interface LagSelection {
  p: number;
  /** BIC for p = 1..maxLag (index 0 is p=1). */
  bic: number[];
  /** Common number of rows used for every candidate (rows with t >= maxLag). */
  n: number;
}

/**
 * Select the bivariate VAR lag order by BIC over p = 1..maxLag, every candidate fit on the SAME rows
 * (t >= maxLag, all of x, y and their maxLag lags finite) so criteria are comparable:
 *   BIC(p) = n ln det(Sigma_p) + K_p ln n,  Sigma_p = ML residual covariance (divided by n),
 *   K_p = 2 (2p + 1) coefficients in the two equations.
 * Caveat: testing at a data-selected p is a pre-test procedure; report robustness across p.
 */
export function selectLagBIC(x: ArrayLike<number>, y: ArrayLike<number>, maxLag: number): LagSelection {
  assertSameLength(x, y, "selectLagBIC");
  if (!Number.isInteger(maxLag) || maxLag < 1) throw new Error(`selectLagBIC: maxLag must be an integer >= 1`);
  const full = buildLagged(y, [{ x, lag: 0, name: "x" }, ...lagTerms(y, maxLag, "y"), ...lagTerms(x, maxLag, "x")]);
  const n = full.rows.length;
  if (n < 2 * (2 * maxLag + 1) + 10) throw new Error(`selectLagBIC: only ${n} usable rows for maxLag=${maxLag}`);
  const yv = full.y, xv = full.X[0];
  const yl = full.X.slice(1, 1 + maxLag), xl = full.X.slice(1 + maxLag);
  const bic: number[] = [];
  for (let p = 1; p <= maxLag; p++) {
    const X = [...yl.slice(0, p), ...xl.slice(0, p)];
    const ey = ols(yv, X, { hac: false }).residuals;
    const ex = ols(xv, X, { hac: false }).residuals;
    let syy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { syy += ey[i] * ey[i]; sxx += ex[i] * ex[i]; sxy += ex[i] * ey[i]; }
    const det = (syy / n) * (sxx / n) - (sxy / n) ** 2;
    bic.push(n * Math.log(det) + 2 * (2 * p + 1) * Math.log(n));
  }
  let best = 0;
  for (let i = 1; i < bic.length; i++) if (bic[i] < bic[best]) best = i;
  return { p: best + 1, bic, n };
}

export interface GrangerBothWays {
  p: number;
  lagSelection?: LagSelection;
  /** H0: x does not Granger-cause y. */
  xToY: GrangerResult;
  /** H0: y does not Granger-cause x. */
  yToX: GrangerResult;
}

/**
 * Granger tests in both directions with a common lag order. `p` may be a number or "bic" (then
 * `maxLag` is required and the order is chosen by selectLagBIC). Labels name x and y in output.
 * The two p-values are two tests: adjust for multiplicity (multiple.ts) when scanning many pairs.
 */
export function grangerBothWays(
  x: ArrayLike<number>, y: ArrayLike<number>, p: number | "bic",
  opts: GrangerOptions & { maxLag?: number; labels?: [string, string] } = {},
): GrangerBothWays {
  let lagSelection: LagSelection | undefined;
  let order: number;
  if (p === "bic") {
    if (opts.maxLag === undefined) throw new Error('grangerBothWays: p="bic" requires opts.maxLag');
    lagSelection = selectLagBIC(x, y, opts.maxLag);
    order = lagSelection.p;
  } else order = p;
  const [lx, ly] = opts.labels ?? ["x", "y"];
  return {
    p: order,
    lagSelection,
    xToY: granger(x, y, order, opts, [lx, ly]),
    yToX: granger(y, x, order, opts, [ly, lx]),
  };
}
