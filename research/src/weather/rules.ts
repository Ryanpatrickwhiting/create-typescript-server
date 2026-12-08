/**
 * Rules for a backward test of Kalshi's daily high-temperature markets, fixed on 2026-12-08 (UTC) before any
 * trade tape, settled result or station observation for the sample was requested. Read-only: it scores public
 * trade tapes and never places an order.
 *
 * QUESTION: once a public station observation already shows a temperature that decides a market, is the winning
 * side still bought below 95 cents, for how long and in what size?
 *
 * WHAT WAS KNOWN WHEN THIS WAS WRITTEN (from the open events' own rules text, read on 2026-12-08):
 *   Each market reads "If the maximum temperature recorded at <City> (CLIxxx) for <date> is ... according to The
 *   Weather Company". The settlement source is weather.com/kalshi, which says it relays official climate reports
 *   from government climate stations. A day has three kinds of market: "less" (YES if the high is below `cap`),
 *   "between" (YES if the high is from `floor` to `cap` inclusive) and "greater" (YES if the high is above
 *   `floor`). A day's high can only rise, so an observed temperature fixes: YES on a "greater" market once the
 *   high is at least floor + 1, NO on a "less" market once it is at least cap, and NO on a "between" market once
 *   it is at least cap + 1. Those are the only outcomes this test treats as decided (lockTemp).
 *
 * SAMPLE: the 24 US series that had an open event on 2026-12-08 and whose rules name a CLI station, for local
 *   dates SAMPLE_FIRST to SAMPLE_LAST. The station is "K" plus the three letters after "CLI" (stationOf).
 *
 * SIGNAL: a routine METAR or a SPECI from that station (the hourly and special reports that are broadcast as they
 *   are issued). Five-minute and one-minute ASOS data are not used: they reach the public later and less evenly.
 *   An observation counts as public PUBLICATION_ALLOWANCE_MS after the time stamped in the report. The archive used
 *   keeps the report's own time, not the time it reached a reader, so the allowance is an assumption, stated here.
 *   Temperature: the remarks group in tenths of a degree Celsius when present, converted and rounded to whole
 *   Fahrenheit; otherwise the whole-degree Celsius body value, taken as the lowest whole Fahrenheit that rounds to
 *   it (lowerBoundF). Only observations from 01:00 to 23:00 local standard time on the market's date count, so the
 *   observation is inside the day whether the day is cut at standard-time or clock-time midnight.
 *   The signal for a market is the first such observation whose lower bound is at least lockTemp + MARGIN_F. The
 *   margin covers rounding and conversion differences between the observation and the settlement source.
 *
 * ENTRY: trades on that market from signal + delay to the market's close in which the taker bought the decided
 *   side below CEILING (YES price for a decided YES, 1 - YES price for a decided NO). A taker buy shows an offer
 *   stood at that price; it does not show how much more was resting. Delays: ENTRY_DELAYS_MS; the primary delay
 *   is PRIMARY_DELAY_MS.
 *   Profit per contract: 1 - price - fee if the market settled on the decided side, otherwise -price - fee.
 *
 * PASS (primary margin, primary delay, taker buys only) needs all of:
 *   1. at least MIN_CITY_DAYS city-days with a signal;
 *   2. the decided side differs from the settlement in at most MAX_DISAGREE of signal markets;
 *   3. contracts bought below CEILING average at least MIN_CONTRACTS_PER_DATE per calendar date of the sample;
 *   4. profit per contract (all such contracts pooled, losses included) of at least MIN_MEAN, with a t statistic
 *      of at least MIN_T on per-date profit totals (dates are the clusters; dates with no such trade count as 0);
 *   5. positive total profit in both halves of the sample by date.
 *   Fewer city-days than MIN_CITY_DAYS is "not enough data". Anything else is a fail.
 * SECONDARY (reported, never part of the verdict): margins SECONDARY_MARGINS_F; the other delays; trades below
 *   CEILING on either taker side (an upper bound for a resting bid); the last trade before the signal; how the
 *   observed maximum compares with the settled value.
 */
export const TAKER_FEE = 0.07;
export const PUBLICATION_ALLOWANCE_MS = 10 * 60_000;
export const ENTRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000] as const;
export const PRIMARY_DELAY_MS = 5 * 60_000;
export const CEILING = 0.95;
export const MARGIN_F = 1;
export const SECONDARY_MARGINS_F = [0, 2] as const;
export const DAY_START_LST_HOUR = 1;
export const DAY_END_LST_HOUR = 23;
export const SAMPLE_FIRST = "2026-10-25";
export const SAMPLE_LAST = "2026-12-05";
export const MIN_CITY_DAYS = 100;
export const MAX_DISAGREE = 0.01;
export const MIN_CONTRACTS_PER_DATE = 100;
export const MIN_MEAN = 0.02;
export const MIN_T = 2.5;

/** Hours to add to UTC for local standard time, by station. */
export const LST_OFFSET_HOURS: Readonly<Record<string, number>> = {
  KNYC: -5, KPHL: -5, KBOS: -5, KDCA: -5, KEWR: -5, KTTN: -5, KATL: -5, KMIA: -5, KSDF: -5,
  KMDW: -6, KAUS: -6, KDFW: -6, KHOU: -6, KMSP: -6, KMSY: -6, KOKC: -6, KSAT: -6,
  KDEN: -7, KPHX: -7,
  KLAX: -8, KLAS: -8, KSAN: -8, KSEA: -8, KSFO: -8,
};

export const fee = (price: number): number => TAKER_FEE * price * (1 - price);

/** The ICAO station named by a market's rules text ("... recorded at Chicago (CLIMDW) for ..."), or null. */
export function stationOf(rulesPrimary: string): string | null {
  const m = rulesPrimary.match(/\(CLI([A-Z]{3})\)/);
  return m ? `K${m[1]}` : null;
}

export interface Reading {
  /** temperature in tenths of a degree Celsius from the remarks T group, when the report has one */
  tenthsC?: number;
  /** whole-degree Celsius temperature from the body of the report */
  wholeC?: number;
}

/** The temperature a METAR or SPECI reports, or null when it carries none. */
export function parseMetar(raw: string): Reading | null {
  const [body, remarks] = raw.split(/\sRMK\s/, 2) as [string, string | undefined];
  const out: Reading = {};
  const t = remarks?.match(/(?:^|\s)T([01])(\d{3})[01]\d{3}(?:\s|$|=)/);
  if (t) out.tenthsC = (t[1] === "1" ? -1 : 1) * Number(t[2]);
  const b = body.match(/(?:^|\s)(M?)(\d{2})\/(?:M?\d{2})?(?=\s|$)/);
  if (b) out.wholeC = (b[1] === "M" ? -1 : 1) * Number(b[2]);
  return out.tenthsC === undefined && out.wholeC === undefined ? null : out;
}

/** The lowest whole-Fahrenheit temperature consistent with a reading. */
export function lowerBoundF(r: Reading): number {
  if (r.tenthsC !== undefined) return Math.round((r.tenthsC / 10) * 1.8 + 32);
  return Math.ceil((r.wholeC! - 0.5) * 1.8 + 32);
}

/** True when an observation time falls from 01:00 to 23:00 local standard time on the given local date. */
export function insideDay(obsMs: number, date: string, lstOffsetHours: number): boolean {
  const midnightUtc = Date.parse(`${date}T00:00:00Z`) - lstOffsetHours * 3_600_000;
  return obsMs >= midnightUtc + DAY_START_LST_HOUR * 3_600_000 && obsMs < midnightUtc + DAY_END_LST_HOUR * 3_600_000;
}

export interface Strike {
  strikeType: "less" | "between" | "greater";
  floor?: number;
  cap?: number;
}

/** The decided side once the high reaches lockTemp, and that temperature. */
export function lock(s: Strike): { side: "yes" | "no"; temp: number } {
  if (s.strikeType === "greater") return { side: "yes", temp: s.floor! + 1 };
  if (s.strikeType === "less") return { side: "no", temp: s.cap! };
  return { side: "no", temp: s.cap! + 1 };
}

export interface Observation {
  /** time stamped in the report, epoch ms */
  ts: number;
  /** lowest whole-Fahrenheit temperature consistent with the report */
  lowF: number;
}

/**
 * The signal for one market: the first in-day observation whose lower bound reaches lockTemp + margin, made
 * public PUBLICATION_ALLOWANCE_MS later and before the market's close. Null when there is none.
 */
export function signal(
  observations: readonly Observation[], strike: Strike, date: string, lstOffsetHours: number, closeMs: number, marginF: number = MARGIN_F,
): { obsMs: number; signalMs: number; lowF: number; side: "yes" | "no" } | null {
  const { side, temp } = lock(strike);
  for (const o of [...observations].sort((a, b) => a.ts - b.ts)) {
    if (!insideDay(o.ts, date, lstOffsetHours) || o.lowF < temp + marginF) continue;
    const signalMs = o.ts + PUBLICATION_ALLOWANCE_MS;
    return signalMs < closeMs ? { obsMs: o.ts, signalMs, lowF: o.lowF, side } : null;
  }
  return null;
}

export interface Trade {
  ts: number;
  /** YES price in dollars */
  yes: number;
  count: number;
  takerSide: "yes" | "no";
}

/** The price of a side in a trade. */
export const sidePrice = (t: Trade, side: "yes" | "no"): number => (side === "yes" ? t.yes : 1 - t.yes);

export function profitPerContract(price: number, right: boolean): number {
  return (right ? 1 : 0) - price - fee(price);
}

export interface Available {
  trades: number;
  contracts: number;
  /** dollars paid for those contracts before fees */
  cost: number;
  /** dollars of profit after fees, given whether the decided side won */
  profit: number;
  firstMs: number | null;
  lastMs: number | null;
}

/**
 * Trades from signal + delay to the close in which the decided side changed hands below the ceiling. With
 * takerOnly (the primary reading) only trades where the taker bought that side count.
 */
export function available(
  trades: readonly Trade[], side: "yes" | "no", signalMs: number, delayMs: number, closeMs: number, right: boolean, takerOnly = true,
): Available {
  const out: Available = { trades: 0, contracts: 0, cost: 0, profit: 0, firstMs: null, lastMs: null };
  for (const t of trades) {
    if (t.ts < signalMs + delayMs || t.ts >= closeMs) continue;
    const p = sidePrice(t, side);
    if (!(p < CEILING - 1e-9) || (takerOnly && t.takerSide !== side)) continue;
    out.trades++;
    out.contracts += t.count;
    out.cost += p * t.count;
    out.profit += profitPerContract(p, right) * t.count;
    out.firstMs = out.firstMs === null ? t.ts : Math.min(out.firstMs, t.ts);
    out.lastMs = out.lastMs === null ? t.ts : Math.max(out.lastMs, t.ts);
  }
  return out;
}

/** The last trade before the signal, as the price of the decided side. */
export function lastBefore(trades: readonly Trade[], side: "yes" | "no", signalMs: number): { ts: number; price: number } | null {
  let best: Trade | null = null;
  for (const t of trades) if (t.ts < signalMs && (best === null || t.ts >= best.ts)) best = t;
  return best ? { ts: best.ts, price: sidePrice(best, side) } : null;
}

/** Mean over its standard error for per-date totals (dates are the clusters). */
export function tStat(perDate: readonly number[]): number {
  const n = perDate.length;
  if (n < 2) return 0;
  const mean = perDate.reduce((a, b) => a + b, 0) / n;
  const variance = perDate.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  return variance === 0 ? 0 : mean / Math.sqrt(variance / n);
}

export interface Tally {
  cityDays: number;
  signalMarkets: number;
  disagreements: number;
  /** profit after fees per calendar date of the sample, in date order, zeros included */
  profitByDate: readonly number[];
  contracts: number;
}

export function verdict(t: Tally): { result: "pass" | "fail" | "not enough data"; reasons: string[] } {
  if (t.cityDays < MIN_CITY_DAYS) return { result: "not enough data", reasons: [`${t.cityDays} city-days with a signal, ${MIN_CITY_DAYS} needed`] };
  const reasons: string[] = [];
  const disagree = t.signalMarkets ? t.disagreements / t.signalMarkets : 0;
  if (disagree > MAX_DISAGREE) reasons.push(`decided side differed from settlement in ${(100 * disagree).toFixed(2)}% of signal markets`);
  const dates = t.profitByDate.length;
  const perDate = dates ? t.contracts / dates : 0;
  if (perDate < MIN_CONTRACTS_PER_DATE) reasons.push(`${perDate.toFixed(1)} contracts per date below the ceiling, ${MIN_CONTRACTS_PER_DATE} needed`);
  const total = t.profitByDate.reduce((a, b) => a + b, 0);
  const mean = t.contracts ? total / t.contracts : 0;
  if (mean < MIN_MEAN) reasons.push(`profit per contract ${mean.toFixed(4)}, ${MIN_MEAN} needed`);
  const ts = tStat(t.profitByDate);
  if (ts < MIN_T) reasons.push(`t statistic ${ts.toFixed(2)}, ${MIN_T} needed`);
  const half = Math.floor(dates / 2);
  const first = t.profitByDate.slice(0, half).reduce((a, b) => a + b, 0);
  const second = t.profitByDate.slice(half).reduce((a, b) => a + b, 0);
  if (!(first > 0 && second > 0)) reasons.push(`profit by half: ${first.toFixed(2)} and ${second.toFixed(2)}`);
  return { result: reasons.length ? "fail" : "pass", reasons };
}
