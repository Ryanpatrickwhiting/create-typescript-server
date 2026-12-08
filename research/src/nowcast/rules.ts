/**
 * Rules for two backward tests of Kalshi's monthly headline CPI market against the Cleveland Fed's public daily
 * inflation nowcast, fixed on 2026-12-08 (UTC) before any trade tape or settled result of that market was
 * requested. Read-only: they score public trade tapes and never place an order.
 *
 * WHAT WAS KNOWN WHEN THIS WAS WRITTEN: the layout of the Cleveland Fed's chart file (one chart per target month,
 *   one month-over-month CPI nowcast per business day, the published figure after the release) with the values of
 *   three months seen while reading the layout (2023-01, 2026-10, 2026-11); the bank's statement that the nowcasts
 *   are updated "every business day around 10:00 a.m."; Kalshi's listing of the CPI series (strikes "Above X%",
 *   settled on the month-over-month change "as reported to one decimal place") and the quotes of the open
 *   November 2026 event. No CPI trade tape and no settled CPI market had been looked at.
 *
 * ASSUMPTION, stated because it cannot be checked from the file: the chart file shows each day's nowcast as it was
 *   published that day. If past values were recomputed later, both tests flatter the nowcast.
 *
 * SAMPLE: every settled event of the series CPI / KXCPI whose target month is from SAMPLE_FIRST to SAMPLE_LAST.
 *   Strikes are the "greater" markets: YES if the reported change is above X, which for a figure rounded to one
 *   decimal means the unrounded change is at least X + 0.05.
 *
 * TEST D (delayed reaction to a daily update)
 *   SIGNAL: a business day on which the CPI nowcast for the target month differs from the previous business day's
 *     by at least MIN_CHANGE, before the release. Direction is the sign of the change. Public time T is
 *     PUBLIC_HOUR:PUBLIC_MINUTE Eastern on that day (the stated 10:00 plus half an hour).
 *   MARKET: the strike X for which X + 0.05 is nearest the new nowcast (the lower X on a tie).
 *   ELIGIBLE: that market last traded before T at PRICE_MIN to PRICE_MAX.
 *   ENTRY: the first trade from T to T + D_ENTRY_WINDOW_MS, before the market's close, at PRICE_MIN to PRICE_MAX.
 *   EXIT: the last trade after the entry, no later than T + D_HORIZON_MS and before the close.
 *   DRIFT = direction x (exit - entry). NET = drift - fee(entry) - fee(exit) - SPREAD_COST.
 *   PASS: at least D_MIN_SIGNALS scored; mean drift at least D_MIN_DRIFT; mean net above zero with a t statistic of
 *     at least MIN_T on per-month mean net (target months are the clusters); positive mean net in both halves of
 *     the months. Fewer signals is "not enough data"; anything else is a fail.
 *
 * TEST S (does the last nowcast beat the last price?)
 *   For a target month, the final nowcast is the last one before the release, and T is its public time. The
 *   nowcast's error is taken as normal with mean zero and a standard deviation equal to the root mean square of
 *   (published figure - final nowcast) over every earlier target month in the file (at least S_MIN_HISTORY of
 *   them). The nowcast's probability for a strike is P(change >= X + 0.05).
 *   REFERENCE PRICE: the strike's last trade before T, if no older than S_MAX_STALE_MS and at PRICE_MIN to PRICE_MAX.
 *   SIGNAL: the strike of the month with the largest |nowcast probability - reference price|, if that gap is at
 *     least S_MIN_GAP. One signal per month. Direction is the sign of the gap (buy YES when the nowcast is higher).
 *   ENTRY: the first trade from T to the close at PRICE_MIN to PRICE_MAX that still leaves a gap of at least
 *     S_KEEP_GAP in the same direction. HOLD to settlement.
 *   PROFIT per contract: payoff of the bought side - its price - fee(price) - SPREAD_COST.
 *   PASS: at least S_MIN_MONTHS scored; mean profit at least S_MIN_MEAN with a t statistic of at least MIN_T across
 *     months; positive mean in both halves. Fewer months is "not enough data"; anything else is a fail.
 *
 * SECONDARY (reported, never part of a verdict): Test D at D_SECONDARY_HORIZONS_MS and held to settlement; Test S
 *   over every strike with a gap; the Brier scores of the reference prices and of the nowcast probabilities over
 *   every strike with a reference price.
 */
export const TAKER_FEE = 0.07;
export const SPREAD_COST = 0.01;
export const PRICE_MIN = 0.05;
export const PRICE_MAX = 0.95;
export const SAMPLE_FIRST = "2021-08";
export const SAMPLE_LAST = "2026-10";
export const PUBLIC_HOUR = 10;
export const PUBLIC_MINUTE = 30;
export const MIN_T = 2.5;
export const MIN_CHANGE = 0.02;
export const D_ENTRY_WINDOW_MS = 6 * 3_600_000;
export const D_HORIZON_MS = 48 * 3_600_000;
export const D_SECONDARY_HORIZONS_MS = [24 * 3_600_000, 120 * 3_600_000] as const;
export const D_MIN_SIGNALS = 60;
export const D_MIN_DRIFT = 0.02;
export const S_MIN_HISTORY = 24;
export const S_MAX_STALE_MS = 72 * 3_600_000;
export const S_MIN_GAP = 0.1;
export const S_KEEP_GAP = 0.05;
export const S_MIN_MONTHS = 30;
export const S_MIN_MEAN = 0.03;

export const fee = (price: number): number => TAKER_FEE * price * (1 - price);
const inRange = (p: number): boolean => p >= PRICE_MIN - 1e-9 && p <= PRICE_MAX + 1e-9;

export interface Trade { ts: number; yes: number; count: number }
export interface NowcastPoint { date: string; value: number }
export interface Chart { target: string; points: NowcastPoint[]; actual: number | null }

interface RawChart {
  chart: { subcaption: string };
  categories: { category: { label: string; vline?: string }[] }[];
  dataset: { seriesname: string; data: { value: string }[] }[];
}

/** One target month of the Cleveland Fed chart file: the dated CPI nowcasts and the published figure, if any. */
export function parseChart(raw: RawChart): Chart {
  const [y, m] = raw.chart.subcaption.split("-").map(Number) as [number, number];
  const labels = raw.categories[0]!.category.filter((c) => !c.vline).map((c) => c.label);
  const series = (name: string) => raw.dataset.find((d) => d.seriesname === name)?.data.map((d) => d.value) ?? [];
  const now = series("CPI Inflation"), act = series("Actual CPI Inflation");
  const points: NowcastPoint[] = [];
  labels.forEach((label, i) => {
    const v = now[i];
    if (v === undefined || v === "" || !/^\d{2}\/\d{2}$/.test(label)) return;
    const [mm, dd] = label.split("/").map(Number) as [number, number];
    const year = mm >= m ? y : y + 1;
    points.push({ date: `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`, value: Number(v) });
  });
  const a = act.find((v) => v !== undefined && v !== "");
  return { target: `${y}-${String(m).padStart(2, "0")}`, points, actual: a === undefined ? null : Number(a) };
}

/** Epoch ms of a wall-clock time in US Eastern time on a calendar date. */
export function easternMs(date: string, hour: number, minute: number): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  for (const offset of [4, 5]) {
    const ms = Date.UTC(y, m - 1, d, hour + offset, minute);
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)));
    if (h === hour) return ms;
  }
  throw new Error(`no Eastern time ${hour}:${minute} on ${date}`);
}

export const publicMs = (date: string): number => easternMs(date, PUBLIC_HOUR, PUBLIC_MINUTE);

/** Standard normal distribution function (Abramowitz and Stegun 7.1.26, error under 1e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/** The nowcast's probability that a "greater than X" strike settles YES. */
export const probAbove = (strike: number, nowcast: number, sigma: number): number => 1 - normalCdf((strike + 0.05 - nowcast) / sigma);

/** Root mean square of (published - final nowcast) over target months before `target`; null with too little history. */
export function sigmaBefore(charts: readonly Chart[], target: string): number | null {
  const errors = charts.filter((c) => c.target < target && c.actual !== null && c.points.length).map((c) => c.actual! - c.points[c.points.length - 1]!.value);
  if (errors.length < S_MIN_HISTORY) return null;
  return Math.sqrt(errors.reduce((a, e) => a + e * e, 0) / errors.length);
}

/** The strike whose YES boundary (X + 0.05) is nearest a nowcast; the lower strike on a tie. */
export function nearestStrike(strikes: readonly number[], nowcast: number): number | null {
  let best: number | null = null;
  for (const x of [...strikes].sort((a, b) => a - b)) if (best === null || Math.abs(x + 0.05 - nowcast) < Math.abs(best + 0.05 - nowcast) - 1e-12) best = x;
  return best;
}

/** Test D signals of one chart: days on which the nowcast moved by at least MIN_CHANGE. */
export function updates(chart: Chart): { date: string; from: number; to: number; direction: 1 | -1 }[] {
  const out: { date: string; from: number; to: number; direction: 1 | -1 }[] = [];
  for (let i = 1; i < chart.points.length; i++) {
    const from = chart.points[i - 1]!.value, to = chart.points[i]!.value;
    if (Math.abs(to - from) >= MIN_CHANGE - 1e-12) out.push({ date: chart.points[i]!.date, from, to, direction: to > from ? 1 : -1 });
  }
  return out;
}

export function lastBefore(trades: readonly Trade[], ms: number): Trade | null {
  let best: Trade | null = null;
  for (const t of trades) { if (t.ts >= ms) break; best = t; }
  return best;
}

export type DOutcome =
  | { kind: "not eligible" } | { kind: "no entry" } | { kind: "no exit"; entry: Trade }
  | { kind: "scored"; pre: number; entry: Trade; exit: Trade; drift: number; net: number };

/** Test D for one signal. Trades must be sorted by time. */
export function scoreUpdate(trades: readonly Trade[], T: number, closeMs: number, direction: 1 | -1, horizonMs: number = D_HORIZON_MS): DOutcome {
  if (T >= closeMs) return { kind: "not eligible" };
  const before = lastBefore(trades, T);
  if (!before || !inRange(before.yes)) return { kind: "not eligible" };
  const entry = trades.find((t) => t.ts >= T && t.ts <= T + D_ENTRY_WINDOW_MS && t.ts < closeMs);
  if (!entry || !inRange(entry.yes)) return { kind: "no entry" };
  let exit: Trade | null = null;
  for (const t of trades) if (t.ts > entry.ts && t.ts <= T + horizonMs && t.ts < closeMs) exit = t;
  if (!exit) return { kind: "no exit", entry };
  const drift = direction * (exit.yes - entry.yes);
  return { kind: "scored", pre: before.yes, entry, exit, drift, net: drift - fee(entry.yes) - fee(exit.yes) - SPREAD_COST };
}

/** Profit per contract of buying a side at a YES price and holding to settlement. */
export function heldProfit(yesPrice: number, direction: 1 | -1, settledYes: boolean): number {
  const price = direction === 1 ? yesPrice : 1 - yesPrice;
  const won = direction === 1 ? settledYes : !settledYes;
  return (won ? 1 : 0) - price - fee(price) - SPREAD_COST;
}

export interface StrikeTape { strike: number; trades: readonly Trade[]; settledYes: boolean }

/** Test S reference for one strike: the last trade before T if fresh and in range, with the nowcast's gap to it. */
export function reference(s: StrikeTape, T: number, nowcast: number, sigma: number): { price: number; prob: number; gap: number } | null {
  const ref = lastBefore(s.trades, T);
  if (!ref || T - ref.ts > S_MAX_STALE_MS || !inRange(ref.yes)) return null;
  const prob = probAbove(s.strike, nowcast, sigma);
  return { price: ref.yes, prob, gap: prob - ref.yes };
}

export type SOutcome =
  | { kind: "no signal" } | { kind: "no entry"; strike: number; gap: number }
  | { kind: "scored"; strike: number; gap: number; prob: number; direction: 1 | -1; entry: Trade; profit: number };

/** Test S for one strike that already has a reference: entry and profit, or no entry. */
export function scoreGap(s: StrikeTape, T: number, closeMs: number, ref: { prob: number; gap: number }): SOutcome {
  if (Math.abs(ref.gap) < S_MIN_GAP - 1e-12) return { kind: "no signal" };
  const direction: 1 | -1 = ref.gap > 0 ? 1 : -1;
  const entry = s.trades.find((t) => t.ts >= T && t.ts < closeMs);
  if (!entry || !inRange(entry.yes) || direction * (ref.prob - entry.yes) < S_KEEP_GAP - 1e-12) return { kind: "no entry", strike: s.strike, gap: ref.gap };
  return { kind: "scored", strike: s.strike, gap: ref.gap, prob: ref.prob, direction, entry, profit: heldProfit(entry.yes, direction, s.settledYes) };
}

/** Test S primary signal for a month: the strike with the largest gap among those with a reference. */
export function scoreMonth(strikes: readonly StrikeTape[], T: number, closeMs: number, nowcast: number, sigma: number): SOutcome {
  let best: { s: StrikeTape; ref: { price: number; prob: number; gap: number } } | null = null;
  for (const s of [...strikes].sort((a, b) => a.strike - b.strike)) {
    const ref = reference(s, T, nowcast, sigma);
    if (ref && (best === null || Math.abs(ref.gap) > Math.abs(best.ref.gap) + 1e-12)) best = { s, ref };
  }
  return best ? scoreGap(best.s, T, closeMs, best.ref) : { kind: "no signal" };
}

export function tStat(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  return variance === 0 ? 0 : mean / Math.sqrt(variance / n);
}

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export interface Verdict { result: "pass" | "fail" | "not enough data"; reasons: string[] }

/** Test D verdict from scored signals, each with its target month. */
export function verdictD(scored: readonly { month: string; drift: number; net: number }[]): Verdict & { meanDrift: number; meanNet: number; t: number; months: number } {
  const byMonth = new Map<string, number[]>();
  for (const s of scored) byMonth.set(s.month, [...(byMonth.get(s.month) ?? []), s.net]);
  const months = [...byMonth.keys()].sort();
  const t = tStat(months.map((m) => mean(byMonth.get(m)!)));
  const meanDrift = mean(scored.map((s) => s.drift)), meanNet = mean(scored.map((s) => s.net));
  const base = { meanDrift, meanNet, t, months: months.length };
  if (scored.length < D_MIN_SIGNALS) return { result: "not enough data", reasons: [`${scored.length} scored signals, ${D_MIN_SIGNALS} needed`], ...base };
  const reasons: string[] = [];
  if (meanDrift < D_MIN_DRIFT) reasons.push(`mean drift ${meanDrift.toFixed(4)}, ${D_MIN_DRIFT} needed`);
  if (!(meanNet > 0)) reasons.push(`mean net ${meanNet.toFixed(4)} is not above zero`);
  if (t < MIN_T) reasons.push(`t statistic ${t.toFixed(2)}, ${MIN_T} needed`);
  const half = Math.floor(months.length / 2);
  const halfMean = (ms: string[]) => mean(ms.flatMap((m) => byMonth.get(m)!));
  const a = halfMean(months.slice(0, half)), b = halfMean(months.slice(half));
  if (!(a > 0 && b > 0)) reasons.push(`mean net by half: ${a.toFixed(4)} and ${b.toFixed(4)}`);
  return { result: reasons.length ? "fail" : "pass", reasons, ...base };
}

/** Test S verdict from one profit per scored month, in month order. */
export function verdictS(profits: readonly number[]): Verdict & { mean: number; t: number } {
  const m = mean(profits), t = tStat(profits);
  if (profits.length < S_MIN_MONTHS) return { result: "not enough data", reasons: [`${profits.length} scored months, ${S_MIN_MONTHS} needed`], mean: m, t };
  const reasons: string[] = [];
  if (m < S_MIN_MEAN) reasons.push(`mean profit ${m.toFixed(4)}, ${S_MIN_MEAN} needed`);
  if (t < MIN_T) reasons.push(`t statistic ${t.toFixed(2)}, ${MIN_T} needed`);
  const half = Math.floor(profits.length / 2);
  const a = mean(profits.slice(0, half)), b = mean(profits.slice(half));
  if (!(a > 0 && b > 0)) reasons.push(`mean profit by half: ${a.toFixed(4)} and ${b.toFixed(4)}`);
  return { result: reasons.length ? "fail" : "pass", reasons, mean: m, t };
}
