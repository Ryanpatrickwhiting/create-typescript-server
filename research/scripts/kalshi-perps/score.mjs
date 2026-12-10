// Test K scorer (rules: reports/predeclared-2026-12-08-makers.md, "Test K"). Offline once the data is fetched.
//   node scripts/kalshi-perps/score.mjs <kalshi-perps data dir> <Coinbase candle dir> <effr json>
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";

const [dataDir, candleDir, effrFile] = process.argv.slice(2);
const WEEK = 7 * 86400;
const YEAR = 365.25 * 86400;
const N = 10_000; // dollars of position

// ---------- inputs
const kAll = JSON.parse(readFileSync(join(dataDir, "kalshi-funding.json"), "utf8")).funding_rates.map((r) => ({
  tk: r.market_ticker,
  t: Math.round(Date.parse(r.funding_time) / 1000),
  fr: Number(r.funding_rate),
  mark: Number(r.mark_price),
}));
const kalshi = (tk) => kAll.filter((r) => r.tk === tk).sort((a, b) => a.t - b.t);
const bitnomial = (id) =>
  JSON.parse(readFileSync(join(dataDir, `bitnomial-${id}.json`), "utf8")).data
    .map((r) => ({ s: Date.parse(r.interval_start) / 1000, t: Date.parse(r.interval_end) / 1000, idx: Number(r.price_index), fr: Number(r.funding_rate) }))
    .sort((a, b) => a.t - b.t);
const effrRaw = JSON.parse(readFileSync(effrFile, "utf8")).refRates.map((r) => [r.effectiveDate, r.percentRate]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
function effr(t) {
  const day = new Date(t * 1000).toISOString().slice(0, 10);
  let r = effrRaw[0][1];
  for (const [d, p] of effrRaw) { if (d < day) r = p; else break; }
  return r / 100;
}
const cache = new Map();
function dayMap(product, name) {
  const key = product + name;
  if (!cache.has(key)) {
    const f = join(candleDir, product, `${name}.jsonl.gz`);
    const m = new Map();
    if (existsSync(f)) for (const l of gunzipSync(readFileSync(f)).toString().split("\n")) if (l) { const r = JSON.parse(l); m.set(r[0], r[4]); }
    cache.set(key, m);
  }
  return cache.get(key);
}
function spotBefore(product, T) { // close of the last minute before T, looking back at most ten minutes
  for (let t = T - 60; t >= T - 600; t -= 60) {
    const c = dayMap(product, new Date(t * 1000).toISOString().slice(0, 10)).get(t);
    if (c != null) return c;
  }
  return null;
}
const iso = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");
const pct = (x, d = 2) => (x * 100).toFixed(d) + "%";

// ---------- weekly statistic
function summarize(weeks, cash) {
  const x = weeks.map((w) => w / cash);
  const n = x.length;
  const mean = x.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(x.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1));
  const half = Math.floor(n / 2);
  const m1 = x.slice(0, half).reduce((s, v) => s + v, 0) / half;
  const m2 = x.slice(half).reduce((s, v) => s + v, 0) / (n - half);
  const k = YEAR / WEEK;
  return { weeks: n, yearly: mean * k, t: mean / (sd / Math.sqrt(n)), firstHalf: m1 * k, secondHalf: m2 * k, positiveWeeks: x.filter((v) => v > 0).length, worstWeek: Math.min(...x), dollars: weeks.reduce((s, v) => s + v, 0) };
}
const passes = (s) => s.yearly >= 0.04 && s.t >= 2.0 && s.firstHalf > 0 && s.secondHalf > 0;

// ---------- K1: short Kalshi's future, hold the coin
function k1(tk, product, { interest = 0.07, costBps = 66, conditional = false } = {}) {
  const rows = kalshi(tk).map((r) => ({ ...r, spot: spotBefore(product, r.t) })).filter((r) => r.spot != null && r.mark > 0);
  const cash = N * (1 + 1 / 1.5);
  const t0 = rows[0].t;
  const nWeeks = Math.floor((rows.at(-1).t - t0) / WEEK);
  const weeks = new Array(nWeeks).fill(0);
  const wk = (t) => Math.min(nWeeks - 1, Math.max(0, Math.ceil((t - t0) / WEEK) - 1));
  const end = t0 + nWeeks * WEEK;
  const cost = (N * costBps) / 1e4;
  let pos = null; // { qf, qc, lastVal, entryMark }
  let forced = 0, entries = 0, funding = 0, price = 0, zero = 0, held = 0;
  const open = (r) => { pos = { qf: N / r.mark, qc: N / r.spot, entryMark: r.mark, val: 0 }; entries++; weeks[wk(r.t)] -= cost / 2; };
  const close = (r) => { weeks[wk(r.t)] -= cost / 2; pos = null; };
  const want = (i) => {
    if (!conditional) return true;
    const from = rows[i].t - 7 * 86400;
    const win = rows.filter((r) => r.t > from && r.t <= rows[i].t);
    if (win.length < 18) return pos != null;
    const yearly = (win.reduce((s, r) => s + r.fr, 0) / win.length) * (YEAR / (8 * 3600));
    const f = effr(rows[i].t);
    return pos ? yearly >= f + 0.01 : yearly >= f + 0.06;
  };
  if (!conditional) open(rows[0]);
  for (let i = 1; i < rows.length && rows[i].t <= end; i++) {
    const r = rows[i], dt = r.t - rows[i - 1].t, w = wk(r.t);
    if (pos) {
      held += dt;
      const f = r.fr * pos.qf * r.mark; // positive rate: longs pay shorts
      funding += f;
      const val = pos.qc * (r.spot - rows[i - 1].spot) - pos.qf * (r.mark - rows[i - 1].mark);
      price += val;
      weeks[w] += f + val + (interest * (N / 1.5) * dt) / YEAR;
      if (r.fr === 0) zero++;
    }
    weeks[w] -= (effr(r.t) * cash * dt) / YEAR;
    // Forced close: the exit here and the entry at the next funding time are one full round trip.
    if (pos && r.mark > pos.entryMark * 1.4) { close(r); forced++; continue; }
    if (conditional) {
      const wnt = want(i);
      if (pos && !wnt) close(r);
      else if (!pos && wnt) open(r);
    } else if (!pos) open(r);
  }
  if (pos) weeks[nWeeks - 1] -= cost / 2;
  return { ...summarize(weeks, cash), cash, from: iso(t0), to: iso(end), periods: rows.length, entries, forced, fundingDollars: funding, priceDollars: price, shareOfTimeHeld: held / (end - t0) };
}

// ---------- K2: long Kalshi's future, short Bitnomial's
function k2(tk, bnId, { interest = 0.07, costBps = 48 } = {}) {
  const bn = bitnomial(bnId);
  const kr = kalshi(tk).filter((r) => r.mark > 0);
  const cash = N * (1 / 1.5 + 0.5);
  const tb0 = bn[0].t; // end of the first Bitnomial interval: the Bitnomial leg starts here
  const k0 = kr.findIndex((r) => r.t >= tb0);
  const t0 = tb0;
  const last = Math.min(bn.at(-1).t, kr.at(-1).t);
  const nWeeks = Math.floor((last - t0) / WEEK);
  const end = t0 + nWeeks * WEEK;
  const weeks = new Array(nWeeks).fill(0);
  const wk = (t) => Math.min(nWeeks - 1, Math.max(0, Math.ceil((t - t0) / WEEK) - 1));
  const cost = (N * costBps) / 1e4;
  weeks[0] -= cost / 2; weeks[nWeeks - 1] -= cost / 2;
  let qk = N / kr[k0].mark, entryMark = kr[k0].mark;
  const qb = N / bn[0].idx;
  let bnFunding = 0, kFunding = 0, kPrice = 0, bPrice = 0, forced = 0, zero = 0, kPeriods = 0;
  for (let i = 1; i < bn.length && bn[i].t <= end; i++) {
    const r = bn[i], w = wk(r.t);
    const f = r.fr * qb * r.idx; // paid by longs to shorts when positive
    const val = -qb * (r.idx - bn[i - 1].idx);
    bnFunding += f; bPrice += val; weeks[w] += f + val;
  }
  for (let i = k0 + 1; i < kr.length && kr[i].t <= end; i++) {
    const r = kr[i], dt = r.t - kr[i - 1].t, w = wk(r.t);
    const f = -r.fr * qk * r.mark; // the long pays a positive rate
    const val = qk * (r.mark - kr[i - 1].mark);
    kFunding += f; kPrice += val; kPeriods++; if (r.fr === 0) zero++;
    weeks[w] += f + val + (interest * (N / 1.5) * dt) / YEAR - (effr(r.t) * cash * dt) / YEAR;
    if (r.mark < entryMark * 0.6) { weeks[w] -= cost; forced++; entryMark = r.mark; }
  }
  return { ...summarize(weeks, cash), cash, from: iso(t0), to: iso(end), kalshiPeriods: kPeriods, kalshiZeroShare: zero / kPeriods, forced, bitnomialFundingDollars: bnFunding, kalshiFundingDollars: kFunding, priceDollars: kPrice + bPrice };
}

// ---------- descriptive: funding by market
function fundingStats(tk) {
  const r = kalshi(tk);
  if (r.length < 2) return null;
  const perYear = ((r.length - 1) / (r.at(-1).t - r[0].t)) * YEAR;
  const mean = r.reduce((s, x) => s + x.fr, 0) / r.length;
  return { tk, n: r.length, zeroShare: r.filter((x) => x.fr === 0).length / r.length, positiveShare: r.filter((x) => x.fr > 0).length / r.length, yearly: mean * perYear, maxAbs: Math.max(...r.map((x) => Math.abs(x.fr))), minNonZeroAbs: Math.min(...r.filter((x) => x.fr !== 0).map((x) => Math.abs(x.fr)), Infinity) };
}

// ---------- run
const out = { scoredAt: new Date().toISOString(), k1: {}, k2: {}, funding: {} };
const coins = [["bitcoin", "KXBTCPERP", "BTC-USD", 6687], ["ether", "KXETHPERP", "ETH-USD", 6682]];
console.log("Sanity on Kalshi rates (fractions per period; zero threshold 0.0001, cap 0.02):");
for (const [name, tk] of coins) { const s = fundingStats(tk); out.funding[tk] = s; console.log(`  ${name}: ${s.n} periods, zero in ${pct(s.zeroShare, 1)}, positive in ${pct(s.positiveShare, 1)}, mean ${pct(s.yearly)} a year, largest ${s.maxAbs}, smallest non-zero ${s.minNonZeroAbs}`); }

const line = (label, s) => console.log(`  ${label.padEnd(34)} ${pct(s.yearly).padStart(8)} a year over the funds rate on $${Math.round(s.cash)}, t ${s.t.toFixed(2)}, halves ${pct(s.firstHalf)} / ${pct(s.secondHalf)}, ${s.weeks} weeks (${s.positiveWeeks} positive), $${s.dollars.toFixed(0)} -> ${passes(s) ? "meets the bar" : "below the bar"}`);
for (const [structure, fn] of [["K1 short Kalshi, hold the coin", (c, o) => k1(c[1], c[2], o)], ["K2 long Kalshi, short Bitnomial", (c, o) => k2(c[1], c[3], o)]]) {
  const key = structure.slice(0, 2).toLowerCase();
  console.log(`\n${structure}`);
  let all = true;
  for (const c of coins) {
    const p = fn(c, {});
    out[key][c[0]] = { primary: p };
    console.log(` ${c[0]}: ${p.from} to ${p.to} UTC`);
    line("primary (7% interest, costs)", p);
    console.log(`     detail: ${JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => /Dollars|forced|entries|ZeroShare|Periods|periods|worstWeek/.test(k)).map(([k, v]) => [k, typeof v === "number" ? +v.toFixed(4) : v])))}`);
    all = all && passes(p);
    const base = key === "k1" ? 66 : 48;
    for (const [label, o] of [["interest 5.25%", { interest: 0.0525 }], ["interest 3.50%", { interest: 0.035 }], ["no interest", { interest: 0 }], ["no costs", { costBps: 0 }], ["double costs", { costBps: base * 2 }]]) {
      const s = fn(c, o); out[key][c[0]][label] = s; line(label, s);
    }
    if (key === "k1") { const s = k1(c[1], c[2], { conditional: true }); out.k1[c[0]]["conditional rule"] = s; line(`Test C rule (${s.entries} entries, held ${pct(s.shareOfTimeHeld, 0)})`, s); }
  }
  out[key].verdict = all ? "PASS (adds up on published numbers at today's interest terms; not shown executable)" : "FAIL";
  console.log(` VERDICT ${structure.slice(0, 2)}: ${out[key].verdict}`);
}

// risk and gaps
console.log("\nRisk and gaps (not deciding)");
for (const [name, tk, product, id] of coins) {
  const r = kalshi(tk).map((x) => ({ ...x, spot: spotBefore(product, x.t) })).filter((x) => x.spot != null);
  let up8 = 0, dn8 = 0, up7 = 0, dn7 = 0, gap = 0;
  const ratio0 = r[0].mark / r[0].spot;
  for (let i = 1; i < r.length; i++) { const c = r[i].mark / r[i - 1].mark - 1; up8 = Math.max(up8, c); dn8 = Math.min(dn8, c); gap = Math.max(gap, Math.abs(r[i].mark / r[i].spot / ratio0 - 1)); }
  for (let i = 0, j = 0; i < r.length; i++) { while (r[i].t - r[j].t > 7 * 86400) j++; const c = r[i].mark / r[j].mark - 1; up7 = Math.max(up7, c); dn7 = Math.min(dn7, c); }
  const bn = bitnomial(id);
  let gapB = 0; const pairs = [];
  for (const b of bn) { const k = r.reduce((best, x) => (Math.abs(x.t - b.t) < Math.abs(best.t - b.t) ? x : best), r[0]); if (Math.abs(k.t - b.t) <= 5 * 3600) pairs.push(k.mark / b.idx); }
  for (const p of pairs) gapB = Math.max(gapB, Math.abs(p / pairs[0] - 1));
  out.funding[tk].risk = { up8, dn8, up7, dn7, gapToCoin: gap, gapToBitnomial: gapB };
  console.log(`  ${name}: largest move of the Kalshi mark in one period +${pct(up8, 1)} / ${pct(dn8, 1)}, in 7 days +${pct(up7, 1)} / ${pct(dn7, 1)}; mark against the coin drifted at most ${pct(gap)} from its first ratio; against Bitnomial's index (times up to 5 hours apart) ${pct(gapB)}`);
}

// every market with at least 30 rows, by asset class
const markets = JSON.parse(readFileSync(join(dataDir, "markets.json"), "utf8")).markets;
const cls = new Map(markets.map((m) => [m.ticker, m.asset_class]));
const oi = new Map(markets.map((m) => [m.ticker, Number(m.open_interest_notional_value_dollars) || 0]));
const stats = [...new Set(kAll.map((r) => r.tk))].map(fundingStats).filter((s) => s && s.n >= 30);
const by = new Map();
for (const s of stats) { const c = cls.get(s.tk) ?? "unknown"; if (!by.has(c)) by.set(c, []); by.get(c).push(s); }
console.log("\nFunding by asset class, markets with at least 30 periods (not deciding; exploratory)");
out.byClass = {};
for (const [c, arr] of by) {
  const ys = arr.map((s) => s.yearly).sort((a, b) => a - b);
  const med = ys[ys.length >> 1];
  const row = { markets: arr.length, medianYearly: med, minYearly: ys[0], maxYearly: ys.at(-1), meanZeroShare: arr.reduce((s, x) => s + x.zeroShare, 0) / arr.length };
  out.byClass[c] = row;
  console.log(`  ${c.padEnd(9)} ${String(arr.length).padStart(3)} markets: yearly funding median ${pct(med)}, range ${pct(ys[0])} to ${pct(ys.at(-1))}; zero in ${pct(row.meanZeroShare, 0)} of periods on average`);
}
const top = [...stats].sort((a, b) => Math.abs(b.yearly) - Math.abs(a.yearly)).slice(0, 12);
console.log("  twelve markets with the largest yearly funding in absolute value:");
for (const s of top) console.log(`    ${s.tk.padEnd(18)} ${pct(s.yearly).padStart(9)} a year, ${s.n} periods, zero in ${pct(s.zeroShare, 0)}, open interest $${Math.round(oi.get(s.tk) ?? 0).toLocaleString("en-US")}`);
out.allMarkets = stats;
writeFileSync(join(dataDir, "score.json"), JSON.stringify(out, null, 1));
