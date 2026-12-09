/**
 * Test L3 (pre-declared in reports/predeclared-2026-12-08-makers.md): the hypothetical newcomer's rewards and fills
 * on recorded books. Pure simulation of one market; the script in scripts/lip/forward.ts feeds it.
 */
import { NEWCOMER_SIZE, referencePrice, shareWith, type Level } from "./rules.js";

export const MAX_INTERVAL_MS = 10 * 60_000;
export const INVENTORY_CAP = 500;
export const MIN_PAYOUT = 1;
export const MIN_DAYS = 5;
export const MIN_EVENTS = 100;
export const MIN_T = 2.5;
export const MIN_YIELD_PER_DAY = 0.001;

export interface Snap {
  t: number;
  yes: Level[];
  no: Level[];
  depthYes: number;
  depthNo: number;
  /** Pool dollars per day, target size and discount in force at this snapshot; null when no program is running. */
  pool: { perDay: number; target: number; discount: number } | null;
}

export interface Print {
  t: number;
  /** YES price in cents. */
  cents: number;
  count: number;
  taker: "yes" | "no";
}

interface Order {
  cents: number;
  ahead: number;
  remaining: number;
}

export interface Fill {
  t: number;
  side: "yes" | "no";
  cents: number;
  count: number;
  through: boolean;
}

export interface Interval {
  from: number;
  to: number;
  reward: number;
  /** Half the sum of the newcomer's two normalized side scores (its share of the pool), zero if the snapshot is excluded. */
  score: number;
  /** Collateral behind the resting orders during the interval, dollars. */
  resting: number;
}

export interface Simulation {
  intervals: Interval[];
  fills: Fill[];
}

/**
 * How much of an order a print fills. `capThrough` limits a trade-through fill to the print's size (a labelled
 * secondary); the pre-declared rule fills the order completely.
 */
export function applyPrint(order: Order, side: "yes" | "no", print: Print, capThrough = false): { filled: number; through: boolean } {
  // A YES bid is hit by takers selling YES (taker side "no"); a NO bid by takers buying YES.
  if (print.taker === side) return { filled: 0, through: false };
  const price = side === "yes" ? print.cents : 100 - print.cents;
  if (price < order.cents) {
    const filled = capThrough ? Math.min(order.remaining, print.count) : order.remaining;
    order.remaining -= filled;
    order.ahead = 0;
    return { filled, through: true };
  }
  if (price === order.cents) {
    const filled = Math.min(order.remaining, Math.max(0, print.count - order.ahead));
    order.ahead = Math.max(0, order.ahead - print.count);
    order.remaining -= filled;
    return { filled, through: false };
  }
  return { filled: 0, through: false };
}

const sizeAt = (levels: Level[], cents: number) => levels.filter((l) => l.cents === cents).reduce((s, l) => s + l.size, 0);

/** Simulates one market over its recorded snapshots (ascending time) and prints (ascending time). */
export function simulate(snaps: Snap[], prints: Print[], capThrough = false): Simulation {
  const intervals: Interval[] = [];
  const fills: Fill[] = [];
  const orders: { yes: Order | null; no: Order | null } = { yes: null, no: null };
  const inventory = { yes: 0, no: 0 };
  let pi = 0;
  for (let i = 0; i + 1 < snaps.length; i++) {
    const s = snaps[i];
    const next = snaps[i + 1];
    const gap = next.t - s.t > MAX_INTERVAL_MS;
    while (pi < prints.length && prints[pi].t <= s.t) pi++;
    if (gap || !s.pool) {
      orders.yes = null;
      orders.no = null;
      while (pi < prints.length && prints[pi].t <= next.t) pi++;
      continue;
    }
    const { target, discount, perDay } = s.pool;
    for (const side of ["yes", "no"] as const) {
      const levels = side === "yes" ? s.yes : s.no;
      const ref = inventory[side] >= INVENTORY_CAP ? null : referencePrice(levels, target);
      const live = orders[side];
      if (ref === null) orders[side] = null;
      else if (!live || live.remaining <= 0 || live.cents !== ref) orders[side] = { cents: ref, ahead: sizeAt(levels, ref), remaining: NEWCOMER_SIZE };
    }
    const share = (side: "yes" | "no") => {
      const o = orders[side];
      return o ? shareWith(side === "yes" ? s.yes : s.no, o.cents, o.remaining, target, discount) : 0;
    };
    // Both sides must reach the target, counting the newcomer's own orders.
    const reaches = s.depthYes + (orders.yes?.remaining ?? 0) >= target && s.depthNo + (orders.no?.remaining ?? 0) >= target;
    const score = reaches ? (share("yes") + share("no")) / 2 : 0;
    const reward = (perDay * score * (next.t - s.t)) / 86_400_000;
    const resting = ((orders.yes ? orders.yes.cents * orders.yes.remaining : 0) + (orders.no ? orders.no.cents * orders.no.remaining : 0)) / 100;
    intervals.push({ from: s.t, to: next.t, reward, score, resting });
    for (; pi < prints.length && prints[pi].t <= next.t; pi++) {
      const p = prints[pi];
      for (const side of ["yes", "no"] as const) {
        const o = orders[side];
        if (!o || o.remaining <= 0) continue;
        const cents = o.cents;
        const r = applyPrint(o, side, p, capThrough);
        if (r.filled > 0) {
          fills.push({ t: p.t, side, cents, count: r.filled, through: r.through });
          inventory[side] += r.filled;
        }
      }
    }
  }
  return { intervals, fills };
}

/** Result of one fill in dollars, marked at `value` (final YES value in dollars). */
export function fillResult(f: Fill, value: number, makerFee = 0): number {
  const p = f.cents / 100;
  const gross = f.side === "yes" ? value - p : 1 - value - p;
  return f.count * (gross - makerFee * p * (1 - p));
}

/**
 * Reward actually payable. A program period pays only if the account's amount for the whole period reaches $1.00;
 * a period recorded in part is judged on its accrued amount scaled up to the whole period, and pays the accrued part.
 */
export function payable(periods: { accrued: number; covered: number }[]): number {
  let total = 0;
  for (const p of periods) if (p.covered > 0 && p.accrued / p.covered >= MIN_PAYOUT) total += p.accrued;
  return total;
}
