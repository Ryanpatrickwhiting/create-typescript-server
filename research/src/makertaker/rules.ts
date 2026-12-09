import type { FeeModel, Level } from "../types.js";
import { orderFee, kalshiFeeModel, polymarketUsFeeModel, KALSHI_TAKER_COEF, POLYMARKET_US_TAKER_COEF } from "../venues/fees.js";
export const RULES = {
  first: "2026-12-03T18:51:53Z", last: "2026-12-08T23:59:59Z",
  minEdge: 0.005, maxSize: 100, hedgeDelayMs: 2000, lateMs: 120000, maxGapMs: 60000,
  minFills: 30, minPairs: 5, minDays: 3, minNet: 20, minNetPerContract: 0.003, minPositiveDayFraction: 2 / 3,
  kalshiTaker: KALSHI_TAKER_COEF, usTaker: POLYMARKET_US_TAKER_COEF.api, usRebate: 0.70,
} as const;
export type Side = "YES" | "NO";
export type Scenario = "primary" | "rebate";
export type Strategy = "A" | "B";

export interface Fees {
  maker: FeeModel;
  hedge: FeeModel;
}

export interface Quote {
  time: number;
  YES: Level[];
  NO: Level[];
}

export interface Candidate {
  price: number;
  size: number;
  queue: number;
  edge: number;
}

export interface Order extends Candidate {
  joined: number;
  ahead: number;
  remaining: number;
}
export const opposite = (side: Side): Side => side === "YES" ? "NO" : "YES";
const kalshiTaker = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });

export function feeModels(strategy: Strategy, scenario: Scenario, series: {
  feeType: string;
  feeMultiplier: number;
}): Fees {
  const us = polymarketUsFeeModel(scenario === "primary" ? "api" : "api-rebate");
  return strategy === "A" ? { maker: kalshiFeeModel(series), hedge: us } : { maker: us, hedge: kalshiTaker };
}

export function candidate(rest: Level | undefined, hedge: Level | undefined, fees: Fees): Candidate | null {
  if (!rest || !hedge || !(rest.size > 0 && hedge.size > 0))
    return null;
  const size = Math.min(RULES.maxSize, hedge.size);
  const cost = fees.maker.fee(rest.price, size, "maker") + fees.hedge.fee(hedge.price, size, "taker");
  const edge = hedge.price - rest.price - cost / size;
  return edge + 1e-12 >= RULES.minEdge ? { price: rest.price, size, queue: rest.size, edge } : null;
}
// Join only on a snapshot. A live order keeps its original queue and size at an unchanged eligible price.

export function onQuote(order: Order | null, next: Candidate | null, now: number): Order | null {
  if (!next)
    return null;
  if (order && order.remaining > 0 && order.price === next.price)
    return order;
  return { ...next, joined: now, ahead: next.queue, remaining: next.size };
}

export function continuous(a: number | undefined, b: number | undefined): boolean {
  return a !== undefined && b !== undefined && b >= a && b - a <= RULES.maxGapMs;
}

export interface Print {
  yesPrice: number;
  size: number;
  taker: Side | null;
}

export function onPrint(order: Order, side: Side, print: Print) {
  const price = side === "YES" ? print.yesPrice : 1 - print.yesPrice;
  const distance = price - order.price;
  const through = distance < -1e-10;
  const atPrice = Math.abs(distance) <= 1e-10;
  const ambiguous = atPrice && print.taker === null;
  if (!through && (!atPrice || print.taker !== opposite(side)))
    return { order, filled: 0, through: false, ambiguous };
  const filled = through ? order.remaining : Math.min(order.remaining, Math.max(0, print.size - order.ahead));
  const ahead = through ? 0 : Math.max(0, order.ahead - print.size);
  return { order: { ...order, ahead, remaining: Math.max(0, order.remaining - filled) }, filled, through, ambiguous: false };
}

export function firstAtOrAfter<T extends {
  time: number;
}>(quotes: readonly T[], lower: number): T | undefined {
  let lo = 0, hi = quotes.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (quotes[mid].time < lower)
      lo = mid + 1;
    else
      hi = mid;
  }
  return quotes[lo];
}

export function walkHedge(levels: readonly Level[], size: number) {
  const fills: Level[] = [];
  let remaining = size, proceeds = 0;
  for (const l of levels) {
    if (remaining <= 1e-10)
      break;
    const used = Math.min(l.size, remaining);
    if (used <= 0)
      continue;
    fills.push({ price: l.price, size: used });
    proceeds += used * l.price;
    remaining -= used;
  }
  const hedged = size - remaining;
  return { fills, hedged, unhedged: remaining, price: hedged ? proceeds / hedged : null, proceeds };
}
// A partially filled resting order is charged the incremental fee in its per-order accumulator.

export function perFill(entry: number, size: number, previousSize: number, levels: readonly Level[], fees: Fees) {
  const h = walkHedge(levels, size);
  const makerFee = fees.maker.fee(entry, previousSize + size, "maker") - fees.maker.fee(entry, previousSize, "maker");
  const hedgeFee = orderFee(fees.hedge, h.fills);
  const net = h.unhedged <= 1e-10 ? h.proceeds - size * entry - makerFee - hedgeFee : null;
  return { ...h, makerFee, hedgeFee, fees: makerFee + hedgeFee, net };
}

export interface Observation {
  pair: string;
  fillTime: string;
  size: number;
  net: number | null;
}

export function verdict(fills: readonly Observation[]) {
  const daily: Record<string, number> = {};
  const pairs = new Set<string>();
  let contracts = 0, net = 0, unpriced = 0;
  for (const f of fills) {
    const day = new Date(f.fillTime).toISOString().slice(0, 10);
    daily[day] ??= 0;
    pairs.add(f.pair);
    if (f.net === null) {
      unpriced++;
      continue;
    }
    daily[day] += f.net;
    contracts += f.size;
    net += f.net;
  }
  const days = Object.keys(daily).length, positiveDays = Object.values(daily).filter(v => v > 0).length;
  const mean = contracts ? net / contracts : null;
  const checks = {
    fillCount: fills.length >= RULES.minFills, pairCount: pairs.size >= RULES.minPairs, dayCount: days >= RULES.minDays,
    net: unpriced ? null : net + 1e-10 >= RULES.minNet,
    mean: unpriced ? null : mean !== null && mean + 1e-12 >= RULES.minNetPerContract,
    positiveDays: unpriced ? null : days > 0 && positiveDays / days >= RULES.minPositiveDayFraction,
  };
  // Missing hedge depth leaves monetary tests unidentified. The reported net is the priced subtotal.
  const pass = Object.values(checks).includes(false) ? false : unpriced ? null : true;
  return { pass, checks, fills: fills.length, pairs: pairs.size, days, positiveDays,
    net, contracts, mean, daily, unpriced };
}
