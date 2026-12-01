/**
 * First end-to-end slice: December 2026 FOMC.
 *   Kalshi KXFEDDECISION-26DEC buckets  vs  Polymarket "Fed Decision in December?" buckets  vs  2y T-note futures (ZT=F),
 *   with ES=F and ZQ=F as secondary targets.
 *
 * Questions:
 *  (1) Price discovery between venues: which venue's price moves first for the same contract?
 *  (2) Lead-lag vs traditional markets: does the market-implied expected rate change move before ZT, or after?
 *  (3) Indicative historical cross-venue gaps (from bars, NOT executable — Polymarket history has no bid/ask).
 *
 * Honesty rules applied here:
 *  - As-of alignment only (no look-ahead); futures rows are dropped when the futures quote is stale (market closed).
 *  - Changes, not levels, for Granger / xcorr. HAC SEs. Several lag orders reported, not just the best one.
 *  - Holm correction across the whole family of Granger tests in this slice; the family size is reported.
 *  - Chronological split: first 2/3 in-sample, last 1/3 out-of-sample; OOS R² of a predictive regression vs the
 *    restricted (own-lags-only) model.
 *
 *   npx tsx src/leadlag/fedSlice.ts [--days 60]   → writes reports/fed-slice.md and reports/fed-slice.json
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { loadBars, DATA_DIR } from "../lib/db.js";
import { getEventMarkets } from "../venues/kalshi.js";
import { getEventBySlug } from "../venues/polymarket.js";
import { alignAsOf, barsToPoints, logReturns, simpleDiffs } from "../stats/align.js";
import { granger } from "../stats/granger.js";
import { crossCorrelation, leadLagRatio } from "../stats/xcorr.js";
import { priceDiscovery, priceDiscoveryFromParts } from "../stats/discovery.js";
import { holm, movingBlockBootstrap } from "../stats/multiple.js";
import { ols } from "../stats/ols.js";
import type { Point } from "../types.js";

const MIN = 60_000;
const REPORT_DIR = path.resolve(DATA_DIR, "../reports");
const KALSHI_EVENT = "KXFEDDECISION-26DEC";
const POLY_SLUG = "fed-decision-in-december-20260729232808632";
const SETTLE = Date.parse("2026-12-09T19:00:00Z");

/** Bucket → change in bp (the representative value; "50+" buckets use 50, a known approximation). */
const KALSHI_BP: Record<string, number> = { C26: -50, C25: -25, H0: 0, H25: 25, H26: 50 };
const POLY_BP: Record<string, number> = { "50+ bps decrease": -50, "25 bps decrease": -25, "No change": 0, "25 bps increase": 25, "50+ bps increase": 50 };

function arg(name: string, d: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : d;
}

interface Buckets {
  kalshi: Record<number, string>; // bp → series id
  poly: Record<number, string>;
}

async function resolveBuckets(): Promise<Buckets> {
  const kalshi: Record<number, string> = {};
  for (const m of await getEventMarkets(KALSHI_EVENT)) {
    const suffix = m.ticker.split("-").pop()!;
    if (suffix in KALSHI_BP) kalshi[KALSHI_BP[suffix]] = `kalshi:${m.ticker}`;
  }
  const ev = await getEventBySlug(POLY_SLUG);
  const poly: Record<number, string> = {};
  for (const m of ev?.markets ?? []) {
    const t = m.groupItemTitle ?? "";
    if (t in POLY_BP && m.yesTokenId) poly[POLY_BP[t]] = `polymarket:${m.yesTokenId}`;
  }
  return { kalshi, poly };
}

/** Kalshi: use bid/ask mid when both sides are quoted, else the bar close (trade or mid fallback). */
function kalshiPoints(sid: string, from: number): Point[] {
  return loadBars(sid, 60, from).map((b) => ({
    ts: b.ts,
    value: b.bidClose !== undefined && b.askClose !== undefined && b.bidClose > 0 && b.askClose < 1 ? (b.bidClose + b.askClose) / 2 : b.close,
  }));
}
const polyPoints = (sid: string, from: number): Point[] => barsToPoints(loadBars(sid, 60, from), "close");

/** Probability-weighted expected change (bp), renormalized so bucket probabilities sum to 1. */
function expectedChange(cols: Record<number, Float64Array>, n: number): Float64Array {
  const out = new Float64Array(n);
  const keys = Object.keys(cols).map(Number);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let w = 0;
    for (const bp of keys) {
      const p = cols[bp][i];
      if (!Number.isFinite(p)) {
        w = NaN;
        break;
      }
      s += bp * p;
      w += p;
    }
    out[i] = Number.isFinite(w) && w > 0 ? s / w : NaN;
  }
  return out;
}

function maskStale(x: Float64Array, age: Float64Array, maxAgeMs: number): Float64Array {
  const out = Float64Array.from(x);
  for (let i = 0; i < out.length; i++) if (!(age[i] <= maxAgeMs)) out[i] = NaN;
  return out;
}

const slice = (x: Float64Array, a: number, b: number) => x.subarray(a, b);
const fin = (x: number, d = 4) => (Number.isFinite(x) ? x.toFixed(d) : "—");
const pfmt = (p: number) => (!Number.isFinite(p) ? "—" : p < 1e-4 ? p.toExponential(1) : p.toFixed(4));

/**
 * Out-of-sample incremental R²: fit y_t on [own lags] and on [own lags + x lags] in-sample, evaluate SSE out-of-sample.
 * R²_oos = 1 − SSE_full / SSE_restricted (positive ⇒ x's lags help forecast y out of sample).
 */
function oosIncrementalR2(x: Float64Array, y: Float64Array, p: number, split: number): { r2: number; nOos: number } {
  const rows = (from: number, to: number) => {
    const Y: number[] = [];
    const XR: number[][] = Array.from({ length: p }, () => []);
    const XU: number[][] = Array.from({ length: 2 * p }, () => []);
    for (let t = Math.max(from, p); t < to; t++) {
      let ok = Number.isFinite(y[t]);
      for (let j = 1; j <= p && ok; j++) ok = Number.isFinite(y[t - j]) && Number.isFinite(x[t - j]);
      if (!ok) continue;
      Y.push(y[t]);
      for (let j = 1; j <= p; j++) {
        XR[j - 1].push(y[t - j]);
        XU[j - 1].push(y[t - j]);
        XU[p + j - 1].push(x[t - j]);
      }
    }
    return { Y, XR, XU };
  };
  const tr = rows(0, split);
  const te = rows(split, y.length);
  if (tr.Y.length < 50 || te.Y.length < 20) return { r2: NaN, nOos: te.Y.length };
  const mR = ols(tr.Y, tr.XR, { hac: false });
  const mU = ols(tr.Y, tr.XU, { hac: false });
  const sse = (beta: ArrayLike<number>, X: number[][]) => {
    let s = 0;
    for (let i = 0; i < te.Y.length; i++) {
      let f = beta[0];
      for (let j = 0; j < X.length; j++) f += beta[j + 1] * X[j][i];
      s += (te.Y[i] - f) ** 2;
    }
    return s;
  };
  return { r2: 1 - sse(mU.beta, te.XU) / sse(mR.beta, te.XR), nOos: te.Y.length };
}

interface GrangerRow {
  family: string;
  cause: string;
  effect: string;
  grid: string;
  p: number;
  n: number;
  F: number;
  pF: number;
  pHAC: number;
  sumCoef: number;
  pHolm?: number;
  isP?: number;
  oosP?: number;
  oosR2?: number;
}

async function main() {
  const days = Number(arg("days", "60"));
  const now = Date.now();
  const from = now - days * 86_400_000;
  const b = await resolveBuckets();
  const lines: string[] = [];
  const json: Record<string, unknown> = { generatedAt: new Date(now).toISOString(), days, buckets: b };
  const log = (s = "") => {
    lines.push(s);
    console.log(s);
  };

  log(`# Slice 1 — December 2026 FOMC: Kalshi vs Polymarket vs 2y T-note futures`);
  log();
  log(`Generated ${new Date(now).toISOString()} from ${days} days of data. All times UTC. Settlement ${new Date(SETTLE).toISOString()}.`);
  log();

  // ---------- 1-minute frame: the two venues ----------
  const series1m: Record<string, Point[]> = {};
  for (const bp of Object.keys(b.kalshi)) series1m[`k${bp}`] = kalshiPoints(b.kalshi[+bp], from);
  for (const bp of Object.keys(b.poly)) series1m[`p${bp}`] = polyPoints(b.poly[+bp], from);
  const f1 = alignAsOf(series1m, { step: MIN, start: Math.ceil(from / MIN) * MIN });
  const n1 = f1.ts.length;
  const kCols: Record<number, Float64Array> = {};
  const pCols: Record<number, Float64Array> = {};
  for (const bp of Object.keys(b.kalshi)) kCols[+bp] = f1.cols[`k${bp}`];
  for (const bp of Object.keys(b.poly)) pCols[+bp] = f1.cols[`p${bp}`];
  const kE = expectedChange(kCols, n1);
  const pE = expectedChange(pCols, n1);
  const k25 = f1.cols["k25"];
  const p25 = f1.cols["p25"];

  log(`## Data`);
  log();
  log(`| series | obs in window | first | last |`);
  log(`|---|---|---|---|`);
  for (const [k, pts] of Object.entries(series1m)) {
    const inWin = pts.filter((p) => p.ts >= from);
    log(`| ${k.startsWith("k") ? "Kalshi" : "Polymarket"} ${k.slice(1)}bp | ${inWin.length} | ${inWin[0] ? new Date(inWin[0].ts).toISOString().slice(0, 16) : "—"} | ${inWin.at(-1) ? new Date(inWin.at(-1)!.ts).toISOString().slice(0, 16) : "—"} |`);
  }
  log();
  log(`Kalshi 1-minute candles are sparse (emitted only when something changes), so they are forward-filled as-of. Polymarket history is one point per minute (the venue's displayed price; no bid/ask).`);
  log();
  const lastI = n1 - 1;
  log(`Latest aligned: Kalshi P(hike 25)=${fin(k25[lastI], 3)}, Polymarket=${fin(p25[lastI], 3)}; implied E[Δ] Kalshi=${fin(kE[lastI], 2)}bp, Polymarket=${fin(pE[lastI], 2)}bp.`);
  log();

  // ---------- (1) Price discovery between venues ----------
  log(`## 1. Which venue leads price discovery?`);
  log();
  log(`VECM with cointegrating vector (1, −1) on the same quantity across venues. α near 0 ⇒ that venue does not adjust to the gap ⇒ it leads. GG = Gonzalo–Granger component share of Kalshi; IS = Hasbrouck information share bounds for Kalshi; ILS = Putniņš information leadership share for Kalshi. 95% CIs for GG from a moving-block bootstrap (block = 4h of grid steps, 199 reps).`);
  log();
  log(`| quantity | grid | k | n | α Kalshi (t) | α Poly (t) | GG Kalshi [95% CI] | IS Kalshi [lo, hi] | ILS Kalshi | basis half-life |`);
  log(`|---|---|---|---|---|---|---|---|---|---|`);
  const discRows: unknown[] = [];
  for (const [label, a, c] of [
    ["P(hike 25bp)", k25, p25],
    ["E[Δ rate] bp", kE, pE],
  ] as const) {
    for (const stepMin of [1, 5, 15]) {
      const idx: number[] = [];
      for (let i = 0; i < n1; i += stepMin) idx.push(i);
      const A = Float64Array.from(idx, (i) => a[i]);
      const C = Float64Array.from(idx, (i) => c[i]);
      const k = stepMin === 1 ? 5 : 3;
      try {
        const r = priceDiscovery(A, C, k, { labels: ["kalshi", "polymarket"] });
        const d1 = simpleDiffs(A);
        const d2 = simpleDiffs(C);
        const z = Float64Array.from(A, (v, i) => v - C[i]);
        const block = Math.round((4 * 60) / stepMin);
        const boot = movingBlockBootstrap([d1, d2, z], (cols) => priceDiscoveryFromParts(cols[0], cols[1], cols[2], k).gg[0], {
          blockLength: block,
          replications: 199,
          seed: 7,
        });
        const gg = r.gg[0];
        log(`| ${label} | ${stepMin}m | ${k} | ${r.n} | ${fin(r.alpha1.alpha, 4)} (${fin(r.alpha1.tHAC, 1)}) | ${fin(r.alpha2.alpha, 4)} (${fin(r.alpha2.tHAC, 1)}) | ${fin(gg, 2)} [${fin(boot.ci[0], 2)}, ${fin(boot.ci[1], 2)}] | [${fin(r.isLower[0], 2)}, ${fin(r.isUpper[0], 2)}] | ${fin(r.ils[0], 2)} | ${fin(r.basisHalfLifeSteps * stepMin, 0)} min |`);
        discRows.push({ label, stepMin, k, n: r.n, alpha1: r.alpha1, alpha2: r.alpha2, gg, ggCi: boot.ci, is: [r.isLower[0], r.isUpper[0]], ils: r.ils[0], halfLifeMin: r.basisHalfLifeSteps * stepMin, wrongSignSignificant: r.wrongSignSignificant });
      } catch (e) {
        log(`| ${label} | ${stepMin}m | ${k} | — | error: ${(e as Error).message} | | | | | |`);
      }
    }
  }
  json.discovery = discRows;
  log();

  // ---------- (2) Lead-lag vs traditional markets on a 5-minute grid ----------
  const tradfi = ["ZT=F", "ES=F", "ZQ=F"];
  const series5: Record<string, Point[]> = {
    kE: Array.from(f1.ts, (t, i) => ({ ts: t, value: kE[i] })).filter((p) => Number.isFinite(p.value)),
    pE: Array.from(f1.ts, (t, i) => ({ ts: t, value: pE[i] })).filter((p) => Number.isFinite(p.value)),
  };
  for (const s of tradfi) series5[s] = barsToPoints(loadBars(`yahoo:${s}`, 300, from), "close");
  const f5 = alignAsOf(series5, { step: 5 * MIN });
  const n5 = f5.ts.length;
  const ret: Record<string, Float64Array> = {};
  for (const s of tradfi) ret[s] = logReturns(maskStale(f5.cols[s], f5.age[s], 5 * MIN)); // NaN when futures closed / stale
  const dK = simpleDiffs(f5.cols.kE);
  const dP = simpleDiffs(f5.cols.pE);
  const openRows = Array.from(ret["ZT=F"]).filter(Number.isFinite).length;

  log(`## 2. Do prediction markets lead 2y Treasury futures (or vice versa)?`);
  log();
  log(`5-minute grid, ${n5} grid points, ${openRows} with a fresh ZT=F quote (futures open). x = change in implied expected rate change (bp); y = log return of the futures price. A hawkish move (E[Δ] up) should coincide with ZT **down** (yields up), i.e. negative correlation; ZQ=F (fed funds futures) price falls when expected rates rise.`);
  log();
  log(`### Cross-correlation (r(k) = corr(x_t, y_{t+k}); k > 0 ⇒ prediction market leads)`);
  log();
  log(`| x → y | n | r(0) | peak lag (×5m) | peak r | Bartlett band | lead-lag ratio (>1 ⇒ x leads) | r(−3..−1) | r(+1..+3) |`);
  log(`|---|---|---|---|---|---|---|---|---|`);
  const xcRows: unknown[] = [];
  for (const [xl, x] of [
    ["Kalshi E[Δ]", dK],
    ["Polymarket E[Δ]", dP],
  ] as const) {
    for (const s of tradfi) {
      try {
        const L = 12;
        const xc = crossCorrelation(x, ret[s], L, { se: "bartlett" });
        const llr = leadLagRatio(xc, 6);
        const at = (k: number) => xc.r[k + L];
        log(`| ${xl} → ${s} | ${xc.n[L]} | ${fin(at(0), 3)} | ${xc.peakLag} | ${fin(xc.peakR, 3)} | ±${fin(xc.band[L], 3)} | ${fin(llr.ratio, 2)} | ${[-3, -2, -1].map((k) => fin(at(k), 3)).join(", ")} | ${[1, 2, 3].map((k) => fin(at(k), 3)).join(", ")} |`);
        xcRows.push({ x: xl, y: s, r: Array.from(xc.r), n0: xc.n[L], band0: xc.band[L], peakLag: xc.peakLag, peakR: xc.peakR, llr: llr.ratio });
      } catch (e) {
        log(`| ${xl} → ${s} | error: ${(e as Error).message} |||||||| `);
      }
    }
  }
  json.xcorr = xcRows;
  log();

  // Granger family
  const split5 = Math.floor((n5 * 2) / 3);
  const split1 = Math.floor((n1 * 2) / 3);
  const fam: GrangerRow[] = [];
  const runG = (family: string, grid: string, cause: string, x: Float64Array, effect: string, y: Float64Array, p: number, split: number) => {
    try {
      const g = granger(x, y, p);
      const gi = granger(slice(x, 0, split), slice(y, 0, split), p);
      const go = granger(slice(x, split, x.length), slice(y, split, y.length), p);
      const o = oosIncrementalR2(x, y, p, split);
      fam.push({ family, cause, effect, grid, p, n: g.n, F: g.F, pF: g.pValue, pHAC: g.waldPValue, sumCoef: g.sumCauseCoefs, isP: gi.waldPValue, oosP: go.waldPValue, oosR2: o.r2 });
    } catch (e) {
      console.error(`granger ${cause}->${effect} p=${p}: ${(e as Error).message}`);
    }
  };
  for (const p of [1, 3, 6]) {
    for (const s of tradfi) {
      runG("pm↔tradfi", "5m", "Kalshi E[Δ]", dK, s, ret[s], p, split5);
      runG("pm↔tradfi", "5m", s, ret[s], "Kalshi E[Δ]", dK, p, split5);
      runG("pm↔tradfi", "5m", "Polymarket E[Δ]", dP, s, ret[s], p, split5);
      runG("pm↔tradfi", "5m", s, ret[s], "Polymarket E[Δ]", dP, p, split5);
    }
  }
  const dK1 = simpleDiffs(kE);
  const dP1 = simpleDiffs(pE);
  for (const p of [1, 5, 15]) {
    runG("kalshi↔poly", "1m", "Kalshi E[Δ]", dK1, "Polymarket E[Δ]", dP1, p, split1);
    runG("kalshi↔poly", "1m", "Polymarket E[Δ]", dP1, "Kalshi E[Δ]", dK1, p, split1);
  }
  // 1-minute ZT (≈30 days available) as a robustness check
  const s1z: Record<string, Point[]> = {
    kE: series5.kE,
    pE: series5.pE,
    zt: barsToPoints(loadBars("yahoo:ZT=F", 60, from), "close"),
  };
  try {
    const fz = alignAsOf(s1z, { step: MIN });
    const zr = logReturns(maskStale(fz.cols.zt, fz.age.zt, MIN));
    const dk = simpleDiffs(fz.cols.kE);
    const dp = simpleDiffs(fz.cols.pE);
    const sp = Math.floor((fz.ts.length * 2) / 3);
    for (const p of [1, 5]) {
      runG("pm↔tradfi 1m", "1m", "Kalshi E[Δ]", dk, "ZT=F", zr, p, sp);
      runG("pm↔tradfi 1m", "1m", "ZT=F", zr, "Kalshi E[Δ]", dk, p, sp);
      runG("pm↔tradfi 1m", "1m", "Polymarket E[Δ]", dp, "ZT=F", zr, p, sp);
      runG("pm↔tradfi 1m", "1m", "ZT=F", zr, "Polymarket E[Δ]", dp, p, sp);
    }
    json.zt1mRange = [new Date(fz.ts[0]).toISOString(), new Date(fz.ts[fz.ts.length - 1]).toISOString()];
  } catch (e) {
    console.error(`1m ZT frame: ${(e as Error).message}`);
  }
  const adj = holm(fam.map((r) => r.pHAC));
  fam.forEach((r, i) => (r.pHolm = adj[i]));
  json.granger = fam;

  log(`### Granger causality (HAC Wald), whole family Holm-adjusted (m = ${fam.length} tests)`);
  log();
  log(`Chronological split at 2/3: "IS p" / "OOS p" are the HAC p-values on each part separately; "OOS ΔR²" is the out-of-sample forecast improvement over the own-lags model (positive = the cause actually helps forecast out of sample).`);
  log();
  log(`| cause → effect | grid | lags | n | p (HAC) | p (Holm) | Σ coef | IS p | OOS p | OOS ΔR² |`);
  log(`|---|---|---|---|---|---|---|---|---|---|`);
  for (const r of fam) {
    log(`| ${r.cause} → ${r.effect} | ${r.grid} | ${r.p} | ${r.n} | ${pfmt(r.pHAC)} | ${pfmt(r.pHolm!)} | ${r.sumCoef.toExponential(2)} | ${pfmt(r.isP!)} | ${pfmt(r.oosP!)} | ${Number.isFinite(r.oosR2!) ? (r.oosR2! * 100).toFixed(2) + "%" : "—"} |`);
  }
  log();

  // ---------- (3) Indicative historical cross-venue gaps ----------
  log(`## 3. Indicative historical cross-venue gaps (NOT executable)`);
  log();
  log(`Kalshi 1-minute bid/ask closes vs the Polymarket 1-minute displayed price, for each bucket. Polymarket's historical spread is unknown, so a half-spread is assumed (live books on these markets show 0.1¢ spreads on the liquid buckets; 0.5¢ is used as the conservative case). Fees use current schedules: Kalshi taker 0.07·p(1−p) per contract, Polymarket taker 0.01·p(1−p) (economics markets, since 2026-11-20; earlier fees were lower or zero, so this is conservative). "Net > 0" counts minutes where buying the cheap side and selling the rich side would have cleared fees at top of book; it ignores depth, latency and whether the minute's prices were simultaneous.`);
  log();
  log(`| bucket | minutes with both | gross gap > 0 | net > 0 (0.1¢ half-spread) | net > 0 (0.5¢) | max net edge (¢, 0.5¢ case) | median |Kalshi mid − Poly| (¢) |`);
  log(`|---|---|---|---|---|---|---|`);
  const gapRows: unknown[] = [];
  for (const bpStr of Object.keys(b.kalshi)) {
    const bp = +bpStr;
    const ks = loadBars(b.kalshi[bp], 60, from);
    const ps = b.poly[bp] ? loadBars(b.poly[bp], 60, from) : [];
    if (!ps.length) continue;
    const fr = alignAsOf(
      {
        bid: ks.filter((x) => x.bidClose !== undefined).map((x) => ({ ts: x.ts, value: x.bidClose! })),
        ask: ks.filter((x) => x.askClose !== undefined).map((x) => ({ ts: x.ts, value: x.askClose! })),
        poly: ps.map((x) => ({ ts: x.ts, value: x.close })),
      },
      { step: MIN },
    );
    let both = 0;
    let gross = 0;
    let net1 = 0;
    let net5 = 0;
    let maxNet = -Infinity;
    const absDiff: number[] = [];
    const fee = (p: number, c: number) => c * p * (1 - p);
    for (let i = 0; i < fr.ts.length; i++) {
      const kb = fr.cols.bid[i];
      const ka = fr.cols.ask[i];
      const pp = fr.cols.poly[i];
      if (!(kb > 0 && ka < 1 && pp > 0 && pp < 1) || fr.age.poly[i] > 2 * MIN) continue;
      both++;
      absDiff.push(Math.abs((kb + ka) / 2 - pp));
      for (const [hs, inc] of [
        [0.001, () => net1++],
        [0.005, () => net5++],
      ] as const) {
        // Sell Kalshi YES at bid (buy NO at 1−bid), buy Poly YES at pp+hs:  edge = kb − (pp + hs)
        const e1 = kb - (pp + hs) - fee(1 - kb, 0.07) - fee(pp + hs, 0.01);
        // Buy Kalshi YES at ask, sell Poly YES at pp−hs:  edge = (pp − hs) − ka
        const e2 = pp - hs - ka - fee(ka, 0.07) - fee(1 - (pp - hs), 0.01);
        const e = Math.max(e1, e2);
        if (e > 0) inc();
        if (hs === 0.005) maxNet = Math.max(maxNet, e);
      }
      if (kb - pp > 0 || pp - ka > 0) gross++;
    }
    absDiff.sort((x, y) => x - y);
    const med = absDiff[Math.floor(absDiff.length / 2)] ?? NaN;
    log(`| ${bp > 0 ? "+" : ""}${bp}bp | ${both} | ${both ? ((gross / both) * 100).toFixed(1) : "—"}% | ${both ? ((net1 / both) * 100).toFixed(2) : "—"}% | ${both ? ((net5 / both) * 100).toFixed(2) : "—"}% | ${fin(maxNet * 100, 2)} | ${fin(med * 100, 2)} |`);
    gapRows.push({ bp, both, gross, net1, net5, maxNet, medianAbsDiff: med });
  }
  json.indicativeGaps = gapRows;
  log();

  mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(path.join(REPORT_DIR, "fed-slice.md"), lines.join("\n") + "\n");
  writeFileSync(path.join(REPORT_DIR, "fed-slice.json"), JSON.stringify(json, null, 1));
}

await main();
