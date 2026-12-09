import { clusteredT } from "../lip/forward.js";
import { day, minute, type Book, type Config, type Contract, type Detail, type Rate, type RewardEvent } from "./public.js";

const eps = 1e-10;
export interface Order { price: number; left: number; ahead: number }
export interface Quotes { bid?: Order; ask?: Order }
export interface Print { t: number; id: number; price: number; size: number; side: "buy" | "sell" }
export interface Fill { t: number; price: number; size: number; buy: boolean }
export function midpoint(b: Book) {
  const bid = b.bids[0]?.[0], ask = b.asks[0]?.[0];
  return bid !== undefined && ask !== undefined && ask > bid ? (bid + ask) / 2 : null;
}
export function joinable(b: Book, c: Config) {
  return midpoint(b) !== null && b.asks[0][0] - b.bids[0][0] <= c.max_spread_cents / 100 + eps;
}
export function joinBook(b: Book, c: Config, net: number): Quotes {
  if (!c.enabled || !joinable(b, c)) return {};
  const order = ([price, ahead]: [number, number]) => ({ price, ahead, left: Number(c.min_size_threshold) });
  return { bid: net < 300 - eps ? order(b.bids[0]) : undefined, ask: net > -300 + eps ? order(b.asks[0]) : undefined };
}
/** A fresh join forfeits queue position. A through print clears the queue, but bounds this fill. */
export function fillPrint(q: Quotes, p: Print): Fill | null {
  const buy = p.side === "sell", o = buy ? q.bid : q.ask;
  if (!o || o.left <= eps || (buy ? p.price > o.price : p.price < o.price)) return null;
  const ahead = p.price === o.price ? Math.min(o.ahead, p.size) : 0;
  o.ahead = p.price === o.price ? o.ahead - ahead : 0;
  const size = Math.min(p.size - ahead, o.left);
  o.left -= size;
  return size > eps ? { t: p.t, price: o.price, size, buy } : null;
}
export interface Scores { own: number; other: number; known: boolean }
export function scores(b: Book, q: Quotes, c: Config): Scores {
  const mid = midpoint(b), max = c.max_spread_cents / 100;
  if (!c.enabled || !joinable(b, c) || mid === null) return { own: 0, other: 0, known: true };
  const weight = (p: number, size: number) => size / Math.max(Math.abs(p - mid), Number(c.min_spread_floor)) ** Number(c.spread_penalty_exponent);
  // Include every displayed unit inside the full cutoff around mid, even odd lots or one-sided accounts.
  const within = (p: number) => Math.abs(p - mid) <= max + eps;
  const other = [...b.bids, ...b.asks].reduce((s, [p, n]) => s + (within(p) ? weight(p, n) : 0), 0);
  const known = ![b.nextBid, b.nextAsk].some(p => p !== null && within(p));
  const min = Number(c.min_size_threshold);
  const own = q.bid && q.ask && q.bid.left + eps >= min && q.ask.left + eps >= min && q.ask.price - q.bid.price <= max + eps
    ? weight(q.bid.price, q.bid.left) + weight(q.ask.price, q.ask.left) : 0;
  return { own, other, known };
}
/** One shared pot, including every eligible sibling. Unbounded missing competition earns no credit. */
export function poolShare(parts: Scores[], complete: boolean, pool: number, eligibleMinutes: number) {
  if (!complete || parts.some(s => !s.known) || eligibleMinutes <= 0) return 0;
  const own = parts.reduce((n, s) => n + s.own, 0);
  const total = parts.reduce((n, s) => n + s.own + s.other, 0);
  return total > 0 ? pool * (own / total) / eligibleMinutes : 0;
}
const et = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
export function eastern(t: number) {
  const v = Object.fromEntries(et.formatToParts(t).map(p => [p.type, p.value]));
  return { date: v.year + "-" + v.month + "-" + v.day, hour: Number(v.hour) };
}
export function rewardDay(t: number) {
  const { date, hour } = eastern(t);
  // Use a UTC civil-date ordinal for arithmetic on ET calendar dates.
  return Date.parse(date + "T00:00:00Z") - (hour < 17 ? day : 0);
}
export function dayMinutes(key: number) {
  const start = (k: number) => k + (eastern(k + 21 * 3600_000).hour === 17 ? 21 : 22) * 3600_000;
  return (start(key + day) - start(key)) / minute;
}
export function payable(raw: number, min: number) {
  return raw >= min ? Math.floor((raw + eps) * 100) / 100 : 0;
}
/** Crypto settlementValue is an underlying index price. The binary payout comes from resolutionSide. */
export function markAtScoring(contract: Contract | undefined, lastMid: number | null | undefined) {
  if (!contract || contract.status === "invalid") return null;
  if (contract.status !== "settled") return lastMid ?? null;
  if (contract.resolutionSide === "yes") return 1;
  if (contract.resolutionSide === "no") return 0;
  return null;
}
export function costs(f: Fill, category: string, listedAt: string | undefined, rates: Rate[]) {
  const date = eastern(f.t).date, listed = Date.parse(listedAt ?? "");
  const sizeTerm = f.price * (1 - f.price) * f.size;
  const waiver = date >= "2026-09-02" && date <= "2026-12-31" && listed >= Date.parse("2026-09-02T04:00:00Z") && listed <= f.t;
  const fee = waiver ? 0 : Math.ceil(0.0175 * sizeTerm * 100 - eps) / 100;
  const match = rates.filter(r => (!r.category || r.category === category) && Date.parse(r.effective_from) <= f.t && (!r.effective_to || f.t < Date.parse(r.effective_to)))
    .sort((a, b) => Number(!!b.category) - Number(!!a.category) || Date.parse(b.effective_from) - Date.parse(a.effective_from))[0];
  const factor = (match?.rebate_multiplier_bps ?? 0) / 10000;
  const paidPrice = f.buy ? f.price : 1 - f.price;
  const rebate = f.price >= 0.20 && f.price <= 0.80 && listed >= Date.parse("2026-03-18T00:00:00Z")
    ? Math.floor(100 * Math.min(0.07 * sizeTerm * factor, 0.05 * paidPrice * f.size) + eps) / 100 : 0;
  return { fee, rebate };
}
export function lengthCut(e: RewardEvent, d: Detail) {
  const scales: Record<string, number> = { MINUTES: 1, HOURS: 60, DAYS: 1440, WEEKS: 10080 };
  const recurring = Number(e.recurring_duration_value) * scales[e.recurring_duration_unit ?? ""];
  const span = recurring > 0 ? recurring : (Date.parse(d.expiryDate ?? "") - Date.parse(d.startTime ?? "")) / minute;
  return span > 0 ? (span <= 60 ? "length <=1h" : "length >1h") : "length unknown";
}
export const makersCut = (n: number) => Number.isInteger(n) && n >= 0 ? (n <= 1 ? "makers 0-1" : n <= 4 ? "makers 2-4" : "makers 5+") : "makers unknown";
export interface SeriesDay { series: string; utc: number; reward: number; gross: number; fee: number; rebate: number; collateralDays: number }
export function summarize(rows: SeriesDay[], coveredDays: number, withRebate: boolean, utcDays: Iterable<number>) {
  const daily = new Map([...utcDays].map(d => [d, 0])), series = new Map<string, number>();
  const units = new Map<string, { cluster: string; x: number }>();
  let reward = 0, gross = 0, fee = 0, rebate = 0, collateralDays = 0;
  for (const r of rows) {
    const x = r.reward + r.gross - r.fee + (withRebate ? r.rebate : 0);
    const key = JSON.stringify([r.series, r.utc]);
    const unit = units.get(key) ?? { cluster: r.series, x: 0 };
    unit.x += x; units.set(key, unit);
    series.set(r.series, (series.get(r.series) ?? 0) + x);
    daily.set(r.utc, (daily.get(r.utc) ?? 0) + x);
    reward += r.reward; gross += r.gross; fee += r.fee; rebate += r.rebate; collateralDays += r.collateralDays;
  }
  const total = reward + gross - fee + (withRebate ? rebate : 0);
  const observations = [...units.values()], clustered = clusteredT(observations);
  const mean = units.size ? total / units.size : 0;
  const ss = observations.reduce((n, u) => n + (u.x - mean) ** 2, 0);
  const ordinaryT = ss > 0 && units.size > 1 ? mean / Math.sqrt(ss / ((units.size - 1) * units.size)) : 0;
  const positive = [...daily.values()].filter(v => v > 0).length;
  const largestSeries = Math.max(0, ...series.values());
  const yieldPerDay = collateralDays > 0 ? total / collateralDays : 0;
  const t = ordinaryT; // One observation per series on one UTC day. Also expose the series-clustered sensitivity.
  const pass = coveredDays >= 5 && units.size >= 30 && total > 0 && mean > 0 && t >= 2.5 && positive * 3 >= daily.size * 2 &&
    largestSeries <= total / 2 + eps && yieldPerDay >= 0.001;
  const averageCollateral = coveredDays > 0 ? collateralDays / coveredDays : 0;
  return { seriesDays: units.size, coveredDays, days: daily.size, positive, reward, gross, fee, rebate, total, mean, ordinaryT, seriesClusterT: clustered.t, t,
    largestSeries, collateralDays, averageCollateral, yieldPerDay, pass };
}
