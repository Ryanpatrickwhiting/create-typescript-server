/**
 * Ordinary least squares with classical and Newey–West (HAC) standard errors.
 *
 * Model: y = X b + e, X is n x k (including the intercept column when `intercept` is true).
 * Estimation uses Householder QR on X (see linalg.ts), so the normal equations are never formed;
 * a rank-deficient design throws.
 *
 * Classical covariance:  V = s^2 (X'X)^{-1},  s^2 = SSR / (n - k).
 * Newey–West (1987) HAC: V = c * (X'X)^{-1} S (X'X)^{-1},
 *   S = sum_t e_t^2 x_t x_t' + sum_{l=1}^{L} w_l sum_{t=l+1}^{n} e_t e_{t-l} (x_t x_{t-l}' + x_{t-l} x_t'),
 *   w_l = 1 - l/(L+1) (Bartlett kernel), c = n/(n-k) small-sample factor (default on; as Stata `newey`).
 * Automatic lag (Newey & West 1994 rule of thumb): L = floor(4 (n/100)^(2/9)).
 * t-statistics use the Student-t(n-k) reference for both covariance estimators.
 *
 * IMPORTANT: HAC treats rows as consecutive in time. If rows were dropped (NaN gaps, closed
 * sessions), autocovariances are computed across the gap as if adjacent — usually harmless for
 * sparse gaps, but be aware.
 */
import { tTwoSidedP } from "./dist.js";
import { invertSPD, qrLeastSquares, type Mat } from "./linalg.js";

export interface OlsOptions {
  /** Prepend a column of ones (default true). Its coefficient is named "const". */
  intercept?: boolean;
  /** Names for the columns of X (excluding the intercept). */
  names?: string[];
  /**
   * HAC configuration. `false` skips HAC (saves O(n k^2 L) work). `lag` = Bartlett truncation lag L
   * (default automatic floor(4 (n/100)^(2/9))). `smallSample` applies n/(n-k) (default true).
   */
  hac?: false | { lag?: number; smallSample?: boolean };
}

export interface OlsResult {
  names: string[];
  beta: number[];
  /** Classical (homoskedastic, uncorrelated errors) inference. */
  se: number[];
  t: number[];
  p: number[];
  cov: Mat;
  /** Newey–West HAC inference (NaN arrays / null when hac=false). */
  seHAC: number[];
  tHAC: number[];
  pHAC: number[];
  covHAC: Mat | null;
  hacLag: number;
  r2: number;
  adjR2: number;
  residuals: Float64Array;
  fitted: Float64Array;
  /** Number of observations. */
  n: number;
  /** Number of estimated coefficients (incl. intercept). */
  k: number;
  /** Residual degrees of freedom n - k. */
  dfResid: number;
  ssr: number;
  /** s^2 = SSR/(n-k). */
  sigma2: number;
}

/** Newey–West (1994) rule-of-thumb lag: floor(4 (n/100)^(2/9)). */
export function neweyWestAutoLag(n: number): number {
  return Math.floor(4 * Math.pow(n / 100, 2 / 9));
}

/**
 * OLS of y on the given regressor columns. All inputs must be finite (use align.dropNaNRows or
 * the lagged-design builders first); NaN/Infinity throw.
 */
export function ols(y: ArrayLike<number>, X: ArrayLike<number>[], opts: OlsOptions = {}): OlsResult {
  const intercept = opts.intercept ?? true;
  const n = y.length;
  const cols: ArrayLike<number>[] = [];
  const names: string[] = [];
  if (intercept) {
    cols.push(new Float64Array(n).fill(1));
    names.push("const");
  }
  X.forEach((c, j) => {
    if (c.length !== n) throw new Error(`ols: regressor ${opts.names?.[j] ?? j} has length ${c.length}, y has ${n}`);
    cols.push(c);
    names.push(opts.names?.[j] ?? `x${j}`);
  });
  const k = cols.length;
  for (let i = 0; i < n; i++) if (!Number.isFinite(y[i])) throw new Error(`ols: y[${i}] is not finite (${y[i]}); drop NaN rows first`);
  cols.forEach((c, j) => {
    for (let i = 0; i < n; i++) if (!Number.isFinite(c[i])) throw new Error(`ols: regressor ${names[j]}[${i}] is not finite (${c[i]}); drop NaN rows first`);
  });
  if (n <= k) throw new Error(`ols: need n > k for residual degrees of freedom (n=${n}, k=${k})`);

  const { beta, xtxInv } = qrLeastSquares(cols, y, 1e-10, names);
  const fitted = new Float64Array(n);
  for (let j = 0; j < k; j++) {
    const c = cols[j], b = beta[j];
    for (let i = 0; i < n; i++) fitted[i] += b * c[i];
  }
  const residuals = new Float64Array(n);
  let ssr = 0, ybar = 0;
  for (let i = 0; i < n; i++) {
    residuals[i] = y[i] - fitted[i];
    ssr += residuals[i] * residuals[i];
    ybar += y[i];
  }
  ybar /= n;
  let sst = 0;
  for (let i = 0; i < n; i++) sst += (y[i] - ybar) ** 2;
  const dfResid = n - k;
  const sigma2 = ssr / dfResid;
  // R^2: centered if intercept present, otherwise uncentered (standard convention).
  let r2: number;
  if (intercept) r2 = sst > 0 ? 1 - ssr / sst : NaN;
  else {
    let syy = 0;
    for (let i = 0; i < n; i++) syy += y[i] * y[i];
    r2 = syy > 0 ? 1 - ssr / syy : NaN;
  }
  const adjR2 = 1 - (1 - r2) * ((intercept ? n - 1 : n) / dfResid);

  const cov = xtxInv.map((row) => row.map((v) => v * sigma2));
  const se = cov.map((row, i) => Math.sqrt(row[i]));
  const t = Array.from(beta, (b, i) => b / se[i]);
  const p = Array.from(t, (ti) => tTwoSidedP(ti, dfResid));

  let covHAC: Mat | null = null;
  let hacLag = NaN;
  let seHAC = new Array<number>(k).fill(NaN), tHAC = seHAC.slice(), pHAC = seHAC.slice();
  if (opts.hac !== false) {
    hacLag = opts.hac?.lag ?? neweyWestAutoLag(n);
    if (!Number.isInteger(hacLag) || hacLag < 0) throw new Error(`ols: HAC lag must be a non-negative integer, got ${hacLag}`);
    if (hacLag >= n) throw new Error(`ols: HAC lag ${hacLag} >= n=${n}`);
    const S = neweyWestMeat(cols, residuals, hacLag);
    const c = (opts.hac?.smallSample ?? true) ? n / dfResid : 1;
    const sand = sandwich(xtxInv, S);
    covHAC = sand.map((row) => row.map((v) => v * c));
    seHAC = covHAC.map((row, i) => Math.sqrt(row[i]));
    tHAC = Array.from(beta, (b, i) => b / seHAC[i]);
    pHAC = tHAC.map((ti) => tTwoSidedP(ti, dfResid));
  }

  return {
    names, beta: Array.from(beta), se, t, p, cov, seHAC, tHAC, pHAC, covHAC, hacLag,
    r2, adjR2, residuals, fitted, n, k, dfResid, ssr, sigma2,
  };
}

/** Bartlett-weighted long-run covariance S of the scores u_t = e_t x_t (unscaled sums, not /n). */
export function neweyWestMeat(cols: ArrayLike<number>[], e: ArrayLike<number>, lag: number): Mat {
  const k = cols.length, n = e.length;
  const U: Float64Array[] = cols.map((c) => {
    const u = new Float64Array(n);
    for (let i = 0; i < n; i++) u[i] = c[i] * e[i];
    return u;
  });
  const S: Mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let a = 0; a < k; a++)
    for (let b = a; b < k; b++) {
      let s = 0;
      const ua = U[a], ub = U[b];
      for (let i = 0; i < n; i++) s += ua[i] * ub[i];
      S[a][b] += s;
      if (b !== a) S[b][a] += s;
    }
  for (let l = 1; l <= lag; l++) {
    const w = 1 - l / (lag + 1);
    for (let a = 0; a < k; a++)
      for (let b = 0; b < k; b++) {
        // Gamma_l[a][b] = sum_t u_{t,a} u_{t-l,b};  S += w (Gamma_l + Gamma_l')
        let s = 0;
        const ua = U[a], ub = U[b];
        for (let i = l; i < n; i++) s += ua[i] * ub[i - l];
        S[a][b] += w * s;
        S[b][a] += w * s;
      }
  }
  return S;
}

function sandwich(B: Mat, M: Mat): Mat {
  const k = B.length;
  const BM: Mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let i = 0; i < k; i++) for (let m = 0; m < k; m++) { const v = B[i][m]; for (let j = 0; j < k; j++) BM[i][j] += v * M[m][j]; }
  const out: Mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let i = 0; i < k; i++) for (let m = 0; m < k; m++) { const v = BM[i][m]; for (let j = 0; j < k; j++) out[i][j] += v * B[m][j]; }
  // symmetrize against round-off
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) { const s = (out[i][j] + out[j][i]) / 2; out[i][j] = s; out[j][i] = s; }
  return out;
}

/**
 * Wald test of the linear restrictions R b = r using coefficient covariance V:
 *   W = (R b - r)' (R V R')^{-1} (R b - r)  ~  chi^2(q) asymptotically, q = rows of R.
 * Indices-based convenience: pass `indices` to test b[indices] = 0 jointly.
 */
export function waldZero(beta: ArrayLike<number>, V: Mat, indices: number[]): { stat: number; df: number } {
  const q = indices.length;
  if (q === 0) throw new Error("waldZero: no restrictions");
  const sub: Mat = indices.map((i) => indices.map((j) => V[i][j]));
  const inv = invertSPD(sub);
  const b = indices.map((i) => beta[i]);
  let stat = 0;
  for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) stat += b[i] * inv[i][j] * b[j];
  return { stat, df: q };
}
