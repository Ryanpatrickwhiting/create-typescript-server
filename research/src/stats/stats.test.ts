/**
 * Validation of src/stats on SYNTHETIC data with known answers. All randomness is seeded.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  alignAsOf, logReturns, simpleDiffs, dropNaNRows, sessionMask, weekdayUtcWindow, nyseRegularSession, applyMask, barsToPoints,
} from "./align.js";
import { ols, neweyWestAutoLag, waldZero } from "./ols.js";
import { granger, grangerBothWays, selectLagBIC } from "./granger.js";
import { crossCorrelation, leadLagRatio } from "./xcorr.js";
import { priceDiscovery, priceDiscoveryFromParts, hasbrouckIS } from "./discovery.js";
import { eventStudy, compareTiming, summarizeTiming, wilcoxonSignedRank, signTest } from "./eventstudy.js";
import { holm, benjaminiHochberg, movingBlockBootstrap } from "./multiple.js";
import { mulberry32, gaussian } from "./random.js";
import { binomTwoSidedHalfP, fUpperP, tTwoSidedP, chi2UpperP } from "./dist.js";
import type { Point } from "../types.js";

const close = (a: number, b: number, tol: number, msg?: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b} ± ${tol}, got ${a}`);

function ar1(n: number, phi: number, rnd: () => number, sd = 1): Float64Array {
  const x = new Float64Array(n);
  x[0] = (rnd() * sd) / Math.sqrt(1 - phi * phi);
  for (let t = 1; t < n; t++) x[t] = phi * x[t - 1] + sd * rnd();
  return x;
}

/** x ~ AR(1)(0.5); y_t = 0.5 x_{t-2} + e_t. True answer: x -> y with lag 2, no y -> x. */
function leadLagData(n: number, seed: number) {
  const rnd = gaussian(mulberry32(seed));
  const x = ar1(n, 0.5, rnd);
  const y = new Float64Array(n);
  for (let t = 0; t < n; t++) y[t] = (t >= 2 ? 0.5 * x[t - 2] : 0) + rnd();
  return { x, y };
}

describe("dist", () => {
  test("reference values", () => {
    close(tTwoSidedP(2.228138852, 10), 0.05, 1e-6);
    close(fUpperP(4.102821, 2, 10), 0.05, 1e-5);
    close(chi2UpperP(3.841459, 1), 0.05, 1e-6);
    close(binomTwoSidedHalfP(2, 10), 112 / 1024, 1e-12);
    assert.equal(binomTwoSidedHalfP(5, 10), 1);
  });
});

describe("align", () => {
  const pts: Point[] = [
    { ts: 3000, value: 3 },
    { ts: 0, value: 1 },
    { ts: 1500, value: 2 },
  ];
  test("as-of sampling uses last obs with ts <= g (unsorted input ok)", () => {
    const f = alignAsOf({ a: pts }, { step: 1000, start: 0, end: 4000 });
    assert.deepEqual(Array.from(f.ts), [0, 1000, 2000, 3000, 4000]);
    assert.deepEqual(Array.from(f.cols.a), [1, 1, 2, 3, 3]);
    assert.deepEqual(Array.from(f.age.a), [0, 1000, 500, 0, 1000]);
  });

  test("NO LOOK-AHEAD: values at grid g never depend on observations after g", () => {
    const rng = mulberry32(7);
    const raw: Point[] = [];
    let t = 0;
    for (let i = 0; i < 500; i++) { t += 1 + Math.floor(rng() * 5000); raw.push({ ts: t, value: rng() }); }
    const opts = { step: 1000, start: 10_000, end: t };
    const full = alignAsOf({ s: raw }, opts);
    // 1) each emitted value equals the value of an observation with ts <= g, and it is the latest such one
    for (let i = 0; i < full.ts.length; i++) {
      const g = full.ts[i];
      const past = raw.filter((p) => p.ts <= g);
      const latest = past[past.length - 1];
      assert.equal(full.cols.s[i], latest.value);
      assert.ok(full.age.s[i] >= 0);
    }
    // 2) truncating the future does not change any earlier grid value; perturbing future obs neither
    const cut = raw[250].ts;
    const truncated = alignAsOf({ s: raw.filter((p) => p.ts <= cut) }, { ...opts, end: t });
    const perturbed = alignAsOf({ s: raw.map((p) => (p.ts > cut ? { ts: p.ts, value: 1e9 } : p)) }, opts);
    for (let i = 0; i < full.ts.length; i++) {
      if (full.ts[i] < raw[251].ts) {
        assert.equal(truncated.cols.s[i], full.cols.s[i]);
        assert.equal(perturbed.cols.s[i], full.cols.s[i]);
      }
    }
  });

  test("observation exactly at g is used; just after g is not", () => {
    const f = alignAsOf({ a: [{ ts: 0, value: 1 }, { ts: 1000, value: 2 }, { ts: 2001, value: 3 }] }, { step: 1000, start: 0, end: 2000 });
    assert.deepEqual(Array.from(f.cols.a), [1, 2, 2]);
  });

  test("maxStale emits NaN; default start/end; empty-grid and empty-series errors", () => {
    const f = alignAsOf({ a: pts, b: [{ ts: 500, value: 9 }, { ts: 3500, value: 8 }] }, { step: 1000, maxStale: 999 });
    assert.deepEqual(Array.from(f.ts), [1000, 2000, 3000]);
    assert.ok(Number.isNaN(f.cols.a[0])); // obs at 0 is 1000ms old
    assert.equal(f.cols.a[1], 2);
    assert.ok(Number.isNaN(f.cols.b[1])); // obs at 500 is 1500ms old
    assert.throws(() => alignAsOf({ a: [] }, { step: 1000 }), /no finite observations/);
    assert.throws(() => alignAsOf({ a: pts }, { step: 1000, start: 5000, end: 1000 }), /empty grid/);
  });

  test("bars convert at bar END time", () => {
    const p = barsToPoints([{ ts: 60_000, close: 0.4, bidClose: 0.39, askClose: 0.41 }], "mid");
    assert.equal(p[0].ts, 60_000);
    close(p[0].value, 0.4, 1e-12);
  });

  test("returns/diffs keep grid length with NaN at index 0", () => {
    const r = logReturns([1, Math.E, Math.E, -1, 2]);
    assert.ok(Number.isNaN(r[0]));
    close(r[1], 1, 1e-12);
    assert.equal(r[2], 0);
    assert.ok(Number.isNaN(r[3]) && Number.isNaN(r[4]));
    const d = simpleDiffs([0.5, 0.6, NaN, 0.7]);
    assert.ok(Number.isNaN(d[0]) && Number.isNaN(d[2]) && Number.isNaN(d[3]));
    close(d[1], 0.1, 1e-12);
    const l = simpleDiffs([0.5, 0.999, 0.0], { logit: true });
    close(l[1], Math.log(0.99 / 0.01), 1e-12); // clipped at 0.99
    close(l[2], Math.log(0.01 / 0.99) - Math.log(0.99 / 0.01), 1e-12);
  });

  test("dropNaNRows and masks", () => {
    const { keep, columns } = dropNaNRows([[1, NaN, 3, 4], [1, 2, Infinity, 4]]);
    assert.deepEqual(keep, [0, 3]);
    assert.deepEqual(Array.from(columns[1]), [1, 4]);
    const ts = [Date.UTC(2026, 6, 15, 13, 29), Date.UTC(2026, 6, 15, 13, 30), Date.UTC(2026, 6, 15, 20, 0), Date.UTC(2026, 6, 15, 20, 1), Date.UTC(2026, 6, 18, 15, 0)];
    assert.deepEqual(Array.from(sessionMask(ts, weekdayUtcWindow("13:30", "20:00"))), [0, 1, 1, 0, 0]); // Jul 18 2026 is Saturday
    const m = applyMask([1, 2, 3, 4, 5], [0, 1, 1, 0, 0]);
    assert.ok(Number.isNaN(m[0]) && m[1] === 2);
  });

  test("nyseRegularSession is DST-aware", () => {
    assert.equal(nyseRegularSession(Date.UTC(2026, 6, 15, 13, 30)), true); // 09:30 EDT
    assert.equal(nyseRegularSession(Date.UTC(2026, 0, 15, 13, 30)), false); // 08:30 EST
    assert.equal(nyseRegularSession(Date.UTC(2026, 0, 15, 14, 30)), true); // 09:30 EST
    assert.equal(nyseRegularSession(Date.UTC(2026, 0, 15, 21, 0)), true); // 16:00 EST
    assert.equal(nyseRegularSession(Date.UTC(2026, 0, 17, 15, 0)), false); // Saturday
  });
});

describe("ols", () => {
  test("simple regression matches closed form b = Sxy/Sxx, se = s/sqrt(Sxx)", () => {
    const rnd = gaussian(mulberry32(1));
    const n = 200;
    const x = Float64Array.from({ length: n }, () => rnd());
    const y = Float64Array.from(x, (v) => 1.5 - 2 * v + 0.3 * rnd());
    const mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
    const b = sxy / sxx, a = my - b * mx;
    const r = ols(y, [x], { names: ["x"] });
    close(r.beta[1], b, 1e-10);
    close(r.beta[0], a, 1e-10);
    let ssr = 0;
    for (let i = 0; i < n; i++) ssr += (y[i] - a - b * x[i]) ** 2;
    close(r.ssr, ssr, 1e-9);
    close(r.se[1], Math.sqrt(ssr / (n - 2) / sxx), 1e-10);
    assert.equal(r.dfResid, n - 2);
    close(r.p[1], tTwoSidedP(r.t[1], n - 2), 1e-15);
    assert.deepEqual(r.names, ["const", "x"]);
  });

  test("two regressors match normal-equation solution; exact fit recovers coefficients", () => {
    const n = 50;
    const x1 = Float64Array.from({ length: n }, (_, i) => Math.sin(i));
    const x2 = Float64Array.from({ length: n }, (_, i) => Math.cos(0.3 * i) + i / n);
    const y = Float64Array.from({ length: n }, (_, i) => 0.7 + 3 * x1[i] - 1.25 * x2[i]);
    const r = ols(y, [x1, x2], { hac: false });
    close(r.beta[0], 0.7, 1e-10);
    close(r.beta[1], 3, 1e-10);
    close(r.beta[2], -1.25, 1e-10);
    close(r.r2, 1, 1e-12);
  });

  test("rank deficiency and NaN throw clear errors", () => {
    const x = [1, 2, 3, 4, 5, 6];
    assert.throws(() => ols([1, 2, 3, 4, 5, 7], [x, x.map((v) => 2 * v)]), /Rank-deficient/);
    assert.throws(() => ols([1, 2, 3, 4, 5, 7], [[1, 1, 1, 1, 1, 1]]), /Rank-deficient/);
    assert.throws(() => ols([1, NaN, 3, 4, 5, 7], [x]), /not finite/);
    assert.throws(() => ols([1, 2], [[1, 2]]), /n > k/);
  });

  test("HAC SE inflates under autocorrelated errors and regressor; ~classical under iid", () => {
    const rnd = gaussian(mulberry32(2));
    const n = 4000;
    const x = ar1(n, 0.9, rnd), e = ar1(n, 0.9, rnd);
    const y = Float64Array.from(x, (v, i) => 0.5 * v + e[i]);
    const r = ols(y, [x], { hac: { lag: 40 } });
    // theory: variance ratio ~ (1 + phi_x phi_e)/(1 - phi_x phi_e) = 1.81/0.19 ~ 9.5 => SE ratio ~3
    const ratio = r.seHAC[1] / r.se[1];
    assert.ok(ratio > 2, `HAC/classical SE ratio ${ratio}`);
    assert.equal(r.hacLag, 40);
    const xi = Float64Array.from({ length: n }, () => rnd());
    const yi = Float64Array.from(xi, (v) => 0.5 * v + rnd());
    const ri = ols(yi, [xi]);
    assert.equal(ri.hacLag, neweyWestAutoLag(n));
    const ratioIid = ri.seHAC[1] / ri.se[1];
    assert.ok(ratioIid > 0.85 && ratioIid < 1.15, `iid ratio ${ratioIid}`);
  });

  test("HAC lag 0 without small-sample factor equals White HC0", () => {
    const rnd = gaussian(mulberry32(3));
    const n = 300;
    const x = Float64Array.from({ length: n }, () => rnd());
    const y = Float64Array.from(x, (v) => v + Math.abs(v) * rnd());
    const r = ols(y, [x], { intercept: false, hac: { lag: 0, smallSample: false } });
    let sxx = 0, s = 0;
    for (let i = 0; i < n; i++) { sxx += x[i] * x[i]; s += x[i] * x[i] * r.residuals[i] ** 2; }
    close(r.seHAC[0], Math.sqrt(s) / sxx, 1e-12);
  });
});

describe("granger", () => {
  const { x, y } = leadLagData(3000, 11);
  test("x -> y significant, y -> x not; df and n correct; F equals classical Wald/p", () => {
    const p = 3;
    const r = grangerBothWays(x, y, p);
    assert.ok(r.xToY.pValue < 1e-12, `x->y p=${r.xToY.pValue}`);
    assert.ok(r.xToY.waldPValue < 1e-12);
    assert.ok(r.yToX.pValue > 0.01, `y->x p=${r.yToX.pValue}`);
    assert.ok(r.yToX.waldPValue > 0.01, `y->x HAC p=${r.yToX.waldPValue}`);
    assert.equal(r.xToY.n, 3000 - p);
    assert.equal(r.xToY.df1, p);
    assert.equal(r.xToY.df2, 3000 - p - (2 * p + 1));
    close(r.xToY.causeLagCoefs[1], 0.5, 0.06, "b2");
    close(r.xToY.causeLagCoefs[0], 0, 0.06, "b1");
    // identity: F = W_classical / p with s^2 from the unrestricted model
    const terms = [];
    for (let l = 1; l <= p; l++) terms.push(Float64Array.from({ length: 3000 - p }, (_, i) => y[i + p - l]));
    for (let l = 1; l <= p; l++) terms.push(Float64Array.from({ length: 3000 - p }, (_, i) => x[i + p - l]));
    const u = ols(y.subarray(p), terms, { hac: false });
    const w = waldZero(u.beta, u.cov, [4, 5, 6]);
    close(r.xToY.F, w.stat / p, 1e-8 * r.xToY.F);
  });

  test("BIC selects the true order 2", () => {
    const sel = selectLagBIC(x, y, 8);
    assert.equal(sel.p, 2);
    assert.equal(sel.bic.length, 8);
    assert.equal(sel.n, 3000 - 8);
    const r = grangerBothWays(x, y, "bic", { maxLag: 8, labels: ["kalshi", "zt"] });
    assert.equal(r.p, 2);
    assert.equal(r.xToY.direction, "kalshi -> zt");
  });

  test("NaN gaps are not bridged: rows needing a missing lag are dropped", () => {
    const xx = Float64Array.from(x), yy = Float64Array.from(y);
    xx[100] = NaN;
    const r = granger(xx, yy, 2);
    // rows t with x[t-1] or x[t-2] at index 100 => t = 101, 102 dropped
    assert.equal(r.n, 3000 - 2 - 2);
  });

  test("size under the null is close to nominal (independent AR(1) series)", () => {
    let rejF = 0, rejW = 0;
    const R = 300;
    for (let s = 0; s < R; s++) {
      const rnd = gaussian(mulberry32(1000 + s));
      const a = ar1(400, 0.3, rnd), b = ar1(400, 0.3, rnd);
      const g = granger(a, b, 2);
      if (g.pValue < 0.05) rejF++;
      if (g.waldPValue < 0.05) rejW++;
    }
    assert.ok(rejF / R > 0.02 && rejF / R < 0.09, `F size ${rejF / R}`);
    assert.ok(rejW / R > 0.02 && rejW / R < 0.11, `HAC Wald size ${rejW / R}`);
  });

  test("errors: short series, bad p, length mismatch", () => {
    assert.throws(() => granger([1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6], 2), /usable rows/);
    assert.throws(() => granger(x, y, 0), /p must be/);
    assert.throws(() => granger(x.subarray(1), y, 2), /lengths differ/);
  });
});

describe("xcorr", () => {
  const { x, y } = leadLagData(5000, 12);
  test("peak at lag +2 (x leads y) with r ~ 0.5; reverse lags small; LLR > 1", () => {
    const xc = crossCorrelation(x, y, 6);
    assert.equal(xc.peakLag, 2);
    const at = (k: number) => xc.r[xc.lags.indexOf(k)];
    close(at(2), 0.5, 0.04);
    close(at(1), 0.25, 0.04);
    close(at(3), 0.25, 0.04);
    close(at(-1), 0.0625, 0.04);
    close(xc.band[xc.lags.indexOf(0)], 1.96 / Math.sqrt(5000), 1e-12);
    assert.equal(xc.n[xc.lags.indexOf(2)], 4998);
    const llr = leadLagRatio(xc);
    assert.ok(llr.ratio > 5, `LLR ${llr.ratio}`);
    // swapping arguments mirrors the lags
    const yx = crossCorrelation(y, x, 6);
    assert.equal(yx.peakLag, -2);
    close(yx.r[yx.lags.indexOf(-2)], at(2), 1e-12);
  });

  test("Bartlett SE inflation for two independent AR(1) series matches (1+phi^2)/(1-phi^2)", () => {
    const rnd = gaussian(mulberry32(5));
    const a = ar1(20000, 0.8, rnd), b = ar1(20000, 0.8, rnd);
    const w = crossCorrelation(a, b, 3, { se: "white" });
    const bt = crossCorrelation(a, b, 3, { se: "bartlett", bartlettM: 40 });
    const factor = (bt.se[3] / w.se[3]) ** 2;
    close(factor, (1 + 0.64) / (1 - 0.64), 0.6);
    assert.equal(bt.seMethod, "bartlett");
  });

  test("errors on short input", () => {
    assert.throws(() => crossCorrelation([1, 2, 3, 4, 5], [1, 2, 3, 4, 5], 1), /complete pairs/);
  });
});

describe("price discovery", () => {
  /** Venue A = efficient random walk; venue B partially adjusts toward lagged A, plus noise. */
  function venues(n: number, seed: number, adj = 0.3) {
    const rnd = gaussian(mulberry32(seed));
    const A = new Float64Array(n), B = new Float64Array(n);
    A[0] = 0.5; B[0] = 0.5;
    for (let t = 1; t < n; t++) {
      A[t] = A[t - 1] + 0.005 * rnd();
      B[t] = B[t - 1] + adj * (A[t - 1] - B[t - 1]) + 0.003 * rnd();
    }
    return { A, B };
  }

  test("leader venue gets GG and IS near 1; alphas have right signs and magnitudes", () => {
    const { A, B } = venues(5000, 21);
    const r = priceDiscovery(A, B, 2, { labels: ["A", "B"] });
    assert.equal(r.wrongSignSignificant, false);
    close(r.alpha1.alpha, 0, 0.03, "alpha1");
    assert.ok(Math.abs(r.alpha1.tHAC) < 3, `alpha1 t=${r.alpha1.tHAC}`);
    close(r.alpha2.alpha, 0.3, 0.05, "alpha2");
    assert.ok(r.alpha2.tHAC > 10);
    assert.ok(r.gg[0] > 0.9, `GG_A ${r.gg[0]}`);
    close(r.gg[0] + r.gg[1], 1, 1e-12);
    assert.ok(r.isLower[0] > 0.9, `IS_A lower ${r.isLower[0]}`);
    assert.ok(r.isUpper[0] >= r.isLower[0]);
    close(r.isOrder12[0] + r.isOrder12[1], 1, 1e-12);
    close(r.isOrder21[0] + r.isOrder21[1], 1, 1e-12);
    assert.ok(r.ils[0] > 0.9);
    assert.equal(r.n, 5000 - 3);
    close(r.basisPersistence, 0.7, 0.06);
  });

  test("swapping venue order swaps the shares", () => {
    const { A, B } = venues(5000, 22);
    const r = priceDiscovery(B, A, 1);
    assert.ok(r.gg[1] > 0.9 && r.isLower[1] > 0.9);
    assert.equal(r.wrongSignSignificant, false);
  });

  test("hasbrouckIS matches hand computation", () => {
    const { order12, order21 } = hasbrouckIS([0.5, 0.5], [[1, 0.5], [0.5, 1]]);
    close(order12[0], 0.75, 1e-12);
    close(order12[1], 0.25, 1e-12);
    close(order21[0], 0.25, 1e-12);
    close(order21[1], 0.75, 1e-12);
    const u = hasbrouckIS([0.7, 0.3], [[2, 0], [0, 1]]); // uncorrelated => unique, = g_j^2 w_jj / total
    close(u.order12[0], (0.49 * 2) / (0.49 * 2 + 0.09), 1e-12);
    close(u.order12[0], u.order21[0], 1e-12);
  });

  test("constant basis throws (alpha not identified)", () => {
    const p = Float64Array.from({ length: 200 }, (_, i) => 0.5 + 0.001 * Math.sin(i));
    assert.throws(() => priceDiscovery(p, p.map((v) => v - 0.01), 1), /constant/);
  });

  test("block bootstrap of GG share via priceDiscoveryFromParts gives a CI covering 1", () => {
    const { A, B } = venues(2000, 23);
    const d1 = simpleDiffs(A), d2 = simpleDiffs(B);
    const z = Float64Array.from(A, (a, i) => a - B[i]);
    const bs = movingBlockBootstrap([d1, d2, z], ([a, b, c]) => priceDiscoveryFromParts(a, b, c, 1).gg[0], { blockLength: 50, replications: 199, seed: 9 });
    assert.ok(bs.ci[0] > 0.8 && bs.ci[0] <= 1 + 1e-9 + bs.ci[1]);
    assert.ok(bs.ci[1] >= 0.97, `CI ${bs.ci}`);
  });
});

describe("event study", () => {
  const step = 60_000;
  const n = 40 * 24 * 60; // 40 days of minutes
  const t0 = Date.UTC(2026, 0, 1);
  const ts = Float64Array.from({ length: n }, (_, i) => t0 + i * step);
  const rnd = gaussian(mulberry32(31));
  const events = Array.from({ length: 20 }, (_, d) => t0 + (d * 2 + 1) * 86_400_000 + 13.5 * 3_600_000);
  const fast = new Float64Array(n), slow = new Float64Array(n);
  let lf = 0.5, ls = 100;
  const jump = new Map<number, number>();
  events.forEach((e, j) => jump.set(e, j % 2 ? 0.1 : -0.1));
  for (let i = 0; i < n; i++) {
    lf += 0.00001 * rnd();
    ls += 0.00001 * rnd();
    for (const [e, J] of jump) {
      if (ts[i] === e + step) lf += J; // fast: entire move 1 minute after the event
      if (ts[i] > e && ts[i] <= e + 5 * step) ls += J; // slow: linear over 5 minutes
    }
    fast[i] = lf;
    slow[i] = ls;
  }

  test("timings: fast reaches 50%/90% at +1min; slow at +3min/+5min", () => {
    const res = eventStudy(ts, { fast, slow }, events, { pre: 10 * step, post: 30 * step });
    const row = (s: string) => res.rows.find((r) => r.series === s && r.event === events[0])!;
    assert.equal(row("fast").times[0.5], step);
    assert.equal(row("fast").times[0.9], step);
    assert.equal(row("slow").times[0.5], 3 * step);
    assert.equal(row("slow").times[0.9], 5 * step);
    close(row("slow").move, -0.5, 1e-3);
    const sus = eventStudy(ts, { fast, slow }, events, { pre: 10 * step, post: 30 * step, crossing: "sustained" });
    assert.equal(sus.rows.find((r) => r.series === "slow" && r.event === events[0])!.times[0.5], 3 * step);
  });

  test("summary: fast first in every event; sign and Wilcoxon p = 2^(1-n)", () => {
    const res = eventStudy(ts, { fast, slow }, events, { pre: 10 * step, post: 30 * step });
    const c = compareTiming(res, "fast", "slow", 0.5);
    assert.equal(c.n, 20);
    assert.equal(c.aFirst, 20);
    assert.equal(c.meanDiff, -2 * step);
    assert.equal(c.medianDiff, -2 * step);
    close(c.signTestP, 2 ** -19, 1e-15);
    close(c.wilcoxonP, 2 ** -19, 1e-15);
    assert.equal(summarizeTiming(res, 0.9).length, 1);
  });

  test("missing data and tiny moves give NaN timings, not errors", () => {
    const gap = Float64Array.from(slow);
    const i0 = Math.round((events[0] - 10 * step - t0) / step);
    gap[i0] = NaN;
    const res = eventStudy(ts, { gap, fast }, events.slice(0, 2), { pre: 10 * step, post: 30 * step, minAbsMove: { fast: 1 } });
    const r0 = res.rows.find((r) => r.series === "gap" && r.event === events[0])!;
    assert.ok(Number.isNaN(r0.times[0.5]) && r0.note === "base or end missing");
    assert.ok(res.rows.filter((r) => r.series === "fast").every((r) => r.note === "move too small"));
  });

  test("Wilcoxon exact matches R wilcox.test; sign test", () => {
    // R: wilcox.test(c(1,2,3,4,5,-6))$p.value == 0.4375
    close(wilcoxonSignedRank([1, 2, 3, 4, 5, -6]).p, 0.4375, 1e-12);
    // zeros dropped
    close(wilcoxonSignedRank([0, 1, 2, 3, 4, 5, -6]).p, 0.4375, 1e-12);
    const big = Array.from({ length: 60 }, (_, i) => i + 1);
    const w = wilcoxonSignedRank(big);
    assert.equal(w.method, "normal");
    assert.ok(w.p < 1e-9);
    close(signTest([1, 1, -1, 1, 1, 1, 1, 1, 0, -1, 1]), binomTwoSidedHalfP(2, 10), 1e-15);
  });
});

describe("multiple testing and bootstrap", () => {
  test("Holm and BH match hand-computed (= R p.adjust) values", () => {
    const p = [0.01, 0.04, 0.03, 0.005];
    const h = holm(p), b = benjaminiHochberg(p);
    [0.03, 0.06, 0.06, 0.02].forEach((v, i) => close(h[i], v, 1e-12));
    [0.02, 0.04, 0.04, 0.02].forEach((v, i) => close(b[i], v, 1e-12));
    const withNaN = holm([0.01, NaN, 0.04]);
    assert.ok(Number.isNaN(withNaN[1]));
    close(withNaN[0], 0.02, 1e-12);
    close(withNaN[2], 0.04, 1e-12);
    assert.deepEqual(holm([0.5, 0.9]), [1, 1]); // 2*0.5 = 1, then monotone max(1, 0.9)
    assert.throws(() => holm([1.2]), /out of/);
  });

  test("moving-block bootstrap: reproducible, and block SE approximates the long-run SE", () => {
    const rnd = gaussian(mulberry32(41));
    const n = 2000;
    const x = ar1(n, 0.5, rnd);
    const mean = ([c]: Float64Array[]) => c.reduce((a, b) => a + b, 0) / c.length;
    const b1 = movingBlockBootstrap([x], mean, { blockLength: 50, replications: 500, seed: 3 });
    const b2 = movingBlockBootstrap([x], mean, { blockLength: 50, replications: 500, seed: 3 });
    assert.deepEqual(b1.replicates, b2.replicates);
    const lrSE = Math.sqrt(4 / n); // long-run variance of AR(1)(0.5) with unit innovations = 1/(1-0.5)^2
    const iidSE = Math.sqrt(1 / 0.75 / n);
    assert.ok(b1.se > 0.75 * lrSE && b1.se < 1.25 * lrSE, `block SE ${b1.se} vs ${lrSE}`);
    const naive = movingBlockBootstrap([x], mean, { blockLength: 1, replications: 500, seed: 3 });
    assert.ok(naive.se > 0.8 * iidSE && naive.se < 1.2 * iidSE, `iid SE ${naive.se} vs ${iidSE}`);
    assert.ok(b1.ci[0] < b1.estimate && b1.ci[1] > b1.estimate);
    assert.throws(() => movingBlockBootstrap([x], mean, { blockLength: 0 }), /blockLength/);
  });
});
