/**
 * Event study for the Dec-2026 FOMC slice: around scheduled macro releases, which reacts first —
 * Kalshi's implied expected rate change, Polymarket's, or 2y T-note futures (ZT=F)?
 *
 * 1-minute grid (ZT=F 1-minute history exists only for the last ~30 days, so events are limited to that window);
 * robustness on a 5-minute grid over 60 days. Window: 30 min before to 60 min after each release.
 * Timing = minutes from the release until a series first covers 50% of its eventual move (negative = before).
 * Comparisons use a sign test and Wilcoxon signed-rank on paired timing differences; n is small, so treat as indicative.
 *
 *   npx tsx src/leadlag/fedEvents.ts   → reports/fed-events.md
 */
import { writeFileSync } from "node:fs";
import { loadBars } from "../lib/db.js";
import { getMacroEvents, type MacroEvent } from "../sources/calendar.js";
import { alignAsOf, barsToPoints } from "../stats/align.js";
import { eventStudy, compareTiming } from "../stats/eventstudy.js";
import { holm } from "../stats/multiple.js";
import type { Point } from "../types.js";

const MIN = 60_000;
const KALSHI_BP: Record<string, number> = { C26: -50, C25: -25, H0: 0, H25: 25, H26: 50 };

function impliedSeries(prefix: "kalshi" | "polymarket", ids: Record<number, string>, from: number): Point[] {
  const pts: Record<string, Point[]> = {};
  for (const [bp, sid] of Object.entries(ids)) {
    const bars = loadBars(sid, 60, from);
    pts[bp] =
      prefix === "kalshi"
        ? bars.map((b) => ({ ts: b.ts, value: b.bidClose !== undefined && b.askClose !== undefined && b.bidClose > 0 && b.askClose < 1 ? (b.bidClose + b.askClose) / 2 : b.close }))
        : barsToPoints(bars, "close");
  }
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

async function main() {
  const now = Date.now();
  const from = now - 60 * 86_400_000;
  const refs = (await import("node:fs")).readFileSync(new URL("../../data/fed-dec-refs.txt", import.meta.url), "utf8").trim().split(",");
  const kIds: Record<number, string> = {};
  const pIds: Record<number, string> = {};
  const polyOrder = [-50, -25, 0, 25, 50]; // gamma order of the event's markets (50+ dec, 25 dec, no change, 25 inc, 50+ inc)
  let pi = 0;
  for (const r of refs) {
    if (r.startsWith("kalshi:")) kIds[KALSHI_BP[r.split("-").pop()!]] = r;
    else pIds[polyOrder[pi++]] = r;
  }
  const kE = impliedSeries("kalshi", kIds, from);
  const pE = impliedSeries("polymarket", pIds, from);

  // Releases sharing a timestamp (e.g. claims + PCE + GDP at 08:30) are one event for the market: merge them.
  const raw = (await getMacroEvents({ from, to: now })).filter((e: MacroEvent) => e.type !== "FOMC" && e.ts < now - 2 * 3600_000);
  const byTs = new Map<number, MacroEvent & { types: string[] }>();
  for (const e of raw) {
    const hit = byTs.get(e.ts);
    if (hit) hit.types.push(e.type);
    else byTs.set(e.ts, { ...e, types: [e.type] });
  }
  const events = [...byTs.values()].map((e) => ({ ...e, type: e.types.sort().join("+") as MacroEvent["type"] }));
  const lines: string[] = [];
  const log = (s = "") => (lines.push(s), console.log(s));
  log(`# Event study — macro releases vs Dec-2026 FOMC pricing`);
  log();
  log(`Generated ${new Date(now).toISOString()}. Events from the Kalshi-derived calendar (releases at 08:30 ET). Window −30/+60 min. "t50" = minutes after the release until the series first covers 50% of its move over the window (negative ⇒ moved before the release). ZT=F returns are sign-flipped (×−1) so that "hawkish" is positive for all series.`);
  log();
  const all: { grid: string; a: string; b: string; n: number; aFirst: number; bFirst: number; ties: number; med: number; pSign: number; pW: number }[] = [];

  for (const [grid, step, ztInterval] of [
    ["1m", MIN, 60],
    ["5m", 5 * MIN, 300],
  ] as const) {
    const zt = barsToPoints(loadBars("yahoo:ZT=F", ztInterval, from), "close").map((p) => ({ ts: p.ts, value: -Math.log(p.value) }));
    if (!zt.length) continue;
    const f = alignAsOf({ kalshi: kE, polymarket: pE, zt }, { step });
    // ZT must be fresh around the event; otherwise its "move" is a stale forward-fill.
    const evs = events.filter((e) => {
      const i = f.ts.findIndex((t) => t >= e.ts);
      return i > 0 && f.age.zt[i] <= step && f.age.zt[Math.min(i + 60 / (step / MIN), f.ts.length - 1)] <= step && f.ts[0] <= e.ts - 30 * MIN;
    });
    const res = eventStudy(f.ts, f.cols, evs.map((e) => e.ts), { pre: 30 * MIN, post: 60 * MIN, fractions: [0.5], transform: "diff", crossing: "first", minAbsMove: { kalshi: 0.05, polymarket: 0.05, zt: 1e-5 } });
    log(`## ${grid} grid — ${evs.length} releases with fresh ZT quotes (${[...new Set(evs.map((e) => e.type))].join(", ")})`);
    log();
    log(`| release | time (UTC) | Kalshi move (bp) | t50 | Poly move (bp) | t50 | ZT move (−log px ×1e4) | t50 |`);
    log(`|---|---|---|---|---|---|---|---|`);
    for (const e of evs) {
      const r = (s: string) => res.rows.find((x) => x.event === e.ts && x.series === s)!;
      const t = (s: string) => (Number.isFinite(r(s).times[0.5]) ? (r(s).times[0.5] / MIN).toFixed(0) : "—");
      log(`| ${e.type} | ${e.tsIso.slice(0, 16)} | ${r("kalshi").move.toFixed(2)} | ${t("kalshi")} | ${r("polymarket").move.toFixed(2)} | ${t("polymarket")} | ${(r("zt").move * 1e4).toFixed(1)} | ${t("zt")} |`);
    }
    log();
    for (const [a, b] of [
      ["kalshi", "polymarket"],
      ["kalshi", "zt"],
      ["polymarket", "zt"],
    ] as const) {
      const c = compareTiming(res, a, b, 0.5);
      all.push({ grid, a, b, n: c.n, aFirst: c.aFirst, bFirst: c.bFirst, ties: c.ties, med: c.medianDiff / MIN, pSign: c.signTestP, pW: c.wilcoxonP });
    }
  }
  const adj = holm(all.map((x) => x.pW));
  log(`## Who moves first? (paired t50 differences; Holm across ${all.length} comparisons)`);
  log();
  log(`| grid | a vs b | events | a first | b first | ties | median (t_a − t_b) min | sign p | Wilcoxon p | Holm p |`);
  log(`|---|---|---|---|---|---|---|---|---|---|`);
  all.forEach((x, i) =>
    log(`| ${x.grid} | ${x.a} vs ${x.b} | ${x.n} | ${x.aFirst} | ${x.bFirst} | ${x.ties} | ${Number.isFinite(x.med) ? x.med.toFixed(1) : "—"} | ${x.pSign.toFixed(3)} | ${Number.isFinite(x.pW) ? x.pW.toFixed(3) : "—"} | ${Number.isFinite(adj[i]) ? adj[i].toFixed(3) : "—"} |`),
  );
  writeFileSync(new URL("../../reports/fed-events.md", import.meta.url), lines.join("\n") + "\n");
}

await main();
