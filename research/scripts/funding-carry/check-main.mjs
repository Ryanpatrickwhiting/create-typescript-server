// Independent scorer for Test C (funding carry on Coinbase's perpetual-style futures), written by the main
// agent from the pre-declared text without reading the subagent's code.
//   node testc-check.mjs <data dir> <effr json> [--bps 50] [--delta-btc x] [--delta-eth y]
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const [dataDir, effrFile, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? Number(rest[i + 1]) : d; };
const DELTA = { BTC: opt('--delta-btc', 0), ETH: opt('--delta-eth', 0) };
const T0 = Date.parse('2025-09-24T00:00:00Z') / 1000; // warm-up start
const P0 = Date.parse('2025-10-01T00:00:00Z') / 1000;
const P1 = Date.parse('2026-12-09T00:00:00Z') / 1000;
const DAY = 86400, WEEK = 7 * DAY, NW = 62;
const NMIN = (P1 + DAY - T0) / 60;
const COINS = {
  BTC: { fut: 'BIP-20DEC30-CDE', spot: 'BTC-USD', cap: 15070 },
  ETH: { fut: 'ETP-20DEC30-CDE', spot: 'ETH-USD', cap: 15540 },
};
const CAP_ALL = 30610, NOTIONAL = 10000;

function load(product) {
  const o = new Float64Array(NMIN).fill(NaN), h = new Float64Array(NMIN).fill(NaN), l = new Float64Array(NMIN).fill(NaN),
    c = new Float64Array(NMIN).fill(NaN), v = new Float64Array(NMIN).fill(NaN);
  let days = 0, mins = 0, missingDays = [];
  for (let d = T0; d <= P1; d += DAY) {
    const name = new Date(d * 1000).toISOString().slice(0, 10);
    const f = join(dataDir, product, `${name}.jsonl.gz`);
    if (!existsSync(f)) { missingDays.push(name); continue; }
    days++;
    for (const line of gunzipSync(readFileSync(f)).toString().split('\n')) {
      if (!line) continue;
      const r = JSON.parse(line);
      const i = (r[0] - T0) / 60;
      if (i < 0 || i >= NMIN || !Number.isInteger(i)) continue;
      o[i] = r[1]; h[i] = r[2]; l[i] = r[3]; c[i] = r[4]; v[i] = r[5]; mins++;
    }
  }
  return { o, h, l, c, v, days, mins, missingDays };
}

const effrRaw = JSON.parse(readFileSync(effrFile, 'utf8')).refRates.map((r) => [r.effectiveDate, r.percentRate]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
function effr(t) { // latest rate with an effective date before the UTC date of t
  const day = new Date(t * 1000).toISOString().slice(0, 10);
  let r = null;
  for (const [d, p] of effrRaw) { if (d < day) r = p; else break; }
  if (r == null) throw new Error('no funds rate before ' + day);
  return r / 100;
}

function prepare(coin) {
  const F = load(COINS[coin].fut), S = load(COINS[coin].spot);
  const NH = (P1 - T0) / 3600; // hour k ends at T0 + (k+1)*3600
  const f = new Float64Array(NH), fc = new Float64Array(NH), sc = new Float64Array(NH);
  let prev = 0, repeated = 0, lastF = NaN, lastS = NaN;
  for (let k = 0; k < NH; k++) {
    const m0 = k * 60;
    let sum = 0, n = 0;
    for (let b = 0; b < 20; b++) {
      let fv = 0, fw = 0, fn = 0, fe = 0, sv = 0, sw = 0, sn = 0, se = 0;
      for (let m = m0 + b * 3; m < m0 + b * 3 + 3; m++) {
        if (!Number.isNaN(F.c[m])) { const tp = (F.h[m] + F.l[m] + F.c[m]) / 3; fv += tp * F.v[m]; fw += F.v[m]; fe += tp; fn++; }
        if (!Number.isNaN(S.c[m])) { const tp = (S.h[m] + S.l[m] + S.c[m]) / 3; sv += tp * S.v[m]; sw += S.v[m]; se += tp; sn++; }
      }
      if (fn && sn) {
        const fp = fw > 0 ? fv / fw : fe / fn, sp = sw > 0 ? sv / sw : se / sn;
        sum += (fp - sp) / sp / 24; n++;
      }
    }
    if (n < 5) { repeated++; } else prev = 0.75 * (sum / n) + 0.25 * prev;
    f[k] = prev - DELTA[coin];
    for (let m = m0; m < m0 + 60; m++) { if (!Number.isNaN(F.c[m])) lastF = F.c[m]; if (!Number.isNaN(S.c[m])) lastS = S.c[m]; }
    fc[k] = lastF; sc[k] = lastS;
  }
  return { F, S, f, fc, sc, NH, repeated };
}

// first minute in [from, to] (seconds, inclusive) with a candle on both sides
function bothAt(D, from, to) {
  for (let t = from; t <= to; t += 60) {
    const i = (t - T0) / 60;
    if (i >= 0 && i < NMIN && !Number.isNaN(D.F.o[i]) && !Number.isNaN(D.S.o[i])) return { t, F: D.F.o[i], S: D.S.o[i] };
  }
  return null;
}
const hourIdx = (H) => (H - T0) / 3600 - 1; // index of the hour ending at H
const weekOfInstant = (t) => Math.min(NW - 1, Math.max(0, Math.floor((t - P0) / WEEK)));
const weekOfHourEnd = (H) => Math.min(NW - 1, Math.max(0, Math.floor((H - 1 - P0) / WEEK)));
const trailing = (D, H, n) => { let s = 0; const k = hourIdx(H); for (let j = k - n + 1; j <= k; j++) s += D.f[j]; return (s / n) * 8760; };

function run(coin, D, rule, bps) {
  const cap = COINS[coin].cap, cost = (bps / 1e4) * NOTIONAL;
  const wk = new Float64Array(NW); // dollars per week, net of the funds-rate charge
  const stats = { entries: 0, forced: 0, hoursIn: 0, maxRise: 0, funding: 0, price: 0, costs: 0, charge: 0, positions: [] };
  let pos = null, noEntryBefore = 0, below = 0;
  const open = (x) => {
    pos = { t: x.t, F: x.F, S: x.S, q: NOTIONAL / x.S, mark: 0, funding: 0 };
    wk[weekOfInstant(x.t)] -= cost / 2; stats.costs += cost / 2; stats.entries++;
  };
  const close = (x, why) => {
    const v = pos.q * ((pos.F - x.F) + (x.S - pos.S));
    wk[weekOfInstant(x.t)] += v - pos.mark - cost / 2; stats.price += v - pos.mark; stats.costs += cost / 2;
    stats.positions.push({ coin, in: new Date(pos.t * 1000).toISOString(), out: new Date(x.t * 1000).toISOString(), Fin: pos.F, Sin: pos.S, Fout: x.F, Sout: x.S, funding: pos.funding, price: v, why });
    pos = null;
  };
  for (let H = P0; H <= P1; H += 3600) {
    const k = hourIdx(H);
    // 1. accrue the hour that just ended
    if (pos && H > pos.t) {
      const fund = D.f[k] * pos.q * D.sc[k];
      const v = pos.q * ((pos.F - D.fc[k]) + (D.sc[k] - pos.S));
      const charge = (cap * effr(H - 1)) / 8760;
      const w = weekOfHourEnd(H);
      wk[w] += fund + (v - pos.mark) - charge;
      stats.funding += fund; stats.price += v - pos.mark; stats.charge += charge; stats.hoursIn++;
      pos.funding += fund; pos.mark = v;
      stats.maxRise = Math.max(stats.maxRise, D.fc[k] / pos.F - 1);
      // 2. forced close
      if (D.fc[k] >= 1.25 * pos.F && H < P1) {
        const x = bothAt(D, H, H + 1800) ?? { t: H, F: D.fc[k], S: D.sc[k] };
        close(x, 'forced'); stats.forced++;
        noEntryBefore = Math.floor(H / DAY) * DAY + DAY; below = 0;
      }
    }
    if (H === P1) { if (pos) close(bothAt(D, P1, P1 + 1800) ?? { t: P1, F: D.fc[k], S: D.sc[k] }, 'end'); break; }
    // 3. decisions
    const r = effr(H);
    if (rule === 'slow' && H % DAY === 0) {
      const a = trailing(D, H, 168);
      if (!pos && H >= noEntryBefore && a >= r + 0.06) { const x = bothAt(D, H + 60, H + 1800); if (x) open(x); }
      else if (pos && a < r + 0.01) { const x = bothAt(D, H + 60, H + 1800); if (x) close(x, 'rule'); }
    } else if (rule === 'always' && H % DAY === 0) {
      if (!pos && H >= noEntryBefore) { const x = bothAt(D, H + 60, H + 1800); if (x) open(x); }
    } else if (rule === 'fast') {
      const a = trailing(D, H, 24);
      if (!pos) { if (H >= noEntryBefore && a >= r + 0.06) { const x = bothAt(D, H + 60, H + 1800); if (x) { open(x); below = 0; } } }
      else { below = a < r + 0.01 ? below + 1 : 0; if (below >= 12) { const x = bothAt(D, H + 60, H + 1800); if (x) { close(x, 'rule'); below = 0; } } }
    }
  }
  return { wk, stats };
}

function summary(weeks, base) {
  const x = Array.from(weeks, (d) => d / base), n = x.length;
  const mean = x.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const yr = 365.25 / 7;
  const half = (a) => (a.reduce((p, q) => p + q, 0) / a.length) * yr * 100;
  return { yearlyPct: mean * yr * 100, t: sd > 0 ? mean / (sd / Math.sqrt(n)) : 0, h1Pct: half(x.slice(0, 31)), h2Pct: half(x.slice(31)), worstWeekPct: Math.min(...x) * 100, dollars: weeks.reduce((a, b) => a + b, 0) };
}
const fmt = (s) => `yearly ${s.yearlyPct.toFixed(2)}%  t ${s.t.toFixed(2)}  halves ${s.h1Pct.toFixed(2)}% / ${s.h2Pct.toFixed(2)}%  worst week ${s.worstWeekPct.toFixed(2)}%  total $${s.dollars.toFixed(0)}`;

const data = {};
for (const coin of Object.keys(COINS)) {
  const D = (data[coin] = prepare(coin));
  console.log(`${coin}: futures days ${D.F.days} minutes ${D.F.mins} (missing ${D.F.missingDays.length}); spot days ${D.S.days} minutes ${D.S.mins} (missing ${D.S.missingDays.length}); hours repeated ${D.repeated} of ${D.NH}`);
  if (D.F.missingDays.length || D.S.missingDays.length) console.log('  INCOMPLETE DATA: first missing', D.F.missingDays[0], D.S.missingDays[0]);
}
console.log(`correction applied per hour: BTC ${DELTA.BTC}, ETH ${DELTA.ETH}`);

for (const rule of ['slow', 'always', 'fast']) {
  for (const bps of rule === 'slow' ? [opt('--bps', 50), 14, 110] : [50]) {
    const all = new Float64Array(NW); const parts = {};
    for (const coin of Object.keys(COINS)) { const r = run(coin, data[coin], rule, bps); parts[coin] = r; r.wk.forEach((d, i) => (all[i] += d)); }
    const s = summary(all, CAP_ALL);
    const entries = parts.BTC.stats.entries + parts.ETH.stats.entries;
    console.log(`\n[${rule} rule, ${bps} bp a round trip] ${fmt(s)}  entries ${entries}`);
    if (rule === 'slow' && bps === 50) {
      const pass = s.yearlyPct >= 4 && s.t >= 2 && s.h1Pct > 0 && s.h2Pct > 0 && entries >= 3;
      console.log(`  VERDICT (before correction unless deltas given): ${pass ? 'PASS' : 'FAIL'}`);
    }
    for (const coin of Object.keys(COINS)) {
      const st = parts[coin].stats;
      console.log(`  ${coin} alone: ${fmt(summary(parts[coin].wk, COINS[coin].cap))}`);
      console.log(`    entries ${st.entries} forced ${st.forced} time in position ${((st.hoursIn / ((P1 - P0) / 3600)) * 100).toFixed(1)}%  funding $${st.funding.toFixed(0)} price $${st.price.toFixed(0)} costs $${st.costs.toFixed(0)} funds-rate charge $${st.charge.toFixed(0)} largest rise while short ${(st.maxRise * 100).toFixed(1)}%`);
      if (rule === 'slow' && bps === 50) for (const p of st.positions) console.log(`    ${p.in} -> ${p.out} (${p.why}) fut ${p.Fin} -> ${p.Fout} spot ${p.Sin} -> ${p.Sout} funding $${p.funding.toFixed(0)} price $${p.price.toFixed(0)}`);
    }
  }
}
console.log('\nmean rebuilt funding by month, % a year (BTC | ETH):');
const months = new Map();
for (const coin of Object.keys(COINS)) for (let H = P0 + 3600; H <= P1; H += 3600) {
  const m = new Date((H - 1) * 1000).toISOString().slice(0, 7);
  const e = months.get(m) ?? { BTC: [0, 0], ETH: [0, 0] };
  e[coin][0] += data[coin].f[hourIdx(H)]; e[coin][1]++; months.set(m, e);
}
console.log([...months].map(([m, e]) => `${m} ${((e.BTC[0] / e.BTC[1]) * 876000).toFixed(1)} | ${((e.ETH[0] / e.ETH[1]) * 876000).toFixed(1)}`).join('\n'));
