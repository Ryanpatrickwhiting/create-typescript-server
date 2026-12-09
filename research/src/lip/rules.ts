/**
 * Test L and L2 (pre-declared in reports/predeclared-2026-12-08-makers.md): Kalshi's liquidity rewards against what
 * resting orders lose to takers. The scoring mechanics follow Kalshi's help page "Liquidity Incentive Program"
 * (dated 2026-11-04). Pure functions only.
 */

export const SAMPLE_FIRST_MS = Date.parse("2026-11-24T00:00:00Z");
export const SAMPLE_LAST_MS = Date.parse("2026-12-08T00:00:00Z");
export const MAX_MARKETS = 2000;
export const REWARD_UNIT = 10_000; // period_reward is in 1/10000 of a dollar
export const MAKER_FEE = 0.0175;
export const MIN_EVENTS = 100;
export const MIN_RETENTION = 0.5;
export const MIN_T = 2.5;
/** The reference price is the first level where cumulative size reaches this fraction of the target size. */
export const REFERENCE_FRACTION = 0.2;
export const NEWCOMER_SIZE = 250;

/** One price level of resting bids for one side. `cents` is the bid price in cents. */
export interface Level {
  cents: number;
  size: number;
}

export interface SideScore {
  depth: number;
  /** True when the side holds at least the target size, at any price. */
  reaches: boolean;
  /** Reference price in cents, or null when the side never accumulates a fifth of the target. */
  ref: number | null;
  /** Sum of size x distance multiplier over the levels that help reach the target size. */
  raw: number;
}

const merged = (levels: Level[]): Level[] => {
  const m = new Map<number, number>();
  for (const l of levels) if (l.size > 0) m.set(l.cents, (m.get(l.cents) ?? 0) + l.size);
  return [...m].map(([cents, size]) => ({ cents, size })).sort((a, b) => b.cents - a.cents);
};

/** Sizes are compared in whole hundredths of a contract, so that fractional sizes cannot miss a threshold by rounding. */
const h = (x: number) => Math.round(x * 100);

export function referencePrice(levels: Level[], target: number): number | null {
  let cum = 0;
  for (const l of merged(levels)) {
    cum += h(l.size);
    if (cum >= h(target * REFERENCE_FRACTION)) return l.cents;
  }
  return null;
}

/** Distance multiplier: 1 at or better than the reference price, discount^ticks below it. */
export function multiplier(cents: number, ref: number, discount: number): number {
  return cents >= ref ? 1 : discount ** (ref - cents);
}

/**
 * Raw score of one side. Levels count from the best price down until the cumulative size reaches the target; the
 * level that completes the target counts in full (the help page does not say how a level is split, and every order
 * at one price is treated alike here).
 */
export function sideScore(levels: Level[], target: number, discount: number): SideScore {
  const ls = merged(levels);
  const depthH = ls.reduce((s, l) => s + h(l.size), 0);
  const depth = depthH / 100;
  const ref = referencePrice(ls, target);
  // A side that never reaches the target has no qualifying bids, so no score.
  if (ref === null || depthH < h(target)) return { depth, reaches: false, ref, raw: 0 };
  let cum = 0;
  let raw = 0;
  for (const l of ls) {
    if (cum >= h(target)) break;
    raw += l.size * multiplier(l.cents, ref, discount);
    cum += h(l.size);
  }
  return { depth, reaches: true, ref, raw };
}

/**
 * Share of one side's score held by an order of `size` at `cents`, added to the displayed book. Zero when the side
 * (with the order) does not reach the target or the order lies beyond the levels that count.
 */
export function shareWith(levels: Level[], cents: number, size: number, target: number, discount: number): number {
  const ls = merged([...levels, { cents, size }]);
  const ref = referencePrice(ls, target);
  const depth = ls.reduce((s, l) => s + h(l.size), 0);
  if (ref === null || depth < h(target)) return 0;
  let cum = 0;
  let raw = 0;
  let own = 0;
  for (const l of ls) {
    if (cum >= h(target)) break;
    const m = multiplier(l.cents, ref, discount);
    raw += l.size * m;
    if (l.cents === cents) own = size * m;
    cum += h(l.size);
  }
  return raw > 0 ? own / raw : 0;
}

export interface Trade {
  /** YES price in dollars. */
  yes: number;
  count: number;
  taker: "yes" | "no";
}

/**
 * Resting side's result on one trade, marked at `value` (the final YES value: 1 or 0 if settled, else the mark).
 * A YES taker pays `yes` and holds `value`; a NO taker pays 1 - yes and holds 1 - value.
 */
export function makerResult(t: Trade, value: number, makerFee = 0): number {
  const takerGross = t.taker === "yes" ? value - t.yes : t.yes - value;
  return t.count * (-takerGross - makerFee * t.yes * (1 - t.yes));
}

export function tStat(xs: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const v = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1);
  return v > 0 ? mean / Math.sqrt(v / n) : 0;
}

export interface EventTotal {
  reward: number;
  maker: number;
}

export interface Verdict {
  events: number;
  reward: number;
  maker: number;
  retention: number;
  t: number;
  pass: boolean;
}

export function verdict(events: EventTotal[]): Verdict {
  const reward = events.reduce((s, e) => s + e.reward, 0);
  const maker = events.reduce((s, e) => s + e.maker, 0);
  const retention = reward > 0 ? (reward + maker) / reward : 0;
  const t = tStat(events.map((e) => e.reward + e.maker));
  return { events: events.length, reward, maker, retention, t, pass: events.length >= MIN_EVENTS && retention >= MIN_RETENTION && t >= MIN_T };
}
