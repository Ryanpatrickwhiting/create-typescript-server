/**
 * Alignment of irregular time series onto a common UTC grid, without look-ahead, plus the
 * transformations (returns / differences / masks) applied before lead-lag statistics.
 *
 * Index convention used throughout src/stats: arrays produced here are the SAME LENGTH as the
 * grid; element i belongs to grid time ts[i]. Transformations that need a previous value
 * (logReturns, simpleDiffs) put NaN at index 0, so out[i] is the change over (ts[i-1], ts[i]]
 * and is known at ts[i]. Missing values are NaN and are dropped later by the estimators, which
 * build lagged designs on the full grid FIRST and only then drop incomplete rows, so a lag never
 * silently bridges a gap.
 */
import type { Bar, Point } from "../types.js";

export interface AlignOptions {
  /** Grid step in ms (e.g. 60_000 for 1 minute). */
  step: number;
  /**
   * First grid time (UTC ms). Default: the latest first-observation time across series, rounded
   * UP to a multiple of `step` (so every series has at least one observation at the first point).
   */
  start?: number;
  /**
   * Last grid time (inclusive). Default: the earliest last-observation time across series, rounded
   * DOWN to a multiple of `step`.
   */
  end?: number;
  /**
   * Maximum staleness in ms: if the latest observation with ts <= g is older than g - maxStale,
   * emit NaN. Default Infinity (pure forward fill). Strongly recommended for markets that close
   * (futures halts, weekends) so that a stale price is not mistaken for "no move".
   */
  maxStale?: number;
}

export interface AlignedFrame {
  /** Grid timestamps, UTC ms, ascending. */
  ts: Float64Array;
  /** One column per input series, same order/keys as the input record. */
  cols: Record<string, Float64Array>;
  /** For each series and grid point, the age g - ts_obs (ms) of the observation used (NaN if none). */
  age: Record<string, Float64Array>;
}

/**
 * As-of (previous-tick) sampling: for grid time g, value = last observation with ts <= g.
 * Observations exactly AT g are used (they are known at g); observations after g never are.
 * Input points need not be sorted (a sorted copy is made; equal timestamps keep input order, so the
 * last one listed wins). Non-finite observation values are skipped (treated as "no observation").
 * Throws on empty series or an empty grid.
 */
export function alignAsOf(series: Record<string, Point[]>, opts: AlignOptions): AlignedFrame {
  const { step } = opts;
  if (!(step > 0) || !Number.isFinite(step)) throw new Error(`alignAsOf: step must be positive, got ${step}`);
  const maxStale = opts.maxStale ?? Infinity;
  if (!(maxStale >= 0)) throw new Error(`alignAsOf: maxStale must be >= 0`);
  const keys = Object.keys(series);
  if (keys.length === 0) throw new Error("alignAsOf: no series given");
  const sorted: Record<string, Point[]> = {};
  for (const key of keys) {
    const pts = series[key].filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.value));
    if (pts.length === 0) throw new Error(`alignAsOf: series "${key}" has no finite observations`);
    sorted[key] = pts
      .map((p, i) => ({ p, i }))
      .sort((a, b) => a.p.ts - b.p.ts || a.i - b.i)
      .map((o) => o.p);
  }
  const start = opts.start ?? Math.ceil(Math.max(...keys.map((k) => sorted[k][0].ts)) / step) * step;
  const end = opts.end ?? Math.floor(Math.min(...keys.map((k) => sorted[k][sorted[k].length - 1].ts)) / step) * step;
  if (!(end >= start)) throw new Error(`alignAsOf: empty grid (start=${new Date(start).toISOString()}, end=${new Date(end).toISOString()})`);
  const m = Math.floor((end - start) / step) + 1;
  const ts = new Float64Array(m);
  for (let i = 0; i < m; i++) ts[i] = start + i * step;
  const cols: Record<string, Float64Array> = {};
  const age: Record<string, Float64Array> = {};
  for (const key of keys) {
    const pts = sorted[key];
    const out = new Float64Array(m).fill(NaN);
    const ag = new Float64Array(m).fill(NaN);
    let j = -1; // index of last observation with ts <= g
    for (let i = 0; i < m; i++) {
      const g = ts[i];
      while (j + 1 < pts.length && pts[j + 1].ts <= g) j++;
      if (j < 0) continue;
      const a = g - pts[j].ts;
      ag[i] = a;
      if (a <= maxStale) out[i] = pts[j].value;
    }
    cols[key] = out;
    age[key] = ag;
  }
  return { ts, cols, age };
}

/** Convert bars to points. Bar.ts is the bar END time (value known at ts), so as-of sampling stays causal. */
export function barsToPoints(bars: Bar[], field: "close" | "mid" | "bidClose" | "askClose" = "close"): Point[] {
  return bars.map((b) => {
    let value: number;
    if (field === "mid") value = b.bidClose !== undefined && b.askClose !== undefined ? (b.bidClose + b.askClose) / 2 : NaN;
    else value = b[field] ?? NaN;
    return { ts: b.ts, value };
  });
}

/**
 * Log returns on the grid: out[0] = NaN, out[i] = ln(x[i]) - ln(x[i-1]).
 * Non-positive or NaN inputs give NaN at the affected positions (not an exception).
 */
export function logReturns(x: ArrayLike<number>): Float64Array {
  const n = x.length;
  const out = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) {
    const a = x[i - 1], b = x[i];
    if (a > 0 && b > 0) out[i] = Math.log(b) - Math.log(a);
  }
  return out;
}

export interface DiffOptions {
  /**
   * If true, difference logit(p) = ln(p/(1-p)) after clipping p to [clip[0], clip[1]].
   * Use for probabilities so that a 1c move near 50% and near 2% are put on a comparable scale.
   */
  logit?: boolean;
  /** Clipping interval for the logit transform; default [0.01, 0.99]. */
  clip?: [number, number];
}

/**
 * First differences (for probabilities / prices in [0,1], where log returns are inappropriate):
 * out[0] = NaN, out[i] = f(x[i]) - f(x[i-1]) with f = identity or clipped logit.
 */
export function simpleDiffs(x: ArrayLike<number>, opts: DiffOptions = {}): Float64Array {
  const n = x.length;
  const f = opts.logit ? logitClipped(opts.clip ?? [0.01, 0.99]) : (v: number) => v;
  const out = new Float64Array(n).fill(NaN);
  let prev = n > 0 ? f(x[0]) : NaN;
  for (let i = 1; i < n; i++) {
    const cur = f(x[i]);
    out[i] = cur - prev; // NaN propagates
    prev = cur;
  }
  return out;
}

/** Clipped logit transform factory. */
export function logitClipped(clip: [number, number] = [0.01, 0.99]): (p: number) => number {
  const [lo, hi] = clip;
  if (!(lo > 0 && hi < 1 && lo < hi)) throw new Error(`logit clip must satisfy 0 < lo < hi < 1, got [${lo}, ${hi}]`);
  return (p: number) => {
    if (Number.isNaN(p)) return NaN;
    const q = Math.min(hi, Math.max(lo, p));
    return Math.log(q / (1 - q));
  };
}

/**
 * Keep only rows where every column is finite. Returns the kept row indices and compacted copies.
 * WARNING: compacting destroys time adjacency; do not compute lags on the output. The estimators
 * in this library take full-grid series and drop incomplete rows AFTER lagging.
 */
export function dropNaNRows(columns: ArrayLike<number>[]): { keep: number[]; columns: Float64Array[] } {
  if (columns.length === 0) return { keep: [], columns: [] };
  const n = columns[0].length;
  for (const c of columns) if (c.length !== n) throw new Error("dropNaNRows: columns have different lengths");
  const keep: number[] = [];
  for (let i = 0; i < n; i++) if (columns.every((c) => Number.isFinite(c[i]))) keep.push(i);
  return { keep, columns: columns.map((c) => Float64Array.from(keep, (i) => c[i])) };
}

/** Boolean mask from a timestamp predicate (e.g. a trading-session filter). */
export function sessionMask(ts: ArrayLike<number>, predicate: (ts: number) => boolean): Uint8Array {
  const out = new Uint8Array(ts.length);
  for (let i = 0; i < ts.length; i++) out[i] = predicate(ts[i]) ? 1 : 0;
  return out;
}

/** Copy of x with NaN wherever mask is 0 (so out-of-session values drop out of all estimators). */
export function applyMask(x: ArrayLike<number>, mask: ArrayLike<number>): Float64Array {
  if (x.length !== mask.length) throw new Error("applyMask: length mismatch");
  return Float64Array.from(x, (v, i) => (mask[i] ? v : NaN));
}

/**
 * Predicate: Monday–Friday (UTC weekday) and startHHMM <= UTC time-of-day <= endHHMM (both inclusive,
 * minutes resolution, e.g. weekdayUtcWindow("13:30", "20:00")). This is a FIXED UTC window: it
 * matches NYSE regular hours only during US daylight time. See nyseRegularSession for a DST-aware one.
 * Note for returns: a return stamped at the window start covers the interval just BEFORE it.
 */
export function weekdayUtcWindow(startHHMM: string, endHHMM: string): (ts: number) => boolean {
  const s = parseHHMM(startHHMM), e = parseHHMM(endHHMM);
  return (ts: number) => {
    const d = new Date(ts);
    const wd = d.getUTCDay();
    if (wd === 0 || wd === 6) return false;
    const mins = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 + d.getUTCMilliseconds() / 60000;
    return mins >= s && mins <= e;
  };
}

const nyOffsetCache = new Map<number, number>();
/**
 * DST-aware NYSE regular session: Mon–Fri 09:30 <= New York local time <= 16:00 (inclusive).
 * Exchange holidays and early closes are NOT handled.
 */
export function nyseRegularSession(ts: number): boolean {
  const day = Math.floor(ts / 86_400_000);
  let off = nyOffsetCache.get(day);
  if (off === undefined) {
    // NY offset at 12:00 UTC of that UTC day (DST switches happen at 06:00/07:00 UTC, outside the session).
    const probe = day * 86_400_000 + 12 * 3_600_000;
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(probe));
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    off = (h - 12) * 60; // minutes, e.g. -240 (EDT) or -300 (EST)
    nyOffsetCache.set(day, off);
  }
  const local = new Date(ts + off * 60_000);
  const wd = local.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  const mins = local.getUTCHours() * 60 + local.getUTCMinutes() + local.getUTCSeconds() / 60;
  return mins >= 9 * 60 + 30 && mins <= 16 * 60;
}

function parseHHMM(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) throw new Error(`Invalid HH:MM "${s}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}
