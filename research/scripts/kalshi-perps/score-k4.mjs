// Test K4 scorer (rules: reports/predeclared-2026-12-08-makers.md, "Test K4"). Offline.
//   node scripts/kalshi-perps/score-k4.mjs <kalshi-perps data dir> <effr json> explore|forward
// explore: Tuesday 2026-11-10 to Tuesday 2026-12-08 (not deciding). forward: 2026-12-15 to 2027-02-23.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dataDir, effrFile, mode] = process.argv.slice(2);
const YEAR = 365.25 * 86400;
const N = 10_000;
const CASH = 2 * (N / 1.5);
const W = { explore: ["2026-11-10", "2026-12-08"], forward: ["2026-12-15", "2027-02-23"] }[mode];
if (!W) { console.error("mode must be explore or forward"); process.exit(2); }
const PAIRS = [["US 500 pair (decides)", "KXUS500PERP", "KXSPYPERP"], ["Tech 100 pair (beside it)", "KXUSTECH100PERP", "KXQQQPERP"]];

const kAll = JSON.parse(readFileSync(join(dataDir, "kalshi-funding.json"), "utf8")).funding_rates;
const rowsOf = (tk) => new Map(kAll.filter((r) => r.market_ticker === tk).map((r) => [Math.round(Date.parse(r.funding_time) / 1000), { fr: Number(r.funding_rate), mark: Number(r.mark_price) }]));
const effrRaw = JSON.parse(readFileSync(effrFile, "utf8")).refRates.map((r) => [r.effectiveDate, r.percentRate]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
function effr(t) { const day = new Date(t * 1000).toISOString().slice(0, 10); let r = effrRaw[0][1]; for (const [d, p] of effrRaw) { if (d < day) r = p; else break; } return r / 100; }
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const pct = (x, d = 2) => (x * 100).toFixed(d) + "%";

function run(shortTk, longTk, { interest = 0.07, cost = 37.44 } = {}) {
  const S = rowsOf(shortTk), L = rowsOf(longTk);
  const times = [...S.keys()].filter((t) => L.has(t) && day(t) >= W[0] && day(t) <= W[1]).sort((a, b) => a - b);
  if (!times.length || day(times[0]) !== W[0]) return { error: `no funding row for both legs on ${W[0]}` };
  if (day(times.at(-1)) !== W[1]) return { error: `funding history ends ${day(times.at(-1))}, before ${W[1]}` };
  const marks = times.filter((t) => new Date(t * 1000).getUTCDay() === 2);
  const nWeeks = marks.length - 1;
  const weeks = new Array(nWeeks).fill(0);
  const weekOf = (t) => marks.findIndex((m, i) => i > 0 && t <= m) - 1;
  weeks[0] -= cost / 2; weeks[nWeeks - 1] -= cost / 2;
  const open = (t) => ({ qs: N / S.get(t).mark, ql: N / L.get(t).mark, es: S.get(t).mark, el: L.get(t).mark, ls: S.get(t).mark, ll: L.get(t).mark });
  let pos = open(times[0]);
  let fShort = 0, fLong = 0, price = 0, forced = 0;
  for (let i = 1; i < times.length; i++) {
    const t = times[i], dt = t - times[i - 1], w = weekOf(t), s = S.get(t), l = L.get(t);
    weeks[w] += ((interest - effr(t)) * CASH * dt) / YEAR;
    if (!pos) { pos = open(t); continue; }
    const fs = s.fr * pos.qs * s.mark, fl = -l.fr * pos.ql * l.mark;
    fShort += fs; fLong += fl; weeks[w] += fs + fl;
    const force = s.mark > pos.es * 1.4 || l.mark < pos.el * 0.6;
    if (new Date(t * 1000).getUTCDay() === 2 || force) {
      const v = pos.ql * (l.mark - pos.ll) - pos.qs * (s.mark - pos.ls);
      price += v; weeks[w] += v; pos.ll = l.mark; pos.ls = s.mark;
    }
    if (force) { weeks[w] -= cost; forced++; pos = null; }
  }
  const x = weeks.map((v) => v / CASH), n = x.length, k = YEAR / (7 * 86400);
  const mean = x.reduce((a, v) => a + v, 0) / n;
  const sd = Math.sqrt(x.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1));
  const half = Math.floor(n / 2);
  const yrs = (times.at(-1) - times[0]) / YEAR;
  const r = { weeks: n, days: times.length - 1, yearly: mean * k, t: mean / (sd / Math.sqrt(n)), firstHalf: (x.slice(0, half).reduce((a, v) => a + v, 0) / half) * k, secondHalf: (x.slice(half).reduce((a, v) => a + v, 0) / (n - half)) * k, dollars: weeks.reduce((a, v) => a + v, 0), fShort, fLong, price, forced, shortFundingYearly: fShort / N / yrs, longFundingYearly: -fLong / N / yrs };
  r.meets = r.yearly >= 0.04 && r.t >= 2.0 && r.firstHalf > 0 && r.secondHalf > 0;
  return r;
}

console.log(`Test K4, ${mode === "explore" ? "look at the past (not deciding)" : "forward test"}: ${W[0]} to ${W[1]}; cash tied up $${Math.round(CASH)}`);
for (const [label, s, l] of PAIRS) {
  console.log(`\n${label}: short ${s}, long ${l}`);
  const p = run(s, l);
  if (p.error) { console.log("  " + p.error); continue; }
  const line = (name, r) => console.log(`  ${name.padEnd(30)} ${pct(r.yearly).padStart(8)} a year over the funds rate, t ${r.t.toFixed(2)}, halves ${pct(r.firstHalf)} / ${pct(r.secondHalf)}, ${r.weeks} weeks, $${r.dollars.toFixed(2)} -> ${r.meets ? "meets the bar" : "below the bar"}`);
  line("primary (7% interest, costs)", p);
  console.log(`     ${p.days} days; funding received on the short $${p.fShort.toFixed(2)} (${pct(p.shortFundingYearly)} a year); funding on the long $${p.fLong.toFixed(2)} (longs paid ${pct(p.longFundingYearly)} a year); price result $${p.price.toFixed(2)}; forced closes ${p.forced}`);
  for (const [name, o] of [["interest 5.25%", { interest: 0.0525 }], ["interest 3.50%", { interest: 0.035 }], ["no interest", { interest: 0 }], ["no costs", { cost: 0 }], ["double costs", { cost: 74.88 }]]) line(name, run(s, l, o));
}
