// Test K3 scorer (rules: reports/predeclared-2026-12-08-makers.md, "Test K3"). Offline.
//   node scripts/kalshi-perps/score-k3.mjs <kalshi-perps data dir> <effr json> explore|forward
// explore: Tuesday 2026-09-15 to Tuesday 2026-12-08 (not deciding). forward: 2026-12-15 to 2027-02-23 (deciding).
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dataDir, effrFile, mode] = process.argv.slice(2);
const YEAR = 365.25 * 86400;
const N = 10_000;
const WINDOWS = {
  explore: { first: "2026-09-15", last: "2026-12-08", legs: [["gold, February 2027 future", "KXGOLDPERP", "GCG27.CMX", "future"], ["silver, March 2027 future", "KXSILVERPERP", "SIH27.CMX", "future"], ["gold, fund (GLD)", "KXGOLDPERP", "GLD", "fund"]] },
  forward: { first: "2026-12-15", last: "2027-02-23", legs: [["gold, April 2027 future", "KXGOLDPERP", "GCJ27.CMX", "future"], ["silver, March 2027 future", "KXSILVERPERP", "SIH27.CMX", "future"]] },
};
const W = WINDOWS[mode];
if (!W) { console.error("mode must be explore or forward"); process.exit(2); }

const kAll = JSON.parse(readFileSync(join(dataDir, "kalshi-funding.json"), "utf8")).funding_rates;
const kalshi = (tk) => kAll.filter((r) => r.market_ticker === tk).map((r) => ({ t: Math.round(Date.parse(r.funding_time) / 1000), fr: Number(r.funding_rate), mark: Number(r.mark_price) })).sort((a, b) => a.t - b.t);
const effrRaw = JSON.parse(readFileSync(effrFile, "utf8")).refRates.map((r) => [r.effectiveDate, r.percentRate]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
function effr(t) { const day = new Date(t * 1000).toISOString().slice(0, 10); let r = effrRaw[0][1]; for (const [d, p] of effrRaw) { if (d < day) r = p; else break; } return r / 100; }
function bars(symbol) {
  const res = JSON.parse(readFileSync(join(dataDir, `hedge-${symbol}.json`), "utf8")).reply.chart.result[0];
  const q = res.indicators.quote[0];
  return res.timestamp.map((t, i) => ({ t, open: q.open[i], close: q.close[i] })).filter((b) => b.open != null && b.close != null);
}
// The open of the bar that starts at the funding time, or failing that the close of the nearest bar within two hours.
function hedgeAt(bs, T) {
  const exact = bs.find((b) => b.t === T);
  if (exact) return { price: exact.open, how: "open of the bar at the funding time" };
  let best = null;
  for (const b of bs) { const d = Math.abs(b.t - T); if (d <= 7200 && (!best || d < best.d)) best = { d, b }; }
  return best ? { price: best.b.close, how: `close of the bar starting ${Math.round((best.b.t - T) / 60)} min from the funding time` } : null;
}
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const pct = (x, d = 2) => (x * 100).toFixed(d) + "%";

function run(tk, symbol, kind, { interest = 0.07, costBps = 38 } = {}) {
  const bs = bars(symbol);
  const rows = kalshi(tk).filter((r) => day(r.t) >= W.first && day(r.t) <= W.last);
  if (!rows.length || day(rows[0].t) !== W.first) return { error: `no Kalshi funding row on ${W.first}` };
  const marks = rows.filter((r) => new Date(r.t * 1000).getUTCDay() === 2); // Tuesdays
  if (day(marks.at(-1).t) !== W.last) return { error: `funding history ends ${day(rows.at(-1).t)}, before ${W.last}` };
  const missing = marks.filter((r) => !hedgeAt(bs, r.t));
  if (missing.length > 1) return { error: `not scorable as declared: ${missing.length} Tuesdays without a hedge bar within two hours (${missing.map((r) => day(r.t)).join(", ")})` };
  const cashPer = kind === "future" ? 1 / 1.5 + 0.2 : 1 / 1.5 + 1;
  const cash = N * cashPer;
  const cost = (N * costBps) / 1e4;
  const nWeeks = marks.length - 1;
  const weeks = new Array(nWeeks).fill(0);
  const weekOf = (t) => marks.findIndex((m, i) => i > 0 && t <= m.t) - 1;
  let h0 = hedgeAt(bs, rows[0].t);
  let pos = { qf: N / rows[0].mark, qh: N / h0.price, entryMark: rows[0].mark, lastMark: rows[0].mark, lastHedge: h0.price };
  weeks[0] -= cost / 2; weeks[nWeeks - 1] -= cost / 2;
  let funding = 0, price = 0, forced = 0, zero = 0;
  const basis = [h0.price / rows[0].mark];
  const hows = new Set([h0.how]);
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], dt = r.t - rows[i - 1].t, w = weekOf(r.t);
    weeks[w] -= (effr(r.t) * cash * dt) / YEAR;
    if (!pos) { const h = hedgeAt(bs, r.t); if (h) pos = { qf: N / r.mark, qh: N / h.price, entryMark: r.mark, lastMark: r.mark, lastHedge: h.price }; continue; }
    const f = r.fr * pos.qf * r.mark;
    funding += f; if (r.fr === 0) zero++;
    weeks[w] += f + (interest * (N / 1.5) * dt) / YEAR;
    const isMark = new Date(r.t * 1000).getUTCDay() === 2;
    const force = r.mark > pos.entryMark * 1.3;
    if (isMark || force) {
      const h = hedgeAt(bs, r.t);
      if (h) {
        hows.add(h.how);
        const v = pos.qh * (h.price - pos.lastHedge) - pos.qf * (r.mark - pos.lastMark);
        price += v; weeks[w] += v; pos.lastHedge = h.price; pos.lastMark = r.mark;
        if (isMark) basis.push(h.price / r.mark);
      }
      if (force) { weeks[w] -= cost; forced++; pos = null; }
    }
  }
  const x = weeks.map((v) => v / cash), n = x.length;
  const mean = x.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(x.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1));
  const half = Math.floor(n / 2), k = YEAR / (7 * 86400);
  const s = { weeks: n, cash, yearly: mean * k, t: mean / (sd / Math.sqrt(n)), firstHalf: (x.slice(0, half).reduce((a, v) => a + v, 0) / half) * k, secondHalf: (x.slice(half).reduce((a, v) => a + v, 0) / (n - half)) * k, positiveWeeks: x.filter((v) => v > 0).length, dollars: weeks.reduce((a, v) => a + v, 0), funding, price, forced, zeroDays: zero, days: rows.length - 1 };
  s.fundingYearly = funding / N / ((rows.at(-1).t - rows[0].t) / YEAR);
  s.basisRange = [Math.min(...basis) / basis[0] - 1, Math.max(...basis) / basis[0] - 1];
  s.basisFirstLast = [basis[0], basis.at(-1)];
  s.hows = [...hows];
  s.meets = s.yearly >= 0.04 && s.t >= 2.0 && s.firstHalf > 0 && s.secondHalf > 0;
  return s;
}

console.log(`Test K3, ${mode === "explore" ? "exploratory look (not deciding)" : "forward test (deciding for gold)"}: ${W.first} to ${W.last}`);
for (const [label, tk, symbol, kind] of W.legs) {
  const p = run(tk, symbol, kind);
  console.log(`\n${label} (${tk} against ${symbol})`);
  if (p.error) { console.log("  " + p.error); continue; }
  const line = (name, s) => console.log(`  ${name.padEnd(30)} ${pct(s.yearly).padStart(8)} a year over the funds rate on $${Math.round(s.cash)}, t ${s.t.toFixed(2)}, halves ${pct(s.firstHalf)} / ${pct(s.secondHalf)}, ${s.weeks} weeks (${s.positiveWeeks} positive), $${s.dollars.toFixed(0)} -> ${s.meets ? "meets the bar" : "below the bar"}`);
  line("primary (7% interest, costs)", p);
  console.log(`     funding $${p.funding.toFixed(2)} over ${p.days} days (${pct(p.fundingYearly)} a year of the position; ${p.zeroDays} days at zero); price result $${p.price.toFixed(2)}; forced closes ${p.forced}`);
  console.log(`     hedge price over Kalshi mark: first ${p.basisFirstLast[0].toFixed(5)}, last ${p.basisFirstLast[1].toFixed(5)}; range against the first ${pct(p.basisRange[0])} to ${pct(p.basisRange[1])}; hedge price taken as: ${p.hows.join("; ")}`);
  for (const [name, o] of [["interest 5.25%", { interest: 0.0525 }], ["interest 3.50%", { interest: 0.035 }], ["no interest", { interest: 0 }], ["no costs", { costBps: 0 }], ["double costs", { costBps: 76 }]]) line(name, run(tk, symbol, kind, o));
}
