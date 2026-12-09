import { createHash } from "node:crypto";

export const FIRST_DAY = "2026-10-10";
export const SECOND_HALF = "2026-11-07";
export const LAST_DAY = "2026-12-05";
export const CUTOFF = "2026-12-07T00:00:00Z";
export const TAKER = 0.07;
export const MAKER = 0.035;
export const thresholds = {
  unfinalizedPremiumFractionMax: 0.02, scoredDaysMin: 45, marginMin: 0.02,
  tMin: 2.5, positiveDayFractionMin: 0.6, halfMarginExclusiveMin: 0,
};

export function selectWindows() {
  const windows: { day: string; block: number; start: number; end: number }[] = [];
  for (let midnight = Date.parse(FIRST_DAY) / 1000; midnight <= Date.parse(LAST_DAY) / 1000; midnight += 86400) {
    const day = new Date(midnight * 1000).toISOString().slice(0, 10);
    for (let block = 0; block < 4; block++) {
      const offset = block * 21600;
      let lowest = "g", first = 0;
      for (let i = 0; i < 1080; i++) {
        const digest = createHash("sha256").update(["test-p-v1", "prints", day, offset, i].join("|")).digest("hex");
        if (digest < lowest) { lowest = digest; first = i; }
      }
      const start = midnight + offset + first * 20;
      windows.push({ day, block, start, end: start + 20 });
    }
  }
  return windows;
}

export interface Market {
  ticker: string;
  status: string;
  result?: string | null;
  expected_expiration_time?: string | null;
  latest_expiration_time?: string | null;
  expiration_time?: string | null;
  close_time?: string | null;
  open_time?: string | null;
  settlement_value_dollars?: string | number | null;
  yes_settlement_value_dollars?: string | number | null;
  settlement_value?: number | null; // legacy cents
  mve_collection_ticker?: string | null;
  leg_count: number | null;
  allowed_leg_misses?: number | null;
}
export interface Trade {
  trade_id: string; ticker: string; created_time: string; count_fp: string;
  yes_price_dollars: string; taker_outcome_side: string | null; taker_side: string | null;
}
export function scope(m: Market): "in" | "out" | "unknown" {
  const dates = m.expected_expiration_time ? [m.expected_expiration_time] :
    [m.latest_expiration_time, m.expiration_time, m.close_time].filter((s): s is string => !!s);
  const latest = Math.max(...dates.map(d => Date.parse(d)));
  if (!Number.isFinite(latest)) return "unknown";
  return latest < Date.parse(CUTOFF) ? "in" : "out";
}
export function unitValue(x: string | number): number {
  if (typeof x !== "number" && !/^\d+(\.\d+)?$/.test(x)) throw Error("Invalid cash value");
  const n = Number(x);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw Error("Cash value outside [0,1]");
  return n;
}
export function settlement(m: Market): number | null {
  if (m.status !== "finalized") return null;
  const values = [m.settlement_value_dollars, m.yes_settlement_value_dollars]
    .filter((v): v is string | number => v != null).map(unitValue);
  if (m.settlement_value != null) values.push(unitValue(m.settlement_value / 100));
  if (new Set(values).size > 1) throw Error("Conflicting settlement fields for " + m.ticker);
  return values[0] ?? null;
}
export function fee(p: number, rate = TAKER) { return rate * p * (1 - p); }
export function perContract(p: number, cash: number, rate = TAKER) { return p - cash - fee(p, rate); }
export function totals() { return { trades: 0, contracts: 0, premium: 0, payout: 0, fees: 0, net: 0 }; }
export type Totals = ReturnType<typeof totals>;
export function tradeTotals(q: number, p: number, cash: number, rate = TAKER): Totals {
  if (!Number.isFinite(q) || q <= 0) throw Error("Invalid quantity");
  unitValue(p); unitValue(cash);
  return { trades: 1, contracts: q, premium: q * p, payout: q * cash, fees: q * fee(p, rate),
    net: q * perContract(p, cash, rate) };
}
export function sum(rows: Iterable<Totals>): Totals {
  const total = totals();
  for (const row of rows) add(total, row);
  return total;
}
export function add(total: Totals, row: Totals) {
  for (const field of Object.keys(total) as (keyof Totals)[]) total[field] += row[field];
}
export function dayTotals(rows: Iterable<{day: string; amounts: Totals}>) {
  const days = new Map<string, Totals>();
  for (const {day, amounts} of rows) {
    if (!days.has(day)) days.set(day, totals());
    add(days.get(day)!, amounts);
  }
  return days;
}
export function ratio(days: Iterable<Totals>) {
  const rows = [...days].filter(x => x.trades > 0);
  const total = sum(rows), n = rows.length;
  const margin = total.premium > 0 ? total.net / total.premium : null;
  let se: number | null = null, t: number | null = null;
  if (margin !== null && n > 1) {
    const squares = rows.reduce((v, x) => v + (x.net - margin * x.premium) ** 2, 0);
    se = Math.sqrt(n / (n - 1) * squares) / total.premium;
    if (se > 0) t = margin / se;
  }
  return { ...total, days: n, positiveDays: rows.filter(x => x.net > 0).length, margin, se, t };
}
export function decide(primary: ReturnType<typeof ratio>, first: number | null, second: number | null,
  pendingFraction: number | null, complete: boolean, designedDays = 57) {
  const positiveDayFraction = primary.positiveDays / designedDays;
  const v = thresholds;
  const criteria = {
    complete, pending: pendingFraction !== null && pendingFraction <= v.unfinalizedPremiumFractionMax,
    days: primary.days >= v.scoredDaysMin, margin: primary.margin !== null && primary.margin >= v.marginMin,
    t: primary.t !== null && primary.t >= v.tMin, positiveDays: positiveDayFraction >= v.positiveDayFractionMin,
    firstHalf: first !== null && first > v.halfMarginExclusiveMin,
    secondHalf: second !== null && second > v.halfMarginExclusiveMin,
  };
  const verdict = !complete || (pendingFraction !== null && !criteria.pending) ? "inconclusive" :
    Object.values(criteria).every(Boolean) ? "pass" : "fail";
  return { verdict, criteria, thresholds, designedDays, positiveDayFraction, pendingFraction };
}

export function cuts(t: Trade, m: Market) {
  const p = Number(t.yes_price_dollars), side = t.taker_outcome_side ?? t.taker_side;
  const weekday = new Date(t.created_time).getUTCDay();
  return {
    sellerSide: side === "yes" ? "resting" : side === "no" ? "taking" : "unknown",
    collection: m.mve_collection_ticker ?? "unknown", legs: String(m.leg_count ?? "unknown"),
    misses: m.allowed_leg_misses == null ? "unknown" : m.allowed_leg_misses === 0 ? "standard" : "miss-tolerant",
    price: p < 0.02 ? "<2c" : p < 0.05 ? "2 to <5c" : p < 0.15 ? "5 to <15c" : p <= 0.5 ? "15 to 50c" : ">50c",
    weekday: weekday === 0 || weekday === 6 ? "weekend" : "weekday",
  };
}
// Descriptive exclusions: rank separately by positive net contribution (largest harm
// to the seller when removed) and by premium. Ties are resolved by UTC day/ticker.
export function largest(groups: Map<string, Totals>, field: "net" | "premium") {
  return [...groups].sort(([a,x],[b,y]) => y[field] - x[field] || (a < b ? -1 : a > b ? 1 : 0))[0]?.[0] ?? null;
}
