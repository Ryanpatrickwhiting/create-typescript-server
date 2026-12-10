/**
 * Task H: what moved first at the December 9, 2026 FOMC decision and at the December 10 CPI release?
 * The December buckets stop trading on Kalshi before the decision, so this uses the JANUARY 2027 buckets:
 * each venue's implied expected rate change (probability-weighted over the five buckets, in basis points),
 * beside the 2-year Treasury future (ZT=F, sign-flipped so that hawkish is up).
 *
 * Needs minute bars in the database named by RESEARCH_DB (a copy, never the collector's):
 *   RESEARCH_DB=<copy> npx tsx src/backfill.ts --slice fed-jan --days 5
 *   RESEARCH_DB=<copy> npx tsx src/backfill.ts --slice fed-dec --days 5      (for ZT=F one-minute bars)
 *   RESEARCH_DB=<copy> npx tsx scripts/task-h-fomc-event.ts > <out.md>
 */
import { loadBars } from "../src/lib/db.js";
import { getEventMarkets } from "../src/venues/kalshi.js";
import { getEventBySlug } from "../src/venues/polymarket.js";
import { alignAsOf, barsToPoints } from "../src/stats/align.js";
import { eventStudy } from "../src/stats/eventstudy.js";
import type { Point } from "../src/types.js";

const MIN = 60_000;
const KALSHI_BP: Record<string, number> = { C26: -50, C25: -25, H0: 0, H25: 25, H26: 50 };
const from = Date.UTC(2026, 11, 8, 0, 0, 0);

function polyBp(question: string): number | undefined {
  const q = question.toLowerCase();
  if (q.includes("no change")) return 0;
  const dec = q.includes("decrease") || q.includes("cut");
  const inc = q.includes("increase") || q.includes("hike") || q.includes("raise");
  const fifty = q.includes("50");
  if (dec) return fifty ? -50 : -25;
  if (inc) return fifty ? 50 : 25;
  return undefined;
}

function implied(pts: Record<string, Point[]>): Point[] {
  const f = alignAsOf(pts, { step: MIN, start: Math.ceil(from / MIN) * MIN });
  const out: Point[] = [];
  for (let i = 0; i < f.ts.length; i++) {
    let s = 0;
    let w = 0;
    for (const bp of Object.keys(pts)) {
      s += +bp * f.cols[bp][i];
      w += f.cols[bp][i];
    }
    if (Number.isFinite(s) && w > 0) out.push({ ts: f.ts[i], value: s / w });
  }
  return out;
}

const k = await getEventMarkets("KXFEDDECISION-27JAN");
const p = await getEventBySlug("fed-decision-in-january-20260729233815502");
const kPts: Record<string, Point[]> = {};
for (const m of k) {
  const bp = KALSHI_BP[m.ticker.split("-").pop()!];
  if (bp === undefined) continue;
  kPts[bp] = loadBars("kalshi:" + m.ticker, 60, from).map((b) => ({
    ts: b.ts,
    value: b.bidClose !== undefined && b.askClose !== undefined && b.bidClose > 0 && b.askClose < 1 ? (b.bidClose + b.askClose) / 2 : b.close,
  }));
}
const pPts: Record<string, Point[]> = {};
const mapping: string[] = [];
for (const m of p!.markets) {
  const bp = polyBp(m.question ?? "");
  mapping.push(`${bp ?? "?"} bp <- "${m.question}"`);
  if (bp === undefined) continue;
  pPts[bp] = barsToPoints(loadBars("polymarket:" + m.yesTokenId, 60, from), "close");
}
const zt = barsToPoints(loadBars("yahoo:ZT=F", 60, from), "close").map((x) => ({ ts: x.ts, value: -Math.log(x.value) }));
const f = alignAsOf({ kalshi: implied(kPts), polymarket: implied(pPts), zt }, { step: MIN });

const events: [string, number][] = [
  ["FOMC statement", Date.UTC(2026, 11, 9, 19, 0, 0)],
  ["Press conference starts", Date.UTC(2026, 11, 9, 19, 30, 0)],
  ["November CPI", Date.UTC(2026, 11, 10, 13, 30, 0)],
];
console.log("# Task H: the December 9 decision and the December 10 CPI, on the January 2027 buckets\n");
console.log(`Generated ${new Date().toISOString()}. One-minute grid. Kalshi: midpoint of the minute's closing bid and ask; Polymarket (international): last price of the minute; ZT=F: minus log price, times 10,000. Buckets found: Kalshi ${Object.keys(kPts).length}, Polymarket ${Object.keys(pPts).length}; bars: ${Object.values(kPts).map((a) => a.length).join("/")} and ${Object.values(pPts).map((a) => a.length).join("/")}; ZT ${zt.length}.\n`);
console.log("Polymarket bucket mapping (from each market's question):\n");
for (const s of mapping) console.log("- " + s);
const res = eventStudy(f.ts, f.cols, events.map((e) => e[1]), { pre: 30 * MIN, post: 60 * MIN, fractions: [0.5], transform: "diff", crossing: "first", minAbsMove: { kalshi: 0.05, polymarket: 0.05, zt: 1e-5 } });
console.log("\n## Move over the window (30 minutes before to 60 after) and minutes until half of it was done\n");
console.log("| event | time (UTC) | Kalshi move (bp) | t50 | Polymarket move (bp) | t50 | ZT move | t50 |");
console.log("|---|---|---|---|---|---|---|---|");
for (const [name, ts] of events) {
  const r = (s: string) => res.rows.find((x) => x.event === ts && x.series === s);
  const mv = (s: string, k2 = 1) => (r(s) ? (r(s)!.move * k2).toFixed(2) : "no data");
  const t = (s: string) => (r(s) && Number.isFinite(r(s)!.times[0.5]) ? (r(s)!.times[0.5] / MIN).toFixed(0) : "—");
  console.log(`| ${name} | ${new Date(ts).toISOString().slice(0, 16)} | ${mv("kalshi")} | ${t("kalshi")} | ${mv("polymarket")} | ${t("polymarket")} | ${mv("zt", 1e4)} | ${t("zt")} |`);
}
for (const [name, ts] of events) {
  console.log(`\n## ${name}: minute by minute (change from 5 minutes before)\n`);
  console.log("| minute | Kalshi (bp) | Polymarket (bp) | ZT | ZT quote age (min) |");
  console.log("|---|---|---|---|---|");
  const i0 = f.ts.findIndex((x) => x >= ts - 5 * MIN);
  if (i0 < 0) { console.log("| no data | | | | |"); continue; }
  for (let i = i0; i < f.ts.length && f.ts[i] <= ts + 15 * MIN; i++) {
    const d = (c: string, k2 = 1) => (Number.isFinite(f.cols[c][i]) && Number.isFinite(f.cols[c][i0]) ? ((f.cols[c][i] - f.cols[c][i0]) * k2).toFixed(2) : "—");
    console.log(`| ${Math.round((f.ts[i] - ts) / MIN)} | ${d("kalshi")} | ${d("polymarket")} | ${d("zt", 1e4)} | ${(f.age.zt[i] / MIN).toFixed(0)} |`);
  }
}
