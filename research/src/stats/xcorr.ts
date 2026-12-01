/**
 * Cross-correlation of two (stationary) return series on a common grid.
 *
 * LAG CONVENTION: r(k) = corr(x_t, y_{t+k}).
 *   k > 0  : x at time t is correlated with y LATER  => x LEADS y by k steps.
 *   k < 0  : y leads x by |k| steps.
 *   k = 0  : contemporaneous (same grid interval) co-movement — no lead-lag information.
 *
 * Each r(k) is the Pearson correlation over the pairs (x_t, y_{t+k}) where both are finite
 * (pairwise-complete), with its own n_k.
 *
 * Standard errors under H0 "no cross-correlation at any lag":
 *   "white": SE = 1/sqrt(n_k) — valid when at least one series is white noise.
 *   "bartlett": SE^2 = (1/n_k) sum_{j=-M..M} rho_xx(j) rho_yy(j) (Bartlett 1946; Box & Jenkins),
 *     valid when x and y are independent but each may be autocorrelated (e.g. stale-quote returns,
 *     bid-ask bounce). Autocorrelation in both series inflates the naive bands' false-positive rate.
 * With 2L+1 lags examined, several will cross 95% bands by chance; adjust (multiple.ts) or use the
 * Granger tests for a single joint test.
 */
import { normTwoSidedP } from "./dist.js";
import { assertSameLength } from "./lagged.js";

export interface XcorrOptions {
  /** SE method (default "white"). */
  se?: "white" | "bartlett";
  /** Truncation M for the Bartlett sum (default min(floor(n/4), floor(10 log10 n))). */
  bartlettM?: number;
  /** Two-sided critical value for the bands (default 1.96). */
  z?: number;
}

export interface XcorrResult {
  /** Lags -L..L. */
  lags: number[];
  /** r(k) = corr(x_t, y_{t+k}). */
  r: number[];
  /** Pairs used at each lag. */
  n: number[];
  /** SE at each lag under H0 (method per options). */
  se: number[];
  /** Band half-width z * se. */
  band: number[];
  /** Two-sided normal p-value of r(k)/se(k) (per-lag; NOT multiplicity-adjusted). */
  pValue: number[];
  /** Lag with largest |r| (ties: smallest |lag|). */
  peakLag: number;
  peakR: number;
  seMethod: "white" | "bartlett";
}

/** Pearson correlation of x[i] and y[i + k] over pairwise-complete pairs. */
function corrAtLag(x: ArrayLike<number>, y: ArrayLike<number>, k: number): { r: number; n: number } {
  const n = x.length;
  let m = 0, sx = 0, sy = 0;
  const i0 = Math.max(0, -k), i1 = Math.min(n, n - k);
  for (let i = i0; i < i1; i++) {
    const a = x[i], b = y[i + k];
    if (Number.isFinite(a) && Number.isFinite(b)) { m++; sx += a; sy += b; }
  }
  if (m < 3) return { r: NaN, n: m };
  const mx = sx / m, my = sy / m;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = i0; i < i1; i++) {
    const a = x[i], b = y[i + k];
    if (Number.isFinite(a) && Number.isFinite(b)) { const da = a - mx, db = b - my; sxx += da * da; syy += db * db; sxy += da * db; }
  }
  return { r: sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN, n: m };
}

/** Autocorrelation function rho(0..M) using pairwise-complete Pearson correlations. */
export function acf(x: ArrayLike<number>, maxLag: number): number[] {
  const out: number[] = [];
  for (let k = 0; k <= maxLag; k++) out.push(k === 0 ? 1 : corrAtLag(x, x, k).r);
  return out;
}

/** Cross-correlogram at lags -maxLag..maxLag. Throws on length mismatch or < 30 complete pairs. */
export function crossCorrelation(x: ArrayLike<number>, y: ArrayLike<number>, maxLag: number, opts: XcorrOptions = {}): XcorrResult {
  assertSameLength(x, y, "crossCorrelation");
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new Error(`crossCorrelation: maxLag must be a non-negative integer`);
  if (maxLag >= x.length - 3) throw new Error(`crossCorrelation: maxLag ${maxLag} too large for length ${x.length}`);
  const method = opts.se ?? "white";
  const z = opts.z ?? 1.96;
  const n0 = corrAtLag(x, y, 0).n;
  if (n0 < 30) throw new Error(`crossCorrelation: only ${n0} complete pairs; need >= 30`);
  let bartlettFactor = 1;
  if (method === "bartlett") {
    const M = opts.bartlettM ?? Math.max(1, Math.min(Math.floor(n0 / 4), Math.floor(10 * Math.log10(n0))));
    const ax = acf(x, M), ay = acf(y, M);
    let s = 1;
    for (let j = 1; j <= M; j++) if (Number.isFinite(ax[j]) && Number.isFinite(ay[j])) s += 2 * ax[j] * ay[j];
    bartlettFactor = Math.max(s, 0);
  }
  const lags: number[] = [], r: number[] = [], n: number[] = [], se: number[] = [], band: number[] = [], pValue: number[] = [];
  for (let k = -maxLag; k <= maxLag; k++) {
    const c = corrAtLag(x, y, k);
    const s = Math.sqrt(bartlettFactor / c.n);
    lags.push(k); r.push(c.r); n.push(c.n); se.push(s); band.push(z * s); pValue.push(normTwoSidedP(c.r / s));
  }
  let peak = maxLag; // index of lag 0
  for (let i = 0; i < r.length; i++) {
    if (!Number.isFinite(r[i])) continue;
    const better = Math.abs(r[i]) > Math.abs(r[peak]) || (Math.abs(r[i]) === Math.abs(r[peak]) && Math.abs(lags[i]) < Math.abs(lags[peak]));
    if (!Number.isFinite(r[peak]) || better) peak = i;
  }
  return { lags, r, n, se, band, pValue, peakLag: lags[peak], peakR: r[peak], seMethod: method };
}

export interface LeadLagRatio {
  /** sum_{k=1..L} r(k)^2 : evidence that x leads y. */
  sumSqPositive: number;
  /** sum_{k=1..L} r(-k)^2 : evidence that y leads x. */
  sumSqNegative: number;
  /** LLR = sumSqPositive / sumSqNegative; > 1 => x leads y (Huth & Abergel 2014). */
  ratio: number;
}

/**
 * Lead-lag ratio from a cross-correlogram (lag 0 excluded). A descriptive statistic with no
 * built-in test; use a block bootstrap (multiple.ts) for a CI, and note that under no lead-lag the
 * ratio fluctuates around 1 with large variance when correlations are small.
 */
export function leadLagRatio(xc: XcorrResult, maxLag?: number): LeadLagRatio {
  const L = maxLag ?? Math.max(...xc.lags);
  let pos = 0, neg = 0;
  xc.lags.forEach((k, i) => {
    const v = xc.r[i];
    if (!Number.isFinite(v)) return;
    if (k >= 1 && k <= L) pos += v * v;
    else if (k <= -1 && k >= -L) neg += v * v;
  });
  return { sumSqPositive: pos, sumSqNegative: neg, ratio: pos / neg };
}
