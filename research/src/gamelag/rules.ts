/**
 * Rules for a backward test of delayed reaction in Kalshi's pro football playoff-qualifier market, fixed on
 * 2026-12-08 (UTC) before any trade tape of that market was requested. Read-only: it scores public trade tapes and
 * never places an order.
 *
 * QUESTION: after a game is decided, does the price of each team's "makes the playoffs" contract keep moving in the
 * direction of the result, by enough to pay for trading it?
 *
 * WHAT WAS KNOWN WHEN THIS WAS WRITTEN (public event listings only, read on 2026-12-08): the series KXNFLGAME has
 *   one event per game with one market per team, and both markets carry a close time minutes before the scheduled
 *   expiry (for example 04:05:20Z for a Monday night game), taken here as the time the result was final. The event
 *   KXNFLPLAYOFF-27 has one market per team for the 2026-27 season, open since February 2026, quoted a cent wide
 *   at the time of reading. No trade of either series had been looked at.
 *
 * SAMPLE: every KXNFLGAME event with a yes/no result and a game date from SAMPLE_FIRST to SAMPLE_LAST. Each game
 *   gives two signals, one per team. A tie (no winner) gives none.
 *
 * SIGNAL: the game's close time T (the earlier of the two markets' close times). Direction is +1 for the winner
 *   (its playoff contract should be worth more) and -1 for the loser.
 *
 * ELIGIBLE: the team's playoff contract last traded before T at a price from PRICE_MIN to PRICE_MAX. Outside that
 *   range the contract is nearly decided and a cent of movement is most of what is left.
 *
 * ENTRY: the first trade of the playoff contract from T + ENTRY_DELAY_MS to T + ENTRY_DELAY_MS + ENTRY_WINDOW_MS,
 *   at a price from PRICE_MIN to PRICE_MAX. No such trade means no entry (counted and reported).
 * EXIT: the last trade later than the entry and no later than T + HORIZON_MS. None means the signal is dropped
 *   (counted and reported).
 * DRIFT per contract: direction x (exit price - entry price).
 * NET per contract: drift - fee(entry) - fee(exit) - SPREAD_COST. The tape shows prices that traded, not the side
 *   that was resting, so SPREAD_COST charges one cent for crossing; it is an assumption, stated here.
 *
 * PASS needs all of:
 *   1. at least MIN_SIGNALS signals with an entry and an exit;
 *   2. mean drift of at least MIN_DRIFT;
 *   3. mean net above zero with a t statistic of at least MIN_T on per-week mean net (weeks are the clusters: a week
 *      runs Tuesday to Monday in UTC-5, so Thursday, Sunday and Monday games of one round share a cluster);
 *   4. positive mean net in both halves of the weeks.
 *   Fewer signals than MIN_SIGNALS is "not enough data". Anything else is a fail.
 * SECONDARY (reported, never part of the verdict): horizons SECONDARY_HORIZONS_MS; drift split by winner and loser;
 *   the share of the move from the last trade before T to the exit that was already in the price at T; the size
 *   traded in the entry window.
 */
export const TAKER_FEE = 0.07;
export const ENTRY_DELAY_MS = 60_000;
export const ENTRY_WINDOW_MS = 30 * 60_000;
export const HORIZON_MS = 24 * 3_600_000;
export const SECONDARY_HORIZONS_MS = [3_600_000, 6 * 3_600_000, 72 * 3_600_000] as const;
export const PRICE_MIN = 0.05;
export const PRICE_MAX = 0.95;
export const SPREAD_COST = 0.01;
export const SAMPLE_FIRST = "2026-09-01";
export const SAMPLE_LAST = "2026-12-07";
export const MIN_SIGNALS = 100;
export const MIN_DRIFT = 0.02;
export const MIN_T = 2.5;

export const fee = (price: number): number => TAKER_FEE * price * (1 - price);

export interface Trade {
  ts: number;
  /** YES price in dollars */
  yes: number;
  count: number;
}

const inRange = (p: number): boolean => p >= PRICE_MIN - 1e-9 && p <= PRICE_MAX + 1e-9;

/** The last trade strictly before a time, or null. Trades must be sorted by time. */
export function lastBefore(trades: readonly Trade[], ms: number): Trade | null {
  let best: Trade | null = null;
  for (const t of trades) { if (t.ts >= ms) break; best = t; }
  return best;
}

export type Outcome =
  | { kind: "not eligible"; pre: number | null }
  | { kind: "no entry"; pre: number }
  | { kind: "no exit"; pre: number; entry: Trade }
  | { kind: "scored"; pre: number; entry: Trade; exit: Trade; drift: number; net: number; windowContracts: number };

/**
 * One signal: a team's playoff contract around a game's close time. `direction` is +1 for the winner and -1 for the
 * loser. Trades must be sorted by time.
 */
export function score(trades: readonly Trade[], closeMs: number, direction: 1 | -1, horizonMs: number = HORIZON_MS): Outcome {
  const before = lastBefore(trades, closeMs);
  if (!before || !inRange(before.yes)) return { kind: "not eligible", pre: before ? before.yes : null };
  const from = closeMs + ENTRY_DELAY_MS, to = from + ENTRY_WINDOW_MS;
  let entry: Trade | null = null;
  let windowContracts = 0;
  for (const t of trades) {
    if (t.ts < from || t.ts > to) continue;
    if (entry === null) entry = t;
    windowContracts += t.count;
  }
  if (!entry || !inRange(entry.yes)) return { kind: "no entry", pre: before.yes };
  let exit: Trade | null = null;
  for (const t of trades) if (t.ts > entry.ts && t.ts <= closeMs + horizonMs) exit = t;
  if (!exit) return { kind: "no exit", pre: before.yes, entry };
  const drift = direction * (exit.yes - entry.yes);
  const net = drift - fee(entry.yes) - fee(exit.yes) - SPREAD_COST;
  return { kind: "scored", pre: before.yes, entry, exit, drift, net, windowContracts };
}

/** The cluster of a game: the date (UTC-5) of the Tuesday that starts its week. */
export function weekOf(closeMs: number): string {
  const local = new Date(closeMs - 5 * 3_600_000);
  const sinceTuesday = (local.getUTCDay() + 5) % 7;
  local.setUTCDate(local.getUTCDate() - sinceTuesday);
  return local.toISOString().slice(0, 10);
}

/** Mean over its standard error for per-cluster values. */
export function tStat(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  return variance === 0 ? 0 : mean / Math.sqrt(variance / n);
}

export interface Scored { week: string; drift: number; net: number }

export function verdict(scored: readonly Scored[]): { result: "pass" | "fail" | "not enough data"; reasons: string[]; meanDrift: number; meanNet: number; t: number; weeks: number } {
  const n = scored.length;
  const meanDrift = n ? scored.reduce((a, s) => a + s.drift, 0) / n : 0;
  const meanNet = n ? scored.reduce((a, s) => a + s.net, 0) / n : 0;
  const byWeek = new Map<string, number[]>();
  for (const s of scored) byWeek.set(s.week, [...(byWeek.get(s.week) ?? []), s.net]);
  const weeks = [...byWeek.keys()].sort();
  const weekMeans = weeks.map((w) => { const xs = byWeek.get(w)!; return xs.reduce((a, b) => a + b, 0) / xs.length; });
  const t = tStat(weekMeans);
  if (n < MIN_SIGNALS) return { result: "not enough data", reasons: [`${n} scored signals, ${MIN_SIGNALS} needed`], meanDrift, meanNet, t, weeks: weeks.length };
  const reasons: string[] = [];
  if (meanDrift < MIN_DRIFT) reasons.push(`mean drift ${meanDrift.toFixed(4)}, ${MIN_DRIFT} needed`);
  if (!(meanNet > 0)) reasons.push(`mean net ${meanNet.toFixed(4)} is not above zero`);
  if (t < MIN_T) reasons.push(`t statistic ${t.toFixed(2)}, ${MIN_T} needed`);
  const half = Math.floor(weeks.length / 2);
  const halfMean = (ws: string[]) => { const xs = ws.flatMap((w) => byWeek.get(w)!); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; };
  const first = halfMean(weeks.slice(0, half)), second = halfMean(weeks.slice(half));
  if (!(first > 0 && second > 0)) reasons.push(`mean net by half: ${first.toFixed(4)} and ${second.toFixed(4)}`);
  return { result: reasons.length ? "fail" : "pass", reasons, meanDrift, meanNet, t, weeks: weeks.length };
}
