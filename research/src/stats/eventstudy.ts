/**
 * Event study of WHICH series reacts first to scheduled news (CPI 13:30 UTC, FOMC 18:00 UTC, ...).
 *
 * For event time e and each series s (levels on a common, ascending grid; NaN = missing):
 *   base  = value at the last grid point with ts <= e - pre          (as-of, no look-ahead)
 *   end   = value at the last grid point with ts <= e + post
 *   move  = f(end) - f(base),  f = identity ("diff", for probabilities / yields) or ln ("log")
 *   progress at grid point t (base..end window): q_t = (f(v_t) - f(base)) / move
 *   time-to-X%: the grid time at which q_t first reaches X ("first" crossing) or after which it
 *   never falls below X again ("sustained"), reported as (t - e) in ms. Negative times mean the
 *   series had already moved X% of its eventual move BEFORE the nominal event time (anticipation,
 *   leakage, or clock skew between sources — check timestamps before interpreting).
 *
 * Timing resolution is the grid step; coarse grids produce many ties (ties carry no information
 * about ordering and are dropped from the sign and Wilcoxon tests). Series with |move| <= minAbsMove
 * for an event get NaN timings for it (no move => no timing). Stale series (closed markets) should
 * be NaN on the grid via alignAsOf maxStale, which makes base/end missing and the event invalid.
 */
import { binomTwoSidedHalfP, normTwoSidedP } from "./dist.js";

export interface EventStudyOptions {
  /** Window start offset before the event, ms (> 0). */
  pre: number;
  /** Window end offset after the event, ms (> 0). */
  post: number;
  /** Fractions of the eventual move to time (default [0.5, 0.9]). */
  fractions?: number[];
  transform?: "diff" | "log";
  crossing?: "first" | "sustained";
  /** Minimum |move| (in transformed units) for a timing to be defined; number or per-series. Default 0 (strictly > 0). */
  minAbsMove?: number | Record<string, number>;
}

export interface EventSeriesResult {
  event: number;
  series: string;
  base: number;
  end: number;
  /** f(end) - f(base). NaN if base/end missing. */
  move: number;
  /** Timing (ms relative to the event) per fraction, keyed by the fraction, e.g. times[0.5]. NaN if undefined. */
  times: Record<number, number>;
  /** Why timings are NaN, if they are. */
  note?: string;
}

export interface EventStudyResult {
  options: Required<Omit<EventStudyOptions, "minAbsMove">> & { minAbsMove: number | Record<string, number> };
  series: string[];
  events: number[];
  rows: EventSeriesResult[];
}

function lastIndexLE(ts: ArrayLike<number>, t: number): number {
  let lo = 0, hi = ts.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ts[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export function eventStudy(ts: ArrayLike<number>, series: Record<string, ArrayLike<number>>, events: number[], opts: EventStudyOptions): EventStudyResult {
  const fractions = opts.fractions ?? [0.5, 0.9];
  const transform = opts.transform ?? "diff";
  const crossing = opts.crossing ?? "first";
  const minAbsMove = opts.minAbsMove ?? 0;
  if (!(opts.pre > 0) || !(opts.post > 0)) throw new Error("eventStudy: pre and post must be positive (ms)");
  for (const f of fractions) if (!(f > 0 && f <= 1)) throw new Error(`eventStudy: fractions must be in (0,1], got ${f}`);
  for (let i = 1; i < ts.length; i++) if (!(ts[i] > ts[i - 1])) throw new Error("eventStudy: ts must be strictly increasing");
  const names = Object.keys(series);
  if (names.length === 0) throw new Error("eventStudy: no series");
  for (const s of names) if (series[s].length !== ts.length) throw new Error(`eventStudy: series ${s} length != ts length`);
  const f = transform === "log" ? (v: number) => (v > 0 ? Math.log(v) : NaN) : (v: number) => v;
  const rows: EventSeriesResult[] = [];
  for (const e of events) {
    const i0 = lastIndexLE(ts, e - opts.pre);
    const i1 = lastIndexLE(ts, e + opts.post);
    for (const s of names) {
      const v = series[s];
      const times: Record<number, number> = {};
      for (const fr of fractions) times[fr] = NaN;
      const row: EventSeriesResult = { event: e, series: s, base: NaN, end: NaN, move: NaN, times };
      rows.push(row);
      if (i0 < 0 || i1 <= i0) { row.note = "window outside grid"; continue; }
      row.base = v[i0]; row.end = v[i1];
      const fb = f(row.base), fe = f(row.end);
      if (!Number.isFinite(fb) || !Number.isFinite(fe)) { row.note = "base or end missing"; continue; }
      row.move = fe - fb;
      const thr = typeof minAbsMove === "number" ? minAbsMove : (minAbsMove[s] ?? 0);
      if (!(Math.abs(row.move) > thr)) { row.note = "move too small"; continue; }
      for (const fr of fractions) {
        let hit = -1;
        if (crossing === "first") {
          for (let i = i0; i <= i1; i++) {
            const q = (f(v[i]) - fb) / row.move;
            if (q >= fr) { hit = i; break; }
          }
        } else {
          // sustained: earliest i such that every finite q_j (j >= i) is >= fr
          hit = i1;
          for (let i = i1; i >= i0; i--) {
            const fv = f(v[i]);
            if (!Number.isFinite(fv)) continue;
            if ((fv - fb) / row.move >= fr) hit = i; else break;
          }
        }
        times[fr] = hit >= 0 ? ts[hit] - e : NaN;
      }
    }
  }
  return { options: { pre: opts.pre, post: opts.post, fractions, transform, crossing, minAbsMove }, series: names, events: events.slice(), rows };
}

export interface TimingComparison {
  a: string;
  b: string;
  fraction: number;
  /** Events where both timings are defined. */
  n: number;
  /** d = time_a - time_b per event (ms); negative => a reached the threshold first. */
  diffs: number[];
  meanDiff: number;
  medianDiff: number;
  aFirst: number;
  bFirst: number;
  ties: number;
  /** Exact two-sided sign test on non-tied events. */
  signTestP: number;
  /** Wilcoxon signed-rank two-sided p (zeros dropped; exact conditional on ranks for n <= 50, else normal with tie correction). */
  wilcoxonP: number;
}

/** Compare reaction timing of series a vs b at one fraction across events. */
export function compareTiming(res: EventStudyResult, a: string, b: string, fraction: number): TimingComparison {
  if (!res.series.includes(a) || !res.series.includes(b)) throw new Error(`compareTiming: unknown series ${a} or ${b}`);
  if (!res.options.fractions.includes(fraction)) throw new Error(`compareTiming: fraction ${fraction} was not computed`);
  const byEvent = new Map<number, Record<string, number>>();
  for (const r of res.rows) {
    if (r.series !== a && r.series !== b) continue;
    const m = byEvent.get(r.event) ?? {};
    m[r.series] = r.times[fraction];
    byEvent.set(r.event, m);
  }
  const diffs: number[] = [];
  for (const e of res.events) {
    const m = byEvent.get(e);
    if (m && Number.isFinite(m[a]) && Number.isFinite(m[b])) diffs.push(m[a] - m[b]);
  }
  const n = diffs.length;
  const aFirst = diffs.filter((d) => d < 0).length, bFirst = diffs.filter((d) => d > 0).length;
  const sorted = diffs.slice().sort((x, y) => x - y);
  const median = n === 0 ? NaN : n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  return {
    a, b, fraction, n, diffs,
    meanDiff: n ? diffs.reduce((s, d) => s + d, 0) / n : NaN,
    medianDiff: median,
    aFirst, bFirst, ties: n - aFirst - bFirst,
    signTestP: signTest(diffs),
    wilcoxonP: wilcoxonSignedRank(diffs).p,
  };
}

/** All pairwise timing comparisons at one fraction (series order as in the study). */
export function summarizeTiming(res: EventStudyResult, fraction: number): TimingComparison[] {
  const out: TimingComparison[] = [];
  for (let i = 0; i < res.series.length; i++)
    for (let j = i + 1; j < res.series.length; j++) out.push(compareTiming(res, res.series[i], res.series[j], fraction));
  return out;
}

/** Exact two-sided sign test of median(d) = 0; zeros dropped. Returns 1 when no non-zero d. */
export function signTest(d: number[]): number {
  const pos = d.filter((v) => v > 0).length, neg = d.filter((v) => v < 0).length;
  return binomTwoSidedHalfP(pos, pos + neg);
}

/**
 * Wilcoxon signed-rank test (two-sided) of symmetry about 0 for paired differences d.
 * Zeros are dropped (Wilcoxon's convention); tied |d| receive average ranks.
 * n <= 50: exact permutation distribution of T+ conditional on the observed (possibly tied) ranks,
 * computed by dynamic programming over doubled ranks. n > 50: normal approximation with tie-corrected
 * variance and continuity correction. Returns p = 1 when no non-zero differences.
 */
export function wilcoxonSignedRank(d: number[]): { tPlus: number; n: number; p: number; method: "exact" | "normal" } {
  const nz = d.filter((v) => v !== 0 && Number.isFinite(v));
  const n = nz.length;
  if (n === 0) return { tPlus: 0, n: 0, p: 1, method: "exact" };
  const idx = nz.map((v, i) => ({ a: Math.abs(v), i })).sort((x, y) => x.a - y.a);
  const ranks = new Array<number>(n);
  const tieSizes: number[] = [];
  for (let i = 0; i < n; ) {
    let j = i;
    while (j + 1 < n && idx[j + 1].a === idx[i].a) j++;
    const r = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) ranks[idx[k].i] = r;
    tieSizes.push(j - i + 1);
    i = j + 1;
  }
  let tPlus = 0;
  nz.forEach((v, i) => { if (v > 0) tPlus += ranks[i]; });
  if (n <= 50) {
    const r2 = ranks.map((r) => Math.round(2 * r)); // integers
    const maxS = r2.reduce((a, b) => a + b, 0);
    let dist = new Float64Array(maxS + 1);
    dist[0] = 1;
    for (const r of r2) {
      const next = Float64Array.from(dist);
      for (let s = maxS; s >= r; s--) next[s] += dist[s - r];
      dist = next;
    }
    const total = Math.pow(2, n);
    const t2 = Math.round(2 * tPlus);
    let le = 0, ge = 0;
    for (let s = 0; s <= maxS; s++) { if (s <= t2) le += dist[s]; if (s >= t2) ge += dist[s]; }
    return { tPlus, n, p: Math.min(1, (2 * Math.min(le, ge)) / total), method: "exact" };
  }
  const mean = (n * (n + 1)) / 4;
  const tieCorr = tieSizes.reduce((s, t) => s + (t * t * t - t), 0) / 48;
  const sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tieCorr);
  const diff = tPlus - mean;
  const z = sd > 0 ? (Math.abs(diff) - 0.5) / sd : 0;
  return { tPlus, n, p: normTwoSidedP(Math.max(z, 0)), method: "normal" };
}
