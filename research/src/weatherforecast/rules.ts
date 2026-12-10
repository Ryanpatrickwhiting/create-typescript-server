/** Test W, declared 2026-12-10. All prices are dollars unless a name ends in Units ($0.0001). */
export const DOLLAR_UNITS = 10_000;
export const MIN_POOL = 500;

export interface Percentiles {
  p10: number;
  p50: number;
  p90: number;
}

export interface Strike {
  strike_type: string;
  floor_strike: number | null;
  cap_strike: number | null;
}

/** Spread in units of 1/2563 °F. The card and CLI inputs are printed in whole °F. */
function scaledSpread(card: Percentiles): number {
  if (![card.p10, card.p50, card.p90].every(Number.isSafeInteger)) {
    throw new Error("Expected whole-degree card values");
  }
  return Math.max(2563, (card.p90 - card.p10) * 1000);
}

export function spread(card: Percentiles): number {
  return scaledSpread(card) / 2563;
}

/** The stored pair represents z = difference * 2563 / width. */
export interface StandardizedError {
  difference: number;
  width: number;
}

export function standardizedError(high: number, card: Percentiles): StandardizedError {
  if (!Number.isSafeInteger(high)) throw new Error("Expected a whole-degree CLI high");
  return { difference: high - card.p50, width: scaledSpread(card) };
}

export interface CalibrationRow {
  station: string;
  date: string;
  issuedSeconds: number;
  error: StandardizedError;
}

/** The inputs contain only full-day CLI editions paired with a timely card of the selected cycle. */
export function poolAtDecision(history: readonly CalibrationRow[], decisionSeconds: number) {
  const through = new Date((decisionSeconds - 2 * 86400) * 1000).toISOString().slice(0, 10);
  const latest = new Map<string, { row: CalibrationRow; conflict: boolean }>();
  for (const row of history) {
    if (row.date < "2026-09-01" || row.date > through || row.issuedSeconds > decisionSeconds) continue;
    const key = row.station + "/" + row.date;
    const prior = latest.get(key);
    if (!prior || row.issuedSeconds > prior.row.issuedSeconds) {
      latest.set(key, { row, conflict: false });
    } else if (row.issuedSeconds === prior.row.issuedSeconds && row.error.difference !== prior.row.error.difference) {
      prior.conflict = true;
    }
  }
  const pool: StandardizedError[] = [];
  for (const entry of latest.values()) if (!entry.conflict) pool.push(entry.row.error);
  return { pool, conflictingCityDays: latest.size - pool.length };
}

function strikeBound(bound: number | null): number {
  if (bound === null || !Number.isFinite(bound)) throw new Error("Missing strike bound");
  return bound;
}

export function satisfiesStrike(high: number, strike: Strike): boolean {
  switch (strike.strike_type) {
    case "less": return high < strikeBound(strike.cap_strike);
    case "greater": return high > strikeBound(strike.floor_strike);
    case "between": return high >= strikeBound(strike.floor_strike) && high <= strikeBound(strike.cap_strike);
    default: throw new Error(`Unrecognized strike type: ${strike.strike_type}`);
  }
}

export interface Probability {
  hits: number;
  poolSize: number;
}

export function probabilityFromPool(
  card: Percentiles, pool: readonly StandardizedError[], strike: Strike,
): Probability | null {
  if (pool.length < MIN_POOL) return null;
  const width = scaledSpread(card);
  let hits = 0;
  for (const error of pool) {
    // median + round_up_at_half(difference * width / past_width), using integers
    // through the floor so an exact .5 cannot become a value just below it.
    const adjustment = Math.floor((2 * error.difference * width + error.width) / (2 * error.width));
    if (satisfiesStrike(card.p50 + adjustment, strike)) hits++;
  }
  return { hits, poolSize: pool.length };
}

export function priceUnits(price: number): number {
  const units = Math.round(price * DOLLAR_UNITS);
  if (!Number.isSafeInteger(units) || price < 0 || price > 1 || units / DOLLAR_UNITS !== price) {
    throw new Error(`Expected a Kalshi dollar price with at most four decimal places: ${price}`);
  }
  return units;
}

/** Divide the 100-contract order fee, rounded up in cents, by the 100 contracts. */
export function feeUnits(entryUnits: number): number {
  const numerator = 700 * entryUnits * (DOLLAR_UNITS - entryUnits);
  return Math.ceil(numerator / DOLLAR_UNITS ** 2);
}

export interface Signal {
  side: "YES" | "NO";
  entryUnits: number;
  feeUnits: number;
}

export function tradeRule(
  probability: Probability, bid: number, ask: number, threshold: number,
): Signal[] {
  const entries = [
    { side: "YES", entryUnits: priceUnits(ask), wins: probability.hits },
    { side: "NO", entryUnits: DOLLAR_UNITS - priceUnits(bid), wins: probability.poolSize - probability.hits },
  ] as const;
  const thresholdUnits = priceUnits(threshold);
  const signals: Signal[] = [];
  for (const { side, entryUnits, wins } of entries) {
    const fee = feeUnits(entryUnits);
    // Integer cross-multiplication includes a signal exactly on the declared threshold.
    if (wins * DOLLAR_UNITS >= (entryUnits + fee + thresholdUnits) * probability.poolSize) {
      signals.push({ side, entryUnits, feeUnits: fee });
    }
  }
  return signals;
}

/** Official YES settlement, including the dollar value of scalar results. */
export function yesSettlementUnits(result: string | null, scalarValue: number | string | null | undefined): number | null {
  if (result === "yes") return DOLLAR_UNITS;
  if (result === "no") return 0;
  if (result !== "scalar" || scalarValue == null || String(scalarValue).trim() === "") return null;
  return priceUnits(Number(scalarValue));
}

export function netUnits(signal: Signal, yesPayoffUnits: number): number {
  const payoff = signal.side === "YES" ? yesPayoffUnits : DOLLAR_UNITS - yesPayoffUnits;
  return payoff - signal.entryUnits - signal.feeUnits;
}

export function inDecisionWindow(endSeconds: number, decisionSeconds: number): boolean {
  return Number.isInteger(endSeconds) && endSeconds % 60 === 0 &&
    endSeconds > decisionSeconds - 3600 && endSeconds <= decisionSeconds;
}
