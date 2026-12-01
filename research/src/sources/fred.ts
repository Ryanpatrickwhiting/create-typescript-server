/**
 * FRED daily series via the public CSV endpoint (no API key):
 *   https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS2[&cosd=YYYY-MM-DD]
 * CSV header is "observation_date,<ID>" (older format: "DATE,<ID>"); "." (or empty) marks a missing value.
 * fred.stlouisfed.org is sometimes slow from this container, so we use a 60s timeout.
 *
 * NO-LOOK-AHEAD TIMESTAMP CONVENTION (Bar.ts = time the value is known), DST-correct via Intl:
 *  - "treasury_close" (DGSn, DGSnMO, T10Y2Y, T10Y3M, DTBn, DFIIn, TnYIE...): the value for date D is the Treasury
 *    yield at the ~15:30 ET market close (Treasury par-curve / H.15 closing bid-side quotes). ts = D 17:00
 *    America/New_York (= 21:00 UTC in summer, 22:00 UTC in winter), i.e. safely after the observation.
 *    (FRED itself typically posts the value the next business day; use this ts for "market-level known", not
 *    "downloadable from FRED".)
 *  - "nyfed_next_business_day" (DFF, EFFR, SOFR, OBFR): the NY Fed publishes the rate for business day D at ~08:00 ET
 *    on the NEXT business day. ts = next weekday after D at 09:00 ET. US holidays are not modelled (on a Monday holiday
 *    the true publication is a day later than our ts). DFF carries Friday's value through Sat/Sun, so weekend
 *    observations collapse onto the same Monday ts; we keep one bar per ts (the latest date; values are identical).
 *  - default (any other daily series): ts = end of day D in ET (D+1 00:00 ET). Check the series' release timing
 *    before relying on this.
 * Non-daily series (median observation gap > 5 days) are rejected: a monthly value dated the 1st is released weeks
 * later and would be look-ahead under any of these rules.
 */
import { fetchText } from "../lib/http.js";
import type { Bar } from "../types.js";
import { ET, addDaysYmd, zonedTimeToUtc } from "./time.js";

export type FredKnownAtRule = "treasury_close" | "nyfed_next_business_day" | "end_of_day_et";

export function fredKnownAtRule(id: string): FredKnownAtRule {
  const u = id.toUpperCase();
  if (/^(DFF|EFFR|SOFR|OBFR)$/.test(u)) return "nyfed_next_business_day";
  if (/^(DGS\d+(MO)?|T10Y2Y|T10Y3M|T10YFF|DTB\d+|DTB\d+MO?|DFII\d+|T\d+YIE)$/.test(u)) return "treasury_close";
  return "end_of_day_et";
}

/** Known-at timestamp (UTC ms) for observation date "YYYY-MM-DD" under `rule`. */
export function fredObservationTs(date: string, rule: FredKnownAtRule): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Bad FRED date ${date}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  switch (rule) {
    case "treasury_close":
      return zonedTimeToUtc(ET, y, mo, d, 17, 0);
    case "nyfed_next_business_day": {
      let n = addDaysYmd(y, mo, d, 1);
      while ([0, 6].includes(new Date(Date.UTC(n.year, n.month - 1, n.day)).getUTCDay())) n = addDaysYmd(n.year, n.month, n.day, 1);
      return zonedTimeToUtc(ET, n.year, n.month, n.day, 9, 0);
    }
    case "end_of_day_et": {
      const n = addDaysYmd(y, mo, d, 1);
      return zonedTimeToUtc(ET, n.year, n.month, n.day, 0, 0);
    }
  }
}

/** Pure CSV parser: returns observations with numeric values, skipping "." / empty. */
export function parseFredCsv(csv: string): { date: string; value: number }[] {
  const lines = csv.trim().split(/\r?\n/);
  if (!lines.length || !/^(observation_date|DATE),/i.test(lines[0])) throw new Error(`Unexpected FRED CSV header: ${lines[0]?.slice(0, 80)}`);
  const out: { date: string; value: number }[] = [];
  for (const line of lines.slice(1)) {
    const [date, raw] = line.split(",");
    if (!date || raw == null) continue;
    const v = raw.trim();
    if (v === "" || v === ".") continue;
    const value = Number(v);
    if (Number.isFinite(value)) out.push({ date: date.trim(), value });
  }
  return out;
}

/** Observations -> bars with known-at ts; one bar per ts (later date wins), ascending. */
export function fredToBars(obs: { date: string; value: number }[], rule: FredKnownAtRule): Bar[] {
  const byTs = new Map<number, Bar>();
  for (const o of obs) {
    const ts = fredObservationTs(o.date, rule);
    byTs.set(ts, { ts, close: o.value });
  }
  return [...byTs.values()].sort((a, b) => a.ts - b.ts);
}

export interface FredOpts {
  /** Only fetch observations on/after this date (YYYY-MM-DD) — maps to FRED's cosd parameter. */
  from?: string;
  /** Override the known-at rule. */
  rule?: FredKnownAtRule;
}

/** Daily FRED series as Bar[] (close = value, ts = known-at time per the convention above). */
export async function getFredSeries(id: string, opts: FredOpts = {}): Promise<Bar[]> {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(id)}${opts.from ? `&cosd=${opts.from}` : ""}`;
  const csv = await fetchText(url, { timeoutMs: 60_000, retries: 4 });
  const obs = parseFredCsv(csv);
  if (obs.length >= 3) {
    const gaps = obs.slice(1).map((o, i) => (Date.parse(o.date) - Date.parse(obs[i].date)) / 86_400_000).sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)];
    if (median > 5) throw new Error(`FRED ${id} is not a daily series (median gap ${median}d); getFredSeries only supports daily series`);
  }
  return fredToBars(obs, opts.rule ?? fredKnownAtRule(id));
}

export const fredSeriesId = (id: string) => `fred:${id}`;
