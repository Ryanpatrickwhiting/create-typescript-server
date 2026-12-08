// Read-only: score the two nowcast tests by the rules in src/nowcast/rules.ts.
// Usage: node --import tsx scripts/nowcast-lag/score.ts <data dir>
// Reads nowcast_month.json, markets.json and tapes/*.json under <data dir>; writes <data dir>/score.json.
import fs from "node:fs";
import path from "node:path";
import {
  D_HORIZON_MS, D_SECONDARY_HORIZONS_MS, SAMPLE_FIRST, SAMPLE_LAST,
  heldProfit, nearestStrike, parseChart, publicMs, reference, scoreGap, scoreMonth, scoreUpdate, sigmaBefore, tStat, updates, verdictD, verdictS,
  type Chart, type StrikeTape, type Trade,
} from "../../src/nowcast/rules.js";

const dir = process.argv[2]!;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const charts: Chart[] = (JSON.parse(fs.readFileSync(path.join(dir, "nowcast_month.json"), "utf8").replace(/^﻿/, "")) as Parameters<typeof parseChart>[0][]).map(parseChart);
const chartOf = new Map(charts.map((c) => [c.target, c]));

interface Market { ticker: string; event: string; strikeType: string | null; floor: number | null; sub: string | null; result: string; close: string }
const listing = (JSON.parse(fs.readFileSync(path.join(dir, "markets.json"), "utf8")) as { markets: Market[] }).markets;
const strikeOf = (m: Market): number | null => {
  if (m.strikeType === "greater" && m.floor !== null) return Number(m.floor);
  const s = m.strikeType === null ? (m.sub ?? "").match(/^Above (-?\d+(?:\.\d+)?)%$/) : null;
  return s ? Number(s[1]) : null;
};
const targetOf = (event: string): string | null => {
  const m = event.match(/-(\d{2})([A-Z]{3})$/);
  const i = m ? MONTHS.indexOf(m[2]!) : -1;
  return m && i >= 0 ? `20${m[1]}-${String(i + 1).padStart(2, "0")}` : null;
};
const byEvent = new Map<string, Market[]>();
for (const m of listing) byEvent.set(m.event, [...(byEvent.get(m.event) ?? []), m]);
const loadTape = (ticker: string): Trade[] | null => {
  const file = path.join(dir, "tapes", `${ticker}.json`);
  if (!fs.existsSync(file)) return null;
  return (JSON.parse(fs.readFileSync(file, "utf8")) as { trades: Trade[] }).trades.map((t) => ({ ts: t.ts, yes: t.yes, count: t.count })).sort((a, b) => a.ts - b.ts);
};

const counts: Record<string, number> = { events: 0, outsideSample: 0, noChart: 0, notSettled: 0, missingTapes: 0, noSigma: 0 };
const horizons = [D_HORIZON_MS, ...D_SECONDARY_HORIZONS_MS];
const dKinds: Record<string, Record<string, number>> = {};
const dScored: Record<string, { month: string; drift: number; net: number; date: string; strike: number; direction: number; entry: number; exit: number }[]> = {};
for (const h of horizons) { dKinds[String(h)] = {}; dScored[String(h)] = []; }
const dHeld: { month: string; profit: number }[] = [];
const sMonths: { month: string; outcome: ReturnType<typeof scoreMonth>; nowcast: number; sigma: number; actual: number | null; hoursToClose: number }[] = [];
const sAll: { month: string; profit: number }[] = [];
const brier: { month: string; price: number; prob: number; yes: boolean }[] = [];
let tradesTotal = 0;

for (const [event, ms] of [...byEvent].sort((a, b) => (targetOf(a[0]) ?? "").localeCompare(targetOf(b[0]) ?? ""))) {
  const target = targetOf(event);
  if (!target || target < SAMPLE_FIRST || target > SAMPLE_LAST) { counts.outsideSample!++; continue; }
  const settled = ms.filter((m) => (m.result === "yes" || m.result === "no") && strikeOf(m) !== null);
  if (!settled.length) { counts.notSettled!++; continue; }
  const chart = chartOf.get(target);
  if (!chart) { counts.noChart!++; continue; }
  counts.events!++;
  const closeMs = Math.min(...settled.map((m) => Date.parse(m.close)));
  const strikes: StrikeTape[] = [];
  for (const m of settled) {
    const trades = loadTape(m.ticker);
    if (!trades) { counts.missingTapes!++; continue; }
    tradesTotal += trades.length;
    strikes.push({ strike: strikeOf(m)!, trades, settledYes: m.result === "yes" });
  }
  const before: Chart = { ...chart, points: chart.points.filter((p) => publicMs(p.date) < closeMs) };
  if (!before.points.length || !strikes.length) continue;

  // Test D
  for (const u of updates(before)) {
    const T = publicMs(u.date);
    const x = nearestStrike(strikes.map((s) => s.strike), u.to);
    const s = strikes.find((k) => k.strike === x)!;
    for (const h of horizons) {
      const o = scoreUpdate(s.trades, T, closeMs, u.direction, h);
      dKinds[String(h)]![o.kind] = (dKinds[String(h)]![o.kind] ?? 0) + 1;
      if (o.kind === "scored") dScored[String(h)]!.push({ month: target, drift: o.drift, net: o.net, date: u.date, strike: s.strike, direction: u.direction, entry: o.entry.yes, exit: o.exit.yes });
      if (h === D_HORIZON_MS && (o.kind === "scored" || o.kind === "no exit")) dHeld.push({ month: target, profit: heldProfit(o.entry.yes, u.direction, s.settledYes) });
    }
  }

  // Test S
  const last = before.points[before.points.length - 1]!;
  const T = publicMs(last.date);
  const sigma = sigmaBefore(charts, target);
  if (sigma === null) { counts.noSigma!++; continue; }
  sMonths.push({ month: target, outcome: scoreMonth(strikes, T, closeMs, last.value, sigma), nowcast: last.value, sigma, actual: chart.actual, hoursToClose: (closeMs - T) / 3_600_000 });
  for (const s of strikes) {
    const ref = reference(s, T, last.value, sigma);
    if (!ref) continue;
    brier.push({ month: target, price: ref.price, prob: ref.prob, yes: s.settledYes });
    const o = scoreGap(s, T, closeMs, ref);
    if (o.kind === "scored") sAll.push({ month: target, profit: o.profit });
  }
}

const summarizeD = (h: number) => {
  const scored = dScored[String(h)]!;
  const v = verdictD(scored);
  const months = [...new Set(scored.map((s) => s.month))].sort();
  const driftT = tStat(months.map((m) => mean(scored.filter((s) => s.month === m).map((s) => s.drift))));
  return {
    horizonHours: h / 3_600_000, kinds: dKinds[String(h)], scored: scored.length, months: v.months, meanDrift: r4(v.meanDrift), meanNet: r4(v.meanNet), tNetByMonth: r4(v.t), tDriftByMonth: r4(driftT),
    up: scored.filter((s) => s.drift > 1e-9).length, flat: scored.filter((s) => Math.abs(s.drift) <= 1e-9).length, down: scored.filter((s) => s.drift < -1e-9).length,
    verdict: { result: v.result, reasons: v.reasons },
  };
};
const heldMonths = [...new Set(dHeld.map((s) => s.month))].sort();
const sScored = sMonths.filter((m) => m.outcome.kind === "scored");
const sProfits = sScored.map((m) => (m.outcome.kind === "scored" ? m.outcome.profit : 0));
const vS = verdictS(sProfits);
const sKinds: Record<string, number> = {};
for (const m of sMonths) sKinds[m.outcome.kind] = (sKinds[m.outcome.kind] ?? 0) + 1;
const allMonths = [...new Set(sAll.map((s) => s.month))].sort();
const b = (f: (x: (typeof brier)[number]) => number) => r4(mean(brier.map((x) => (f(x) - (x.yes ? 1 : 0)) ** 2)));
const brierMonths = [...new Set(brier.map((x) => x.month))].sort();
const brierDiffByMonth = brierMonths.map((m) => { const xs = brier.filter((x) => x.month === m); return mean(xs.map((x) => (x.price - (x.yes ? 1 : 0)) ** 2 - (x.prob - (x.yes ? 1 : 0)) ** 2)); });
const errors = sMonths.filter((m) => m.actual !== null).map((m) => m.actual! - m.nowcast);
const result = {
  scored: new Date().toISOString(), sample: { first: SAMPLE_FIRST, last: SAMPLE_LAST }, counts, tradesInTapes: tradesTotal,
  testD: { primary: summarizeD(D_HORIZON_MS), secondary: D_SECONDARY_HORIZONS_MS.map(summarizeD), heldToSettlement: { signals: dHeld.length, months: heldMonths.length, meanProfit: r4(mean(dHeld.map((s) => s.profit))), tByMonth: r4(tStat(heldMonths.map((m) => mean(dHeld.filter((s) => s.month === m).map((s) => s.profit))))) }, signals: dScored[String(D_HORIZON_MS)] },
  testS: {
    months: sMonths.length, kinds: sKinds, scored: sScored.length, meanProfit: r4(vS.mean), t: r4(vS.t), wins: sProfits.filter((p) => p > 0).length, verdict: { result: vS.result, reasons: vS.reasons },
    medianHoursFromNowcastToClose: sMonths.map((m) => m.hoursToClose).sort((x, y) => x - y)[Math.floor(sMonths.length / 2)] ?? null,
    nowcastErrorInSample: { months: errors.length, rms: r4(Math.sqrt(mean(errors.map((e) => e * e)))), mean: r4(mean(errors)) },
    allGaps: { signals: sAll.length, months: allMonths.length, meanProfit: r4(mean(sAll.map((s) => s.profit))), tByMonth: r4(tStat(allMonths.map((m) => mean(sAll.filter((s) => s.month === m).map((s) => s.profit))))) },
    brier: { strikes: brier.length, months: brierMonths.length, market: b((x) => x.price), nowcast: b((x) => x.prob), blend: b((x) => (x.price + x.prob) / 2), tMarketMinusNowcastByMonth: r4(tStat(brierDiffByMonth)), monthsNowcastBetter: brierDiffByMonth.filter((d) => d > 0).length },
    byMonth: sMonths.map((m) => ({ month: m.month, nowcast: r4(m.nowcast), sigma: r4(m.sigma), actual: m.actual, ...(m.outcome.kind === "scored" ? { strike: m.outcome.strike, gap: r4(m.outcome.gap), direction: m.outcome.direction, entry: m.outcome.entry.yes, profit: r4(m.outcome.profit) } : { kind: m.outcome.kind }) })),
  },
};
fs.writeFileSync(path.join(dir, "score.json"), JSON.stringify(result, null, 1));
console.log("counts", JSON.stringify(counts), "| trades in tapes", tradesTotal);
console.log("\n== Test D (delayed reaction to daily updates) ==");
for (const s of [result.testD.primary, ...result.testD.secondary]) console.log(JSON.stringify(s));
console.log("held to settlement:", JSON.stringify(result.testD.heldToSettlement));
console.log("\n== Test S (last nowcast against last price) ==");
const { byMonth, ...sRest } = result.testS;
console.log(JSON.stringify(sRest));
for (const m of byMonth) console.log("  ", JSON.stringify(m));
