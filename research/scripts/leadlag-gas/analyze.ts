/**
 * Does the gasoline FUTURE lead Kalshi's weekly gas-price contract? (Offline; reads what fetch.ts saved.)
 *
 *   npx tsx scripts/leadlag-gas/analyze.ts [--dir ../../research-ideas-data/leadlag-gas] [--series KXAAAGASW]
 *
 * The idea: AAA's retail average follows wholesale gasoline with a lag of days to weeks. Kalshi's weekly contract
 * settles on AAA's Monday figure. If traders there under-use the future, then the future's recent move should predict
 * how far Monday's AAA figure ends up from where Kalshi's ladder put it several days earlier.
 *
 * THE RULE BELOW WAS FIXED ON 2026-12-04, BEFORE THE DATA WAS LOOKED AT.
 *   Kalshi's implied median M at time t = the price level where the ladder of "above K" contracts crosses 50%
 *   (linear between the two strikes on either side; each contract valued at the middle of its last hourly bid/ask at
 *   or before t).
 *   PRIMARY TEST: t = 120 hours before the contract closes. Regress (AAA Monday value − M) on the future's change over
 *   the 10 trading days ending at its last daily settlement known at t. Newey-West errors.
 *   It is called a lead only if the slope has |t| >= 2.5 on the whole sample AND the same sign with |t| >= 1.5 in each
 *   half. Everything else printed (5-day change, t = 48 hours before the close, last week's AAA change) is secondary
 *   and cannot rescue a failed primary test.
 *   A lead is not yet a trade: it would then need a walk-forward backtest at real asks with fees, and to clear the
 *   project's thresholds.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ols } from "../../src/stats/ols.js";
import type { Bar } from "../../src/types.js";

const { values } = parseArgs({ options: { dir: { type: "string", default: "../../research-ideas-data/leadlag-gas" }, series: { type: "string", default: "KXAAAGASW" } } });
const dir = path.resolve(values.dir);
interface Ev {
  event: string;
  value: number | null;
  open: number;
  close: number;
  markets: { ticker: string; strike: number; result: string; volume?: number; candles: [number, number | null, number | null, number][] }[];
}
const events = readdirSync(path.join(dir, values.series)).map((f) => JSON.parse(readFileSync(path.join(dir, values.series, f), "utf8")) as Ev).filter((e) => e.value !== null).sort((a, b) => a.close - b.close);
const rb = (JSON.parse(readFileSync(path.join(dir, "RB=F-1d.json"), "utf8")) as Bar[]).sort((a, b) => a.ts - b.ts);

/** Implied median of the ladder at time t; NaN when the ladder does not straddle 50%. */
export function impliedMedian(e: Ev, t: number): { median: number; quoted: number } {
  const pts: { k: number; p: number }[] = [];
  for (const m of e.markets) {
    let last: [number, number | null, number | null, number] | undefined;
    for (const c of m.candles) if (c[0] <= t) last = c;
    if (!last) continue;
    pts.push({ k: m.strike, p: ((last[1] ?? 0) + (last[2] ?? 1)) / 2 });
  }
  pts.sort((a, b) => a.k - b.k);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (a.p >= 0.5 && b.p < 0.5) return { median: a.k + ((a.p - 0.5) / (a.p - b.p)) * (b.k - a.k), quoted: pts.length };
  }
  return { median: NaN, quoted: pts.length };
}
/** Change of the future over `n` trading days ending at its last bar known at t. */
function rbChange(t: number, n: number): number {
  let i = -1;
  for (let j = 0; j < rb.length; j++) if (rb[j].ts <= t) i = j;
  if (i < n || t - rb[i].ts > 5 * 86_400_000) return NaN;
  return rb[i].close - rb[i - n].close;
}

function build(hoursBefore: number, days: number) {
  const rows: { event: string; y: number; x: number; aaa: number; prev: number; m: number; prevChange: number }[] = [];
  let skippedNoMedian = 0;
  for (let j = 1; j < events.length; j++) {
    const e = events[j];
    const p = events[j - 1];
    if (Math.abs(e.close - p.close - 7 * 86_400_000) > 2 * 86_400_000) continue; // need consecutive weeks
    const t = e.close - hoursBefore * 3_600_000;
    const { median } = impliedMedian(e, t);
    const x = rbChange(t, days);
    if (!Number.isFinite(median)) skippedNoMedian++;
    if (!Number.isFinite(median) || !Number.isFinite(x)) continue;
    const pp = j >= 2 ? events[j - 2] : undefined;
    rows.push({ event: e.event, y: e.value! - median, x, aaa: e.value!, prev: p.value!, m: median, prevChange: pp ? p.value! - pp.value! : NaN });
  }
  return { rows, skippedNoMedian };
}
const f = (x: number, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : "n/a");
function reg(label: string, y: number[], x: number[]): { beta: number; t: number } {
  if (y.length < 12) {
    console.log(`  ${label}: only ${y.length} weeks`);
    return { beta: NaN, t: NaN };
  }
  const r = ols(y, [x], { names: ["x"] });
  console.log(`  ${label}: n ${r.n}  slope ${f(r.beta[1])}  Newey-West t ${f(r.tHAC[1], 2)}  (plain t ${f(r.t[1], 2)})  R2 ${f(r.r2)}  intercept ${f(r.beta[0], 4)}`);
  return { beta: r.beta[1], t: r.tHAC[1] };
}

console.log(`${values.series}: ${events.length} settled weekly events with a value, ${new Date(events[0].close).toISOString().slice(0, 10)} .. ${new Date(events.at(-1)!.close).toISOString().slice(0, 10)}; future bars ${rb.length}`);
const { rows, skippedNoMedian } = build(120, 10);
console.log(`PRIMARY (t = 120 h before close, 10-day change of the future): ${rows.length} usable weeks; ${skippedNoMedian} weeks had no ladder straddling 50% at t`);
const sd = (xs: number[]) => Math.sqrt(xs.reduce((s, v) => s + (v - xs.reduce((a, b) => a + b, 0) / xs.length) ** 2, 0) / (xs.length - 1));
console.log(`  AAA − Kalshi median at t: mean ${f(rows.reduce((s, r) => s + r.y, 0) / rows.length, 4)}  s.d. ${f(sd(rows.map((r) => r.y)), 4)} dollars;  future's 10-day change s.d. ${f(sd(rows.map((r) => r.x)), 4)} dollars`);
reg("how much of the future's move reaches AAA in the week  (AAA − last Monday's AAA on the future's change)", rows.map((r) => r.aaa - r.prev), rows.map((r) => r.x));
reg("how much Kalshi has already priced at t                (Kalshi median − last Monday's AAA)", rows.map((r) => r.m - r.prev), rows.map((r) => r.x));
const all = reg("WHAT IS LEFT FOR A TRADER                              (AAA − Kalshi median)", rows.map((r) => r.y), rows.map((r) => r.x));
const half = rows.length >> 1;
const h1 = reg("first half ", rows.slice(0, half).map((r) => r.y), rows.slice(0, half).map((r) => r.x));
const h2 = reg("second half", rows.slice(half).map((r) => r.y), rows.slice(half).map((r) => r.x));
const lead = Math.abs(all.t) >= 2.5 && Math.sign(h1.beta) === Math.sign(all.beta) && Math.sign(h2.beta) === Math.sign(all.beta) && Math.abs(h1.t) >= 1.5 && Math.abs(h2.t) >= 1.5;
console.log(lead ? "RESULT: the future leads Kalshi's weekly gas contract under the pre-declared rule. Next: walk-forward backtest at real asks." : "RESULT: no lead under the pre-declared rule.");

console.log("SECONDARY (cannot rescue the primary test):");
for (const [h, d] of [[120, 5], [48, 10], [48, 5], [144, 10]] as const) {
  const b = build(h, d);
  reg(`t = ${h} h before close, ${d}-day change`, b.rows.map((r) => r.y), b.rows.map((r) => r.x));
}
// Added 2026-12-04 after the first run showed that a strike ladder exists only from March 2026 (before that each week
// listed a single threshold), and before this variant had been run: one contract per week, the one priced nearest 50%
// at t (between 10% and 90%); regress (settled 1 or 0 − its price) on the future's 10-day change. Uses every week.
{
  const y: number[] = [];
  const x: number[] = [];
  for (const e of events) {
    const t = e.close - 120 * 3_600_000;
    let best: { p: number; won: number } | undefined;
    for (const m of e.markets) {
      let last: [number, number | null, number | null, number] | undefined;
      for (const c of m.candles) if (c[0] <= t) last = c;
      if (!last || (m.result !== "yes" && m.result !== "no")) continue;
      const p = ((last[1] ?? 0) + (last[2] ?? 1)) / 2;
      if (p < 0.1 || p > 0.9) continue;
      if (!best || Math.abs(p - 0.5) < Math.abs(best.p - 0.5)) best = { p, won: m.result === "yes" ? 1 : 0 };
    }
    const dx = rbChange(t, 10);
    if (!best || !Number.isFinite(dx)) continue;
    y.push(best.won - best.p);
    x.push(dx);
  }
  reg("one contract per week nearest 50% at t = 120 h: (settled 1/0 − price) on the 10-day change, all weeks", y, x);
}
const withPrev = rows.filter((r) => Number.isFinite(r.prevChange));
reg("last week's AAA change as the predictor (momentum)", withPrev.map((r) => r.y), withPrev.map((r) => r.prevChange));
