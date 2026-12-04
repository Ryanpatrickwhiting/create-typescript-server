/**
 * Score the recorded hour-end books against the rule fixed in ./hourEnd.ts (read-only; offline, no network).
 *
 *   node --import tsx src/maker/hourEndAnalysis.ts [--dir data/hour-end] [--from 2026-12-04] [--to 2026-12-31] [--list 20]
 *
 * For every snapshot and every (15-minute contract, hourly strike) pair it takes the size-maximal fill of
 * YES(lower threshold) + NO(higher threshold) after taker fees, then re-prices that size against the first snapshot
 * sent at least RECHECK_MS after this one was received. Only fills that clear MIN_NET in all re-pricings count.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { kalshiFeeModel } from "../venues/fees.js";
import type { BinaryBook, FeeModel } from "../types.js";
import { counts, hedgeFill, MIN_NET, recheck, RECHECK_MS, type HedgeFill, type Recheck, type Threshold } from "./hourEnd.js";

type Compact = { b: [number, number][]; a: [number, number][] };
interface Meta {
  k: "meta";
  sym: string;
  top: number;
  m15: { ticker: string; target: number };
  below: Threshold[];
  above: Threshold[];
}
interface Snap {
  k: "snap";
  top: number;
  t0: number;
  t1: number;
  books: Record<string, Compact>;
}
interface Result {
  k: "result";
  top: number;
  results: Record<string, { result: string; value?: string }>;
}

export const toBook = (ticker: string, c: Compact, ts: number): BinaryBook => ({
  venue: "kalshi",
  marketId: ticker,
  ts,
  yesBids: c.b.map(([price, size]) => ({ price, size })),
  yesAsks: c.a.map(([price, size]) => ({ price, size })),
});

export interface Candidate {
  top: number;
  sym: string;
  low: string;
  high: string;
  gap: number;
  t1: number;
  fill: HedgeFill;
  re: Recheck | null;
  ok: boolean;
}

/** All snapshots of one window where a pair's fill clears MIN_NET at the snapshot, with their re-pricing. */
export function scoreWindow(meta: Meta, snaps: Snap[], fee15: FeeModel, feeHourly: FeeModel): { evaluated: number; positive: number; bestNet: number; candidates: Candidate[] } {
  const pairs = [
    ...meta.below.map((k) => ({ low: k.ticker, high: meta.m15.ticker, feeLow: feeHourly, feeHigh: fee15, gap: meta.m15.target - k.strike })),
    ...meta.above.map((k) => ({ low: meta.m15.ticker, high: k.ticker, feeLow: fee15, feeHigh: feeHourly, gap: k.strike - meta.m15.target })),
  ];
  const sorted = snaps.slice().sort((a, b) => a.t0 - b.t0);
  let evaluated = 0;
  let positive = 0;
  let bestNet = 0;
  const candidates: Candidate[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    const next = sorted.find((x, j) => j > i && x.t0 >= s.t1 + RECHECK_MS);
    for (const p of pairs) {
      const lo = s.books[p.low];
      const hi = s.books[p.high];
      if (!lo || !hi) continue;
      evaluated++;
      const fill = hedgeFill(toBook(p.low, lo, s.t1), toBook(p.high, hi, s.t1), p.feeLow, p.feeHigh);
      if (!fill) continue;
      positive++;
      bestNet = Math.max(bestNet, fill.net);
      if (fill.net < MIN_NET) continue;
      const nl = next?.books[p.low];
      const nh = next?.books[p.high];
      const re = next && nl && nh ? recheck(fill.contracts, toBook(p.low, lo, s.t1), toBook(p.high, hi, s.t1), toBook(p.low, nl, next.t1), toBook(p.high, nh, next.t1), p.feeLow, p.feeHigh) : null;
      candidates.push({ top: meta.top, sym: meta.sym, low: p.low, high: p.high, gap: p.gap, t1: s.t1, fill, re, ok: counts(fill, re) });
    }
  }
  return { evaluated, positive, bestNet, candidates };
}

/** Merge candidates of one pair that sit in consecutive snapshots (within `maxGapMs`) into episodes; keep the first. */
export function episodes(cands: Candidate[], maxGapMs = 5000): Candidate[] {
  const out: Candidate[] = [];
  const last = new Map<string, number>();
  for (const c of cands.slice().sort((a, b) => a.t1 - b.t1)) {
    const key = `${c.top}|${c.low}|${c.high}`;
    const prev = last.get(key);
    if (prev === undefined || c.t1 - prev > maxGapMs) out.push(c);
    last.set(key, c.t1);
  }
  return out;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { dir: { type: "string", default: "data/hour-end" }, from: { type: "string", default: "0000" }, to: { type: "string", default: "9999" }, list: { type: "string", default: "20" } } });
  const dir = path.resolve(values.dir);
  const files = readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f) && f.slice(0, 10) >= values.from && f.slice(0, 10) <= values.to).sort();
  const fees = new Map<string, FeeModel>();
  const metas: Meta[] = [];
  const snaps = new Map<number, Snap[]>();
  const results = new Map<number, Result>();
  for (const f of files) {
    for (const line of readFileSync(path.join(dir, f), "utf8").split("\n")) {
      if (!line) continue;
      const o = JSON.parse(line) as { k: string } & Record<string, unknown>;
      if (o.k === "series") fees.set(String(o.series), kalshiFeeModel({ ticker: String(o.series), feeType: String(o.fee_type ?? "quadratic"), feeMultiplier: Number(o.fee_multiplier ?? 1) }));
      else if (o.k === "meta") metas.push(o as unknown as Meta);
      else if (o.k === "snap") (snaps.get(Number(o.top)) ?? snaps.set(Number(o.top), []).get(Number(o.top))!).push(o as unknown as Snap);
      else if (o.k === "result") results.set(Number(o.top), o as unknown as Result);
    }
  }
  const feeOf = (ticker: string) => fees.get(ticker.split("-")[0]) ?? kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
  let evaluated = 0;
  let positive = 0;
  let bestNet = 0;
  const snapCount = [...snaps.values()].reduce((s, x) => s + x.length, 0);
  const all: Candidate[] = [];
  for (const m of metas) {
    const ss = snaps.get(m.top) ?? [];
    const hourlyTicker = (m.below[0] ?? m.above[0])?.ticker;
    if (!hourlyTicker) continue;
    const r = scoreWindow(m, ss, feeOf(m.m15.ticker), feeOf(hourlyTicker));
    evaluated += r.evaluated;
    positive += r.positive;
    bestNet = Math.max(bestNet, r.bestNet);
    all.push(...r.candidates);
  }
  const eps = episodes(all);
  const counted = episodes(all.filter((c) => c.ok));
  const usd = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `$${x.toFixed(2)}`);
  console.log(`files ${files.length} (${files[0] ?? "-"} .. ${files.at(-1) ?? "-"}); windows ${metas.length}; snapshots ${snapCount}; pair-snapshots evaluated ${evaluated}`);
  console.log(`pair-snapshots with any profitable fill after fees: ${positive}; largest single fill ${usd(bestNet)}`);
  console.log(`candidates at ${usd(MIN_NET)} or more at the snapshot: ${all.length} pair-snapshots in ${eps.length} episodes, summing ${usd(eps.reduce((s, c) => s + c.fill.net, 0))} at the snapshot`);
  console.log(`COUNTED under the pre-declared rule (all three re-pricings ${RECHECK_MS} ms later still at ${usd(MIN_NET)} or more): ${counted.length} episodes, worst-case total ${usd(counted.reduce((s, c) => s + (c.re?.worst ?? 0), 0))}`);
  const show = eps.slice().sort((a, b) => b.fill.net - a.fill.net).slice(0, Number(values.list));
  for (const c of show) {
    const res = results.get(c.top)?.results;
    const paid = res ? (res[c.low]?.result === "yes" ? 1 : 0) + (res[c.high]?.result === "no" ? 1 : 0) : null;
    console.log(
      `  ${new Date(c.t1).toISOString()} ${c.sym} ${(c.top - c.t1) / 1000 | 0}s to close  YES ${c.low} + NO ${c.high} (thresholds ${c.gap.toFixed(2)} apart)  ${c.fill.contracts} contracts  net ${usd(c.fill.net)}  later: both ${usd(c.re?.bothLater)} high-late ${usd(c.re?.highLate)} low-late ${usd(c.re?.lowLate)}  ${c.ok ? "COUNTS" : "fails"}  legs paid ${paid ?? "?"}`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
