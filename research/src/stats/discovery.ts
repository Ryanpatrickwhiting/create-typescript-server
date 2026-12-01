/**
 * Price discovery between two prices of the SAME asset on two venues (e.g. Kalshi vs Polymarket
 * YES probability for an identically-resolving event), via a bivariate VECM whose cointegrating
 * vector is imposed as beta = (1, -1)':
 *
 *   z_t   = p1_t - p2_t                                        (venue basis / error-correction term)
 *   Δp1_t = c1 + α1 z_{t-1} + Σ_{i=1..k} (G11_i Δp1_{t-i} + G12_i Δp2_{t-i}) + e1_t
 *   Δp2_t = c2 + α2 z_{t-1} + Σ_{i=1..k} (G21_i Δp1_{t-i} + G22_i Δp2_{t-i}) + e2_t
 *
 * SIGN CONVENTION. With z = p1 - p2, error correction means venue 1 moves DOWN and venue 2 moves
 * UP when p1 is above p2: α1 <= 0 <= α2. A venue whose α is ~0 does not adjust to the other — it
 * is the price leader. Estimated each equation by OLS (identical regressors => equals SUR/ML for
 * a VECM with known beta), with Newey–West HAC SEs on α.
 *
 * GONZALO–GRANGER (1995) component shares. The common (permanent) factor is f_t = α⊥' p_t with
 * α⊥' α = 0, i.e. α⊥ ∝ (α2, -α1). Normalizing the weights to sum to one:
 *   GG1 = α2 / (α2 - α1),   GG2 = -α1 / (α2 - α1).
 * GG1 = 1 when venue 1 does no adjusting (α1 = 0) and venue 2 does all of it. If α1 > 0 or α2 < 0
 * (wrong-sign adjustment) the shares fall outside [0, 1] and are flagged (`alphaSignsOk = false`).
 *
 * HASBROUCK (1995) information shares. In the VMA representation Δp_t = Ψ(L) e_t, the long-run
 * impact matrix Ψ(1) = β⊥ (α⊥' Γ β⊥)^{-1} α⊥' (Johansen) has identical rows ψ because
 * β⊥ = (1, 1)'. Since (α⊥' Γ β⊥) is a scalar here, ψ ∝ α⊥', so ψ can be replaced by
 * γ = (GG1, GG2) — the scalar cancels in the share (Baillie, Booth, Tse & Zabotina 2002, eqs. 13–15).
 * With residual covariance Ω = F F' (F lower-triangular Cholesky):
 *   IS_j = ([γ F]_j)^2 / (γ Ω γ').
 * IS depends on the ordering of the venues in the Cholesky factorization when e1, e2 are
 * contemporaneously correlated; the venue ordered FIRST receives the maximal share. We compute
 * both orderings and report [lower, upper] bounds per venue and the midpoint (a convention, not
 * an estimator with known properties).
 *
 * INFORMATION LEADERSHIP (Yan & Zivot 2010; Putniņš 2013): IL1 = |(IS1/IS2)(CS2/CS1)|,
 * ILS1 = IL1/(IL1 + IL2), using IS midpoints and CS = GG shares. GG and IS also reflect the
 * relative NOISE of each venue, not only speed of impounding news; ILS is designed to isolate the
 * latter. Report all three.
 *
 * CAVEATS: (i) Prices bounded in [0,1] near 0/1 violate the linear VECM; restrict to interior
 * probabilities or use logit prices. (ii) (1,-1) assumes identical contracts; a resolution-rule
 * difference creates a non-zero, possibly drifting basis (c1, c2 absorb a constant only).
 * (iii) As-of sampling of an infrequently updated venue creates stale prices, which bias shares
 * toward the venue updated more often; use a grid coarser than typical update intervals and check
 * robustness across grid steps. (iv) IS bounds widen as residual correlation rises (coarse grids).
 * (v) No SEs are given for GG/IS: use movingBlockBootstrap (multiple.ts) on the paired series.
 */
import { simpleDiffs } from "./align.js";
import { buildLagged, lagTerms, assertSameLength } from "./lagged.js";
import { ols } from "./ols.js";

export interface DiscoveryOptions {
  /** Newey–West lag for α SEs (default automatic). */
  hacLag?: number;
  /** Venue labels for output. */
  labels?: [string, string];
}

export interface AlphaEstimate {
  alpha: number;
  seHAC: number;
  tHAC: number;
  pHAC: number;
  se: number;
}

export interface DiscoveryResult {
  labels: [string, string];
  /** Short-run lag order k. */
  k: number;
  /** Usable observations (rows with all of Δp1_t, Δp2_t, z_{t-1} and lags finite). */
  n: number;
  /** Adjustment of venue 1 to z_{t-1} = p1 - p2 (expected <= 0). */
  alpha1: AlphaEstimate;
  /** Adjustment of venue 2 to z_{t-1} = p1 - p2 (expected >= 0). */
  alpha2: AlphaEstimate;
  /**
   * True iff α1 <= 0 <= α2 (point estimates). When the true α of the leader is 0, its estimate is
   * positive about half the time, so `false` alone is not alarming: GG then lies slightly outside
   * [0,1] (e.g. 1.02). See `wrongSignSignificant`.
   */
  alphaSignsOk: boolean;
  /**
   * True iff an α has the WRONG sign and is significant at 5% by its HAC t-stat (α1 t > 1.96 or
   * α2 t < -1.96): the (1,-1) error-correction model is then likely misspecified (e.g. the
   * contracts are not identical or the basis is non-stationary). Do not interpret GG/IS then.
   */
  wrongSignSignificant: boolean;
  /** Gonzalo–Granger component shares [GG1, GG2], sum to 1. */
  gg: [number, number];
  /** Residual covariance Ω (ML, divided by n). */
  omega: [[number, number], [number, number]];
  /** Residual correlation. */
  residualCorr: number;
  /** Hasbrouck IS with venue 1 ordered first: [IS1, IS2] (IS1 is venue 1's upper bound). */
  isOrder12: [number, number];
  /** Hasbrouck IS with venue 2 ordered first: [IS1, IS2]. */
  isOrder21: [number, number];
  /** Per-venue IS bounds. */
  isLower: [number, number];
  isUpper: [number, number];
  isMid: [number, number];
  /** Information leadership share (Putniņš 2013) from IS midpoints and GG shares. */
  ils: [number, number];
  /**
   * Implied per-step persistence of the basis ignoring short-run terms: φ = 1 + α1 - α2, and
   * half-life ln(0.5)/ln(φ) in grid steps (NaN if φ ∉ (0,1)).
   */
  basisPersistence: number;
  basisHalfLifeSteps: number;
  /** Mean basis p1 - p2 over used rows (persistent non-zero => contracts not identical / fees). */
  meanBasis: number;
}

/**
 * Fit the VECM above. p1, p2: price LEVELS on a common grid (NaN = missing). k: number of lagged
 * differences (k >= 0; k = 0 gives a pure error-correction model).
 */
export function priceDiscovery(p1: ArrayLike<number>, p2: ArrayLike<number>, k: number, opts: DiscoveryOptions = {}): DiscoveryResult {
  assertSameLength(p1, p2, "priceDiscovery");
  if (!Number.isInteger(k) || k < 0) throw new Error(`priceDiscovery: k must be an integer >= 0, got ${k}`);
  const d1 = simpleDiffs(p1), d2 = simpleDiffs(p2);
  const z = Float64Array.from({ length: p1.length }, (_, i) => p1[i] - p2[i]);
  return priceDiscoveryFromParts(d1, d2, z, k, opts);
}

/**
 * Same VECM from its parts on a common grid: d1[t] = p1[t] - p1[t-1], d2[t] = p2[t] - p2[t-1],
 * z[t] = p1[t] - p2[t] (the model uses z[t-1]). Use this with movingBlockBootstrap: resample the
 * three columns jointly (resampling price LEVELS would create artificial jumps at block joins).
 */
export function priceDiscoveryFromParts(d1: ArrayLike<number>, d2: ArrayLike<number>, z: ArrayLike<number>, k: number, opts: DiscoveryOptions = {}): DiscoveryResult {
  assertSameLength(d1, d2, "priceDiscoveryFromParts");
  assertSameLength(d1, z, "priceDiscoveryFromParts");
  if (!Number.isInteger(k) || k < 0) throw new Error(`priceDiscovery: k must be an integer >= 0, got ${k}`);
  const labels = opts.labels ?? ["venue1", "venue2"];
  const terms = [
    { x: d2, lag: 0, name: "d2" }, // enforces Δp2_t finite on the same rows; removed below
    { x: z, lag: 1, name: "z.L1" },
    ...lagTerms(d1, k, `d${labels[0]}`),
    ...lagTerms(d2, k, `d${labels[1]}`),
  ];
  const des = buildLagged(d1, terms);
  const n = des.rows.length;
  const kEq = 2 + 2 * k;
  if (n < kEq + 20) throw new Error(`priceDiscovery: only ${n} usable rows for k=${k}; need >= ${kEq + 20}`);
  const X = des.X.slice(1), names = des.names.slice(1);
  let zVar = 0, zMean = 0;
  const zl = X[0];
  for (let i = 0; i < n; i++) zMean += zl[i];
  zMean /= n;
  for (let i = 0; i < n; i++) zVar += (zl[i] - zMean) ** 2;
  if (!(zVar > 0)) throw new Error("priceDiscovery: basis p1 - p2 is constant on the sample; adjustment coefficients are not identified");
  const hac = opts.hacLag === undefined ? {} : { lag: opts.hacLag };
  const eq1 = ols(des.y, X, { names, hac });
  const eq2 = ols(des.X[0], X, { names, hac });
  const pick = (r: typeof eq1): AlphaEstimate => ({ alpha: r.beta[1], se: r.se[1], seHAC: r.seHAC[1], tHAC: r.tHAC[1], pHAC: r.pHAC[1] });
  const alpha1 = pick(eq1), alpha2 = pick(eq2);
  const a1 = alpha1.alpha, a2 = alpha2.alpha;
  const denom = a2 - a1;
  const gg: [number, number] = denom !== 0 ? [a2 / denom, -a1 / denom] : [NaN, NaN];

  const e1 = eq1.residuals, e2 = eq2.residuals;
  let s11 = 0, s22 = 0, s12 = 0;
  for (let i = 0; i < n; i++) { s11 += e1[i] * e1[i]; s22 += e2[i] * e2[i]; s12 += e1[i] * e2[i]; }
  s11 /= n; s22 /= n; s12 /= n;
  const omega: [[number, number], [number, number]] = [[s11, s12], [s12, s22]];
  const { order12, order21 } = hasbrouckIS(gg, omega);
  const isLower: [number, number] = [Math.min(order12[0], order21[0]), Math.min(order12[1], order21[1])];
  const isUpper: [number, number] = [Math.max(order12[0], order21[0]), Math.max(order12[1], order21[1])];
  const isMid: [number, number] = [(isLower[0] + isUpper[0]) / 2, (isLower[1] + isUpper[1]) / 2];
  const il1 = Math.abs((isMid[0] / isMid[1]) * (gg[1] / gg[0]));
  const il2 = Math.abs((isMid[1] / isMid[0]) * (gg[0] / gg[1]));
  const ils: [number, number] = [il1 / (il1 + il2), il2 / (il1 + il2)];
  const phi = 1 + a1 - a2;
  return {
    labels, k, n, alpha1, alpha2,
    alphaSignsOk: a1 <= 0 && a2 >= 0,
    wrongSignSignificant: alpha1.tHAC > 1.96 || alpha2.tHAC < -1.96,
    gg, omega,
    residualCorr: s12 / Math.sqrt(s11 * s22),
    isOrder12: order12, isOrder21: order21, isLower, isUpper, isMid, ils,
    basisPersistence: phi,
    basisHalfLifeSteps: phi > 0 && phi < 1 ? Math.log(0.5) / Math.log(phi) : NaN,
    meanBasis: zMean,
  };
}

/**
 * Hasbrouck information shares for both Cholesky orderings, given the common-trend weight vector
 * γ (any scaling; typically GG shares) and residual covariance Ω. Each ordering's shares sum to 1.
 * Returned in venue order [IS1, IS2] for both orderings.
 */
export function hasbrouckIS(gamma: [number, number], omega: [[number, number], [number, number]]): { order12: [number, number]; order21: [number, number] } {
  const [g1, g2] = gamma;
  const o11 = omega[0][0], o22 = omega[1][1], o12 = omega[0][1];
  if (!(o11 > 0 && o22 > 0) || o11 * o22 - o12 * o12 <= 0) throw new Error("hasbrouckIS: residual covariance is not positive definite");
  const total = g1 * g1 * o11 + 2 * g1 * g2 * o12 + g2 * g2 * o22; // γ Ω γ'
  // venue 1 first: F = [[f11,0],[f21,f22]]
  const f11 = Math.sqrt(o11), f21 = o12 / f11, f22 = Math.sqrt(o22 - f21 * f21);
  const a = (g1 * f11 + g2 * f21) ** 2 / total, b = (g2 * f22) ** 2 / total;
  // venue 2 first
  const h11 = Math.sqrt(o22), h21 = o12 / h11, h22 = Math.sqrt(o11 - h21 * h21);
  const c = (g2 * h11 + g1 * h21) ** 2 / total, d = (g1 * h22) ** 2 / total;
  return { order12: [a, b], order21: [d, c] };
}
