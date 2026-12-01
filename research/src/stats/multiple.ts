/**
 * Multiple-testing adjustments and the moving-block bootstrap.
 *
 * NaN p-values are passed through as NaN and excluded from the family size m.
 */
import { mulberry32, randInt } from "./random.js";

export { mulberry32, gaussian, type Rng } from "./random.js";

function validate(p: ArrayLike<number>): number[] {
  const idx: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const v = p[i];
    if (Number.isNaN(v)) continue;
    if (!(v >= 0 && v <= 1)) throw new Error(`p-value out of [0,1] at index ${i}: ${v}`);
    idx.push(i);
  }
  return idx;
}

/**
 * Holm (1979) step-down adjusted p-values (controls FWER under arbitrary dependence):
 * sort ascending p_(1) <= ... <= p_(m); adj_(i) = max_{j<=i} min(1, (m - j + 1) p_(j)).
 * Returned in the input order.
 */
export function holm(p: ArrayLike<number>): number[] {
  const idx = validate(p);
  const m = idx.length;
  const out = Array.from({ length: p.length }, () => NaN);
  const ord = idx.slice().sort((a, b) => p[a] - p[b]);
  let running = 0;
  ord.forEach((i, j) => {
    running = Math.max(running, Math.min(1, (m - j) * p[i]));
    out[i] = running;
  });
  return out;
}

/**
 * Benjamini–Hochberg (1995) step-up adjusted p-values ("q-values", controls FDR under independence
 * or positive regression dependence): adj_(i) = min_{j>=i} min(1, m p_(j) / j). Input order.
 */
export function benjaminiHochberg(p: ArrayLike<number>): number[] {
  const idx = validate(p);
  const m = idx.length;
  const out = Array.from({ length: p.length }, () => NaN);
  const ord = idx.slice().sort((a, b) => p[a] - p[b]);
  let running = 1;
  for (let j = m - 1; j >= 0; j--) {
    const i = ord[j];
    running = Math.min(running, Math.min(1, (m * p[i]) / (j + 1)));
    out[i] = running;
  }
  return out;
}

export interface BlockBootstrapOptions {
  /** Block length in observations (>= 1). A common starting point is ~ n^(1/3); must exceed the longest lag the statistic uses. */
  blockLength: number;
  /** Number of bootstrap replications (default 999). */
  replications?: number;
  /** PRNG seed (default 1). Same seed => identical results. */
  seed?: number;
  /** CI level (default 0.95). */
  level?: number;
}

export interface BootstrapResult {
  /** Statistic on the original data. */
  estimate: number;
  /** Finite bootstrap replicates (sorted ascending). */
  replicates: number[];
  /** Replicates where the statistic returned NaN/Infinity (dropped). */
  failed: number;
  /** Bootstrap standard error (sd of replicates). */
  se: number;
  /** mean(replicates) - estimate. */
  bias: number;
  /** Percentile interval [lo, hi] at `level`. */
  ci: [number, number];
  level: number;
}

/**
 * Moving-block bootstrap (Künsch 1989) for a statistic of PAIRED series. All series are resampled
 * with the SAME block start indices, preserving contemporaneous and (within-block) lead-lag
 * dependence. Each replicate concatenates blocks of length `blockLength` starting at uniform
 * positions in [0, n - blockLength], truncated to length n. Blocks may contain NaN (they are copied
 * as-is; the statistic must handle them). Block joins create artificial discontinuities: dependence
 * at lags comparable to blockLength is underestimated.
 *
 * Returns the percentile CI. Note: this is a CI around the estimate, not a test under H0; to test
 * "no lead-lag", check whether the CI excludes the null value (e.g. GG = 0.5 is NOT a no-discovery
 * null; choose the null carefully).
 */
export function movingBlockBootstrap(
  series: ArrayLike<number>[],
  statistic: (cols: Float64Array[]) => number,
  opts: BlockBootstrapOptions,
): BootstrapResult {
  if (series.length === 0) throw new Error("movingBlockBootstrap: no series");
  const n = series[0].length;
  for (const s of series) if (s.length !== n) throw new Error("movingBlockBootstrap: series lengths differ");
  const L = opts.blockLength;
  if (!Number.isInteger(L) || L < 1 || L > n) throw new Error(`movingBlockBootstrap: blockLength must be an integer in [1, n], got ${L}`);
  const B = opts.replications ?? 999;
  const level = opts.level ?? 0.95;
  if (!(level > 0 && level < 1)) throw new Error("movingBlockBootstrap: level must be in (0,1)");
  const rng = mulberry32(opts.seed ?? 1);
  const original = series.map((s) => Float64Array.from(s));
  const estimate = statistic(original);
  const reps: number[] = [];
  let failed = 0;
  const nStarts = n - L + 1;
  const bufs = series.map(() => new Float64Array(n));
  for (let b = 0; b < B; b++) {
    let pos = 0;
    while (pos < n) {
      const s0 = randInt(rng, nStarts);
      const len = Math.min(L, n - pos);
      for (let c = 0; c < series.length; c++) bufs[c].set(original[c].subarray(s0, s0 + len), pos);
      pos += len;
    }
    const v = statistic(bufs.map((x) => Float64Array.from(x)));
    if (Number.isFinite(v)) reps.push(v);
    else failed++;
  }
  if (reps.length < 2) throw new Error(`movingBlockBootstrap: statistic failed on ${failed} of ${B} replicates`);
  reps.sort((a, b) => a - b);
  const mean = reps.reduce((s, v) => s + v, 0) / reps.length;
  const se = Math.sqrt(reps.reduce((s, v) => s + (v - mean) ** 2, 0) / (reps.length - 1));
  const alpha = (1 - level) / 2;
  return { estimate, replicates: reps, failed, se, bias: mean - estimate, ci: [quantile(reps, alpha), quantile(reps, 1 - alpha)], level };
}

/** Linear-interpolation quantile (type 7) of an ascending-sorted array. */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const h = (sorted.length - 1) * q;
  const lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}
