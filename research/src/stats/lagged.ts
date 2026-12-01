/** Builder for regression designs with lagged regressors on a regular grid. */

export interface LagTerm {
  x: ArrayLike<number>;
  /** Lag in grid steps (>= 0): the regressor value used for target row t is x[t - lag]. */
  lag: number;
  name: string;
}

export interface LaggedDesign {
  y: Float64Array;
  X: Float64Array[];
  names: string[];
  /** Grid indices t of the rows kept. */
  rows: number[];
}

/**
 * Build y[t] ~ { x_j[t - lag_j] } for t >= minT (default: max lag), keeping only rows in which the
 * target and every lagged regressor are finite. Lagging happens on the full grid BEFORE dropping
 * incomplete rows, so a lag never bridges a NaN gap.
 */
export function buildLagged(y: ArrayLike<number>, terms: LagTerm[], minT?: number): LaggedDesign {
  const n = y.length;
  for (const t of terms) {
    if (t.x.length !== n) throw new Error(`buildLagged: regressor ${t.name} length ${t.x.length} != target length ${n}`);
    if (!Number.isInteger(t.lag) || t.lag < 0) throw new Error(`buildLagged: invalid lag ${t.lag} for ${t.name}`);
  }
  const maxLag = terms.reduce((m, t) => Math.max(m, t.lag), 0);
  const t0 = Math.max(minT ?? maxLag, maxLag);
  const rows: number[] = [];
  for (let t = t0; t < n; t++) {
    if (!Number.isFinite(y[t])) continue;
    let ok = true;
    for (const term of terms) if (!Number.isFinite(term.x[t - term.lag])) { ok = false; break; }
    if (ok) rows.push(t);
  }
  return {
    y: Float64Array.from(rows, (t) => y[t]),
    X: terms.map((term) => Float64Array.from(rows, (t) => term.x[t - term.lag])),
    names: terms.map((t) => t.name),
    rows,
  };
}

/** Terms x[t-1..t-p] named `${name}.L1..Lp`. */
export function lagTerms(x: ArrayLike<number>, p: number, name: string, from = 1): LagTerm[] {
  const out: LagTerm[] = [];
  for (let l = from; l <= p; l++) out.push({ x, lag: l, name: `${name}.L${l}` });
  return out;
}

export function assertSameLength(a: ArrayLike<number>, b: ArrayLike<number>, ctx: string): void {
  if (a.length !== b.length) throw new Error(`${ctx}: series lengths differ (${a.length} vs ${b.length}); align them first`);
}
