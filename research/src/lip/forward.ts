/**
 * Test L3 (pre-declared in reports/predeclared-2026-12-08-makers.md, with the clarifications added after the
 * independent review): the hypothetical newcomer's rewards and fills on recorded books. Pure simulation of one
 * market; scripts/lip/forward.ts feeds it.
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
  /** Target size and discount in force at this snapshot; null when no program is running or the market is not open. */
  pool: { target: number; discount: number } | null;
}

export interface Print {
  t: number;
  /** YES price in cents. */
  cents: number;
  count: number;
  taker: "yes" | "no";
}

/** Part of an order with its own place in the queue. */
interface Tranche {
  ahead: number;
  remaining: number;
}

export interface Order {
  cents: number;
  tranches: Tranche[];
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
  /** Half the sum of the newcomer's two normalized side scores on the size still resting at the end of the interval; zero if the snapshot is excluded. */
  score: number;
  /** Collateral behind the orders resting at the start of the interval, dollars. */
  resting: number;
}

export interface Simulation {
  intervals: Interval[];
  fills: Fill[];
}

export const resting = (o: Order | null) => (o ? o.tranches.reduce((s, t) => s + t.remaining, 0) : 0);

/**
 * How much of an order a print fills. A YES bid is hit by takers selling YES (taker side "no"), a NO bid by takers
 * buying YES. At the order's price the print first works through the queue ahead of each tranche; a print through
 * the price fills the order completely (pre-declared), or up to the print's size when `capThrough` is set (a
 * labelled secondary).
 */
export function applyPrint(order: Order, side: "yes" | "no", print: Print, capThrough = false): { filled: number; through: boolean } {
  if (print.taker === side) return { filled: 0, through: false };
  const price = side === "yes" ? print.cents : 100 - print.cents;
  if (price < order.cents) {
    let left = capThrough ? print.count : Infinity;
    let filled = 0;
    for (const t of order.tranches) {
      const f = Math.min(t.remaining, left);
      t.remaining -= f;
      t.ahead = 0;
      left -= f;
      filled += f;
    }
    return { filled, through: true };
  }
  if (price === order.cents) {
    let filled = 0;
    for (const t of order.tranches) {
      const f = Math.min(t.remaining, Math.max(0, print.count - t.ahead - filled));
      t.ahead = Math.max(0, t.ahead - print.count);
      t.remaining -= f;
      filled += f;
    }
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
  let net = 0; // YES held minus NO held
  let pi = 0;
  for (let i = 0; i + 1 < snaps.length; i++) {
    const s = snaps[i];
    const next = snaps[i + 1];
    while (pi < prints.length && prints[pi].t <= s.t) pi++;
    if (next.t - s.t > MAX_INTERVAL_MS || !s.pool) {
      // A gap or no program: nothing rests, nothing accrues, and queue places are lost.
      orders.yes = null;
      orders.no = null;
      while (pi < prints.length && prints[pi].t <= next.t) pi++;
      continue;
    }
    const { target, discount } = s.pool;
    for (const side of ["yes", "no"] as const) {
      const levels = side === "yes" ? s.yes : s.no;
      const capped = side === "yes" ? net >= INVENTORY_CAP : net <= -INVENTORY_CAP;
      const ref = capped ? null : referencePrice(levels, target);
      let o = orders[side];
      if (ref === null) {
        orders[side] = null;
        continue;
      }
      if (!o || o.cents !== ref) o = { cents: ref, tranches: [] };
      o.tranches = o.tranches.filter((t) => t.remaining > 0);
      const have = resting(o);
      // Top up to the full size; the added part queues behind everything displayed at that price.
      if (have < NEWCOMER_SIZE) o.tranches.push({ ahead: sizeAt(levels, ref), remaining: NEWCOMER_SIZE - have });
      orders[side] = o;
    }
    const collateral = ((orders.yes ? orders.yes.cents * resting(orders.yes) : 0) + (orders.no ? orders.no.cents * resting(orders.no) : 0)) / 100;
    for (; pi < prints.length && prints[pi].t <= next.t; pi++) {
      const p = prints[pi];
      for (const side of ["yes", "no"] as const) {
        const o = orders[side];
        if (!o || resting(o) <= 0) continue;
        const r = applyPrint(o, side, p, capThrough);
        if (r.filled > 0) {
          fills.push({ t: p.t, side, cents: o.cents, count: r.filled, through: r.through });
          net += side === "yes" ? r.filled : -r.filled;
        }
      }
    }
    // Reward on what is still resting at the end of the interval, on the book seen at its start.
    const left = { yes: resting(orders.yes), no: resting(orders.no) };
    const share = (side: "yes" | "no") => {
      const o = orders[side];
      return o && left[side] > 0 ? shareWith(side === "yes" ? s.yes : s.no, o.cents, left[side], target, discount) : 0;
    };
    const reaches = s.depthYes + left.yes >= target && s.depthNo + left.no >= target;
    intervals.push({ from: s.t, to: next.t, score: reaches ? (share("yes") + share("no")) / 2 : 0, resting: collateral });
  }
  return { intervals, fills };
}

/** Result of one fill in dollars, marked at `value` (final YES value in dollars). */
export function fillResult(f: Fill, value: number, makerFee = 0): number {
  const p = f.cents / 100;
  const gross = f.side === "yes" ? value - p : 1 - value - p;
  return f.count * (gross - makerFee * p * (1 - p));
}

/** Reward payable for one program period: nothing below $1.00 actually accrued, otherwise rounded down to the cent. */
export function payable(accrued: number): number {
  return accrued >= MIN_PAYOUT ? Math.floor(accrued * 100 + 1e-9) / 100 : 0;
}

/** t statistic of the mean of `rows[].x` with standard errors clustered by `rows[].cluster`. */
export function clusteredT(rows: { cluster: string; x: number }[]): { mean: number; t: number; clusters: number } {
  const n = rows.length;
  if (n === 0) return { mean: 0, t: 0, clusters: 0 };
  const mean = rows.reduce((s, r) => s + r.x, 0) / n;
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.cluster, (sums.get(r.cluster) ?? 0) + (r.x - mean));
  const g = sums.size;
  if (g < 2) return { mean, t: 0, clusters: g };
  let ss = 0;
  for (const v of sums.values()) ss += v * v;
  const variance = (g / (g - 1)) * (ss / (n * n));
  return { mean, t: variance > 0 ? mean / Math.sqrt(variance) : 0, clusters: g };
}
