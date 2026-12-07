// Read-only: for each KXEOWEEK market, summarise trades after the counting period ended.
import fs from "node:fs";
const rows = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
function periodEnd(event) {
  // KXEOWEEK-26NOV21 -> period ends Saturday Nov 21 23:59:59 ET = next day 05:00 UTC (EST) or 04:00 UTC (EDT)
  const m = event.match(/-(\d\d)([A-Z]{3})(\d\d)$/);
  const y = 2000 + Number(m[1]), mo = MON[m[2]], d = Number(m[3]);
  const est = Date.UTC(y, mo, d + 1, 5, 0, 0); // assume EST; EDT weeks (before Nov 1) end one hour earlier
  const edt = y === 2026 && (mo < 10 || (mo === 10 && d < 1));
  return edt ? est - 3600_000 : est;
}
const fee = (p) => 0.07 * p * (1 - p);
let tot = { n: 0, cost: 0, pnl: 0 };
for (const r of rows) {
  if (!r.trades.length) continue;
  const end = periodEnd(r.event);
  const after = r.trades.filter((t) => Date.parse(t.ts) >= end);
  const during = r.trades.filter((t) => Date.parse(t.ts) < end);
  const sum = (a) => a.reduce((s, t) => s + t.n, 0);
  const vw = (a) => (sum(a) ? a.reduce((s, t) => s + t.n * t.yes, 0) / sum(a) : NaN);
  const won = r.result === "yes" ? 1 : 0;
  // A buyer of the winning side at each post-period trade price (taker fee on every contract).
  let pnl = 0, cost = 0;
  for (const t of after) {
    const p = won ? t.yes : 1 - t.yes;
    pnl += t.n * (1 - p - fee(p));
    cost += t.n * p;
  }
  tot.n += sum(after); tot.cost += cost; tot.pnl += pnl;
  const lo = after.length ? Math.min(...after.map((t) => t.yes)) : NaN, hi = after.length ? Math.max(...after.map((t) => t.yes)) : NaN;
  console.log(
    r.ticker.padEnd(20), r.result.padEnd(3),
    "during", String(Math.round(sum(during))).padStart(6), "vwYes", vw(during).toFixed(3),
    "| after", String(Math.round(sum(after))).padStart(6), "vwYes", vw(after).toFixed(3), "min", lo.toFixed(3), "max", hi.toFixed(3),
    "| winner-side pnl $" + pnl.toFixed(0), "on $" + cost.toFixed(0), "last", after.at(-1)?.ts?.slice(0, 16) ?? "",
  );
}
console.log("TOTAL after-period contracts", Math.round(tot.n), "cost $" + tot.cost.toFixed(0), "pnl $" + tot.pnl.toFixed(0), "return", ((tot.pnl / tot.cost) * 100).toFixed(2) + "%");
