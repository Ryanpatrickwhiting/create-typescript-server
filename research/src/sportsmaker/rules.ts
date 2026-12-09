import { candidate, continuous, feeModels, onPrint, onQuote, opposite, perFill, RULES, verdict, type Observation, type Order, type Scenario, type Side, type Strategy } from "../makertaker/rules.js";
import type { Snapshot } from "./books.js";
import type { Pair } from "./matcher.js";
export type FillModel = "print-capped" | "complete-through-secondary";

export interface TapePrint {
  time: number;
  subMs: number;
  id: string;
  yesPrice: number;
  size: number;
  taker: Side | null;
}

export interface Frame {
  slot: number;
  k: Snapshot;
  u: Snapshot;
  decision: number;
}

export function frames(ks: Snapshot[], us: Snapshot[]) {
  const bySlot = new Map(us.map(s => [s.slot, s]));
  const result: Frame[] = [];
  for (const k of ks) {
    const u = bySlot.get(k.slot);
    if (u)
      result.push({ k, u, slot: k.slot, decision: Math.max(k.t1, u.t1) });
  }
  return result.sort((a, b) => a.decision - b.decision);
}
export const modelFees = (p: Pair, strategy: Strategy, scenario: Scenario) => feeModels(strategy, scenario, p.fees.kalshi);

export function offer(frame: Frame, p: Pair, strategy: Strategy, side: Side, scenario: Scenario) {
  const [rest, other] = strategy === "A" ? [frame.k, frame.u] : [frame.u, frame.k];
  if (!continuous(rest.time, frame.decision) || !continuous(other.time, frame.decision))
    return null;
  return candidate(rest[side][0], other[p.outcome.inverted ? opposite(side) : side][0], modelFees(p, strategy, scenario));
}

export function fillPrint(order: Order, side: Side, print: TapePrint, model: FillModel) {
  const e = onPrint(order, side, print);
  if (!e.through || model === "complete-through-secondary")
    return e;
  const filled = Math.min(e.filled, print.size);
  return { ...e, filled, order: { ...e.order, remaining: order.remaining - filled } };
}

export function evaluate(p: Pair, joined: Frame[], other: Snapshot[], tape: TapePrint[], strategy: Strategy, scenario: Scenario, model: FillModel) {
  const fills = [];
  const fees = modelFees(p, strategy, scenario);
  // Receipt order identifies the first observed eligible quote even if a CDN later serves an older revision.
  const hedges = other.slice().sort((a, b) => a.t1 - b.t1);
  for (const side of ["YES", "NO"] as const) {
    let order: Order | null = null, index = 0, hedgeIndex = 0;
    for (let j = 0; j + 1 < joined.length; j++) {
      const f = joined[j], next = joined[j + 1];
      if (next.slot !== f.slot + 1 || !continuous(f.decision, next.decision) ||
        !continuous(f.k.time, next.k.time) || !continuous(f.u.time, next.u.time)) {
        order = null;
        continue;
      }
      order = onQuote(order, offer(f, p, strategy, side, scenario), f.decision);
      while (index < tape.length && tape[index].time < f.decision)
        index++;
      for (; index < tape.length && tape[index].time < next.decision; index++) {
        const t = tape[index];
        if (!order || (t.time === order.joined && !t.subMs))
          continue;
        const before: Order = order;
        const e = fillPrint(before, side, t, model);
        order = e.order.remaining > 1e-10 ? e.order : null;
        if (e.filled <= 1e-10)
          continue;
        const lower = t.time + Number(t.subMs > 0) + RULES.hedgeDelayMs;
        while (hedgeIndex < hedges.length && hedges[hedgeIndex].time < lower)
          hedgeIndex++;
        const h = hedges[hedgeIndex], hedgeSide = p.outcome.inverted ? opposite(side) : side;
        const result = perFill(before.price, e.filled, before.size - before.remaining, h?.[hedgeSide] ?? [], fees);
        fills.push({ pair: p.game, ticker: p.ticker, slug: p.slug, strategy, side, scenario, model, fillTime: new Date(t.time).toISOString(), subMs: t.subMs,
          size: e.filled, entry: before.price, print: t.id, printSize: t.size, through: e.through, ahead: before.ahead,
          hedgeTime: h?.time ?? null, late: h ? h.time > t.time + RULES.lateMs : null, hedgeLevels: result.fills,
          unhedged: result.unhedged, makerFee: result.makerFee, hedgeFee: result.hedgeFee, net: result.net });
      }
    }
  }
  return fills;
}

export function result(fills: Observation[]) {
  const m = verdict(fills), byGame: Record<string, number> = {};
  for (const f of fills)
    if (f.net !== null)
      byGame[f.pair] = (byGame[f.pair] ?? 0) + f.net;
  const { pairCount: _old, ...other } = m.checks;
  const checks = { ...other, gameCount: m.pairs >= 10, concentration: m.unpriced ? null : m.net > 0 &&
      Object.values(byGame).every(net => net <= m.net / 2 + 1e-10) };
  return { ...m, checks, byGame, pass: Object.values(checks).every(v => v === true) };
}

export function distribution(values: number[]) {
  if (!values.length)
    return null;
  const v = values.slice().sort((a, b) => a - b);
  const at = (p: number) => v[Math.max(0, Math.ceil(p * v.length) - 1)];
  return { n: v.length, min: v[0], p50: at(.5), p90: at(.9), p99: at(.99), max: v.at(-1) };
}
