import { createReadStream, readdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { canTrade, day, minute, poolId, type Contract, type RewardEvent, type Snap, type Universe } from "./public.js";
import { joinable, midpoint } from "./rules.js";

export interface Sweep { k: "sweep"; t: number; firstBook: number; lastBook: number; received: number; attempted: number }
export type Row = Universe | Snap | Sweep | { k: "listing"; listTime: number; events: RewardEvent[] };
export async function* readRows(dir: string): AsyncGenerator<Row> {
  const files = readdirSync(dir).filter(n => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort();
  for (const name of files) {
    const lines = createInterface({ input: createReadStream(join(dir, name)), crlfDelay: Infinity });
    let number = 0;
    for await (const line of lines) {
      number++;
      if (!line.trim()) continue;
      try { yield JSON.parse(line) as Row; }
      catch (err) { throw new Error(`${name} line ${number}: ${err}`); }
    }
  }
}
export function isOpen(e: RewardEvent, c: Contract, t: number) {
  return c.status === "active" && c.marketState === "open" && !(Date.parse(c.effectiveDate ?? "") > t) &&
    !(Date.parse(c.expiryDate ?? "") <= t) && !(Date.parse(e.ends_at ?? "") <= t);
}
export class Frame {
  events = new Map<string, RewardEvent>();
  contracts = new Map<string, Contract>();
  pools = new Map<string, RewardEvent[]>();
  constructor(public u: Universe) {
    for (const e of u.events) {
      this.events.set(e.event_ticker, e);
      for (const c of u.catalog[e.event_ticker]?.contracts ?? []) this.contracts.set(c.instrumentSymbol, c);
      const key = poolId(e);
      if (!key) continue;
      if (!this.pools.has(key)) this.pools.set(key, []);
      this.pools.get(key)!.push(e);
    }
  }
}
/** Nominal daily budgets. A contract does not have an additive fraction of a shared pool. */
export function sampledBudgets(frame: Frame, symbols: Set<string>) {
  let total = 0, touched = 0, complete = 0;
  for (const events of frame.pools.values()) {
    const budget = Number(events[0].daily_pool_usd);
    total += budget;
    const catalogs = events.map(e => frame.u.catalog[e.event_ticker]?.contracts);
    if (catalogs.some(cs => cs?.some(c => symbols.has(c.instrumentSymbol)))) touched += budget;
    if (events.every(e => e.pool_event_count === events.length) &&
        catalogs.every(cs => cs?.length && cs.every(c => symbols.has(c.instrumentSymbol)))) complete += budget;
  }
  return { total, touched, complete };
}
export interface Span { from: number; to: number; event: string; lastMid: number | null }
export function quantiles(a: number[]) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const p = (f: number) => s[Math.ceil(f * s.length) - 1];
  return { min: s[0], p50: p(.5), p95: p(.95), max: s[s.length - 1] };
}
/** Wall-clock coverage is the union of valid successive observations of individual contracts. */
export function union(ranges: [number, number][]) {
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [a, b] of ranges) {
    const last = merged.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}
export async function coverage(dir: string) {
  const spans = new Map<string, Span>(), intervals: number[] = [], lags: number[] = [], latency: number[] = [];
  const sweepSpans: number[] = [], sizes: number[] = [], ranges: [number, number][] = [];
  const zeroEventMinutes = new Set<string>(), zeroClockMinutes = new Set<number>();
  const previousZero = new Set<string>();
  let frame: Frame | undefined, firstFrame: Frame | undefined, snapshots = 0, joinableCount = 0, closed = 0, sweeps = 0;
  let zeroBooks = 0, zeroIntervals = 0, openJoinable = 0, last = 0, first = Infinity;
  const sweepTouched: number[] = [], sweepComplete: number[] = [];
  const sweepSymbols = new Set<string>();
  const firstSweep = { tick: NaN, symbols: new Set<string>() };
  for await (const r of readRows(dir)) {
    if (r.k === "universe") { frame = new Frame(r); firstFrame ??= frame; continue; }
    if (r.k === "sweep") {
      sweeps++; sizes.push(r.received);
      if (r.received) sweepSpans.push(r.lastBook - r.firstBook);
      if (frame) {
        const budgets = sampledBudgets(frame, sweepSymbols);
        if (budgets.total > 0) {
          sweepTouched.push(budgets.touched / budgets.total);
          sweepComplete.push(budgets.complete / budgets.total);
        }
      }
      sweepSymbols.clear();
      continue;
    }
    if (r.k !== "book") continue;
    const e = frame?.events.get(r.event), c = frame?.contracts.get(r.symbol);
    if (!frame || !e || !c) throw new Error("book missing catalog: " + r.symbol);
    first = Math.min(first, r.t1); last = Math.max(last, r.t1); snapshots++;
    if (!Number.isFinite(firstSweep.tick)) firstSweep.tick = r.sweep;
    if (r.sweep === firstSweep.tick) firstSweep.symbols.add(r.symbol);
    const open = isOpen(e, c, r.t1);
    if (!open) closed++;
    if (joinable(r, frame.u.config)) {
      joinableCount++;
      if (open && canTrade(r.mode) && r.mode && r.t1 - r.mode.t <= 5 * minute && frame.u.config.enabled) openJoinable++;
    }
    if (r.levelTimestamp !== null && Number.isFinite(Number(r.levelTimestamp))) lags.push(r.t1 - Number(r.levelTimestamp) * 1000);
    latency.push(r.t1 - r.t0);
    sweepSymbols.add(r.symbol);
    const span = spans.get(r.symbol), m = midpoint(r);
    if (e.qualifying_maker_count === 0) {
      zeroBooks++;
      zeroEventMinutes.add(JSON.stringify([r.event, Math.floor(r.t1 / minute)]));
      zeroClockMinutes.add(Math.floor(r.t1 / minute));
    }
    if (span) {
      const dt = r.t1 - span.to;
      if (dt < 0) throw new Error("book timestamps out of order");
      intervals.push(dt);
      if (dt <= 3 * minute && dt > 0) {
        ranges.push([span.to, r.t1]);
        if (previousZero.has(r.symbol)) zeroIntervals++;
      }
      span.to = r.t1;
      if (m !== null) span.lastMid = m;
    } else spans.set(r.symbol, { from: r.t1, to: r.t1, event: r.event, lastMid: m });
    if (e.qualifying_maker_count === 0) previousZero.add(r.symbol); else previousZero.delete(r.symbol);
  }
  if (!snapshots || !firstFrame) throw new Error("no recorded books");
  const merged = union(ranges), utcDays = new Set<number>();
  for (const [a, b] of merged) for (let d = Math.floor(a / day); d <= Math.floor((b - 1) / day); d++) utcDays.add(d);
  const gaps = intervals.filter(x => x > 3 * minute).length;
  const stats = {
    contracts: spans.size, snapshots, joinable: joinableCount, openJoinable, closed, intervals: intervals.length, gaps, intervalMs: quantiles(intervals),
    zeroMakerBookMinutes: zeroBooks, zeroMakerEventMinutes: zeroEventMinutes.size, zeroMakerWallMinutes: zeroClockMinutes.size, zeroMakerIntervals: zeroIntervals,
    sweeps, booksPerSweep: quantiles(sizes), sweepMs: quantiles(sweepSpans), requestMs: quantiles(latency), dummyLevelLagMs: quantiles(lags)
  };
  return { spans, first, last, firstFrame, firstSweep, stats, utcDays, touchedFraction: quantiles(sweepTouched), completeFraction: quantiles(sweepComplete),
    coveredDays: merged.reduce((s, [a, b]) => s + b - a, 0) / day };
}
