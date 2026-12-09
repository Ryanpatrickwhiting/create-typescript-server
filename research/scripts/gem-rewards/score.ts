// Run from research/: node --import tsx scripts/gem-rewards/score.ts <books-dir> <work-dir> [--smoke]
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { history } from "../../src/gemrewards/history.js";
import { iso } from "../../src/gemrewards/public.js";
import { coverage, readRows, sampledBudgets } from "../../src/gemrewards/recording.js";
import { summarize } from "../../src/gemrewards/rules.js";
import { evaluate } from "../../src/gemrewards/evaluate.js";

const { positionals, values } = parseArgs({ allowPositionals: true, options: { smoke: { type: "boolean" } } });
if (positionals.length !== 2) throw new Error("supply <recording-dir> <cache-dir> [--smoke]");
const [books, work] = positionals.map(p => resolve(p));
if (books === work) throw new Error("use a separate cache directory");
const c = await coverage(books);
const h = await history(work, c.spans);
const { firstFrame: f, firstSweep: s } = c;
const categories: Record<string, { pools: number; dollars: number }> = {};
const budgets = sampledBudgets(f, s.symbols);
for (const events of f.pools.values()) {
  const budget = Number(events[0].daily_pool_usd);
  const category = [...new Set(events.map(e => f.u.catalog[e.event_ticker]?.category ?? "unknown"))].sort().join("/");
  const cat = categories[category] ??= { pools: 0, dollars: 0 };
  cat.pools++; cat.dollars += budget;
}
const makerCounts = f.u.events.map(e => e.qualifying_maker_count);
console.log("First catalog", JSON.stringify({
  listTime: iso(f.u.listTime), lastScoreDate: f.u.scoreDate, events: f.events.size, contracts: f.contracts.size, pools: f.pools.size,
  dailyPoolUSD: budgets.total, categories, makerCountRange: [Math.min(...makerCounts), Math.max(...makerCounts)],
  firstSweepContracts: s.symbols.size, touchedUSD: budgets.touched, fullySampledUSD: budgets.complete,
  touchedFraction: c.touchedFraction, completeFraction: c.completeFraction
}));
const st = c.stats;
const prints = [...h.tapes.values()].reduce((n, ps) => n + ps.length, 0);
const settled = [...c.spans].filter(([id, sp]) => h.settlements.get(sp.event)?.contracts.some(v =>
  v.instrumentSymbol === id && v.status === "settled" && ["yes", "no"].includes(v.resolutionSide ?? ""))).length;
function distribution(values: typeof st.intervalMs, factor = 1) {
  return values ? [values.min, values.p50, values.p95, values.max].map(n => +(n / factor).toFixed(3)).join("/") : "unavailable";
}
console.log(`Recorded ${iso(c.first)} to ${iso(c.last)}`);
console.log(`${st.contracts} contracts, ${st.snapshots} snapshots, ${st.openJoinable} open and joinable (${st.joinable} within spread)`);
console.log(`${st.intervals} intervals, seconds min/p50/p95/max ${distribution(st.intervalMs,1000)}, ${st.gaps} gaps over 180s`);
console.log(`Zero published makers in ${st.zeroMakerEventMinutes} event-minutes across ${st.zeroMakerWallMinutes} clock minutes`);
console.log(`${prints} prints, ${h.tapes.size} tapes, ${h.settlements.size} event lookups, ${settled} settled contracts, ${h.errors.length} history failures`);
console.log(`${st.sweeps} sweeps, books min/p50/p95/max ${distribution(st.booksPerSweep)}, seconds ${distribution(st.sweepMs,1000)}`);
console.log(`Request ms min/p50/p95/max ${distribution(st.requestMs)}, dummy timestamp lag ms ${distribution(st.dummyLevelLagMs)}, history requests ${h.requests}`);
for (const err of h.errors) console.error(err);
if (!values.smoke) {
  const result = await evaluate(readRows(books), c.spans, h, c.last);
  for (const reason of result.blocked) console.error("Excluded", reason);
  const rows = result.rows;
  for (const withRebate of [false, true]) {
    const { pass, ...metrics } = summarize(rows, c.coveredDays, withRebate, c.utcDays);
    const identified = rows.every(r => r.series !== "unreported");
    let verdict = withRebate ? "descriptive" : pass ? "PASS" : "FAIL";
    if (!withRebate && !identified) verdict = "FAIL (series attribution incomplete)";
    if (h.errors.length || result.blocked.length) verdict = withRebate ? "observed subset only" : "FAIL (incomplete public data, observed subset only)";
    console.log("Test G", withRebate ? "with rebate" : "without rebate", verdict, JSON.stringify(metrics));
  }
  const cuts = new Map<string, typeof rows>();
  for (const label of ["length <=1h", "length >1h", "makers 0-1", "makers 2-4", "makers 5+"]) cuts.set(label, []);
  for (const r of rows) for (const label of ["series " + r.series, r.length, r.makers]) {
    if (!cuts.has(label)) cuts.set(label, []);
    cuts.get(label)!.push(r);
  }
  for (const [label, subset] of cuts) {
    const { pass: unused, ...noRebate } = summarize(subset, c.coveredDays, false, c.utcDays);
    console.log("Cut", label, JSON.stringify({ ...noRebate, totalWithRebate: noRebate.total + noRebate.rebate }));
  }
}
