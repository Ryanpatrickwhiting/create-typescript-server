/** Test W uses one calendar date per observation for its deciding t statistic. */
const firstDate = Date.UTC(2026, 9, 1);
export const SCORE_DATES: readonly string[] = Array.from({ length: 70 }, (_, i) =>
  new Date(firstDate + i * 86_400_000).toISOString().slice(0, 10),
);
const unitsPerDollar = 10_000;

export type Settlement = { date: string; netUnits: number };

export function summarizeDays(trades: readonly Settlement[]) {
  const byDate = new Map(SCORE_DATES.map(date => [date, { date, trades: 0, netUnits: 0 }]));
  for (const { date, netUnits } of trades) {
    const day = byDate.get(date);
    if (!day || !Number.isSafeInteger(netUnits)) throw new Error(`Invalid settlement on ${date}: ${netUnits}`);
    day.trades++;
    day.netUnits += netUnits;
  }
  const days = [...byDate.values()];
  const firstUnits = days.filter(day => day.date <= "2026-11-04").reduce((sum, day) => sum + day.netUnits, 0);
  const totalUnits = days.reduce((sum, day) => sum + day.netUnits, 0);
  const secondUnits = totalUnits - firstUnits;
  const meanNetDollars = trades.length ? totalUnits / (unitsPerDollar * trades.length) : null;

  // n * sum(x^2) - sum(x)^2 is exact in settlement units, including at the pass bar.
  const n = days.length;
  const total = BigInt(totalUnits);
  const sumSquares = days.reduce((sum, day) => sum + BigInt(day.netUnits) ** 2n, 0n);
  const varianceNumerator = BigInt(n) * sumSquares - total ** 2n;
  const standardError = Math.sqrt(Number(varianceNumerator) / (n - 1)) / n;
  const t = varianceNumerator === 0n ? null : (totalUnits / n) / standardError;
  const conditions = {
    trades: trades.length >= 300,
    mean: trades.length > 0 && totalUnits >= 200 * trades.length,
    t: varianceNumerator > 0n && total > 0n && 4n * total ** 2n * BigInt(n - 1) >= 25n * varianceNumerator,
    halves: firstUnits > 0 && secondUnits > 0,
  };
  const verdict: "PASS" | "FAIL" = Object.values(conditions).every(Boolean) ? "PASS" : "FAIL";
  return {
    verdict, conditions, trades: trades.length, meanNetDollars, t,
    totalNetDollars: totalUnits / unitsPerDollar,
    firstHalfDollars: firstUnits / unitsPerDollar,
    secondHalfDollars: secondUnits / unitsPerDollar,
    dailyMeanDollars: totalUnits / (n * unitsPerDollar),
    dailySEDollars: standardError / unitsPerDollar,
    daily: days.map(day => ({ date: day.date, trades: day.trades, netDollars: day.netUnits / unitsPerDollar })),
  };
}

export type Comparison = { date: string; model: number; mid: number; outcome: 0 | 1 };

/** Equally weighted, paired market observations. Both probabilities predict YES. */
export function compareForecasts(rows: readonly Comparison[]) {
  const n = rows.length;
  const observations = rows.map(({ date, model, mid, outcome }) => ({
    date, x: model - mid, y: outcome - mid, modelError: outcome - model,
  }));
  const dates = new Set(observations.map(row => row.date)).size;
  const brierModel = n ? observations.reduce((sum, row) => sum + row.modelError ** 2, 0) / n : null;
  const brierMid = n ? observations.reduce((sum, row) => sum + row.y ** 2, 0) / n : null;
  const summary = { markets: n, dates, brierModel, brierMid };
  if (n < 2 || observations.every(row => row.x === observations[0].x)) {
    return { ...summary, intercept: null, slope: null, slopeSE: null };
  }

  const xMean = observations.reduce((sum, row) => sum + row.x, 0) / n;
  const yMean = observations.reduce((sum, row) => sum + row.y, 0) / n;
  const sxx = observations.reduce((sum, row) => sum + (row.x - xMean) ** 2, 0);
  const sxy = observations.reduce((sum, row) => sum + (row.x - xMean) * (row.y - yMean), 0);
  const slope = sxy / sxx;
  const intercept = yMean - slope * xMean;
  let slopeSE: number | null = null;
  if (dates > 1 && n > 2) {
    // With an intercept, each market contributes (x - mean(x)) * residual to the slope score.
    const scores = new Map<string, number>();
    for (const { date, x, y } of observations) {
      const residual = y - (intercept + slope * x);
      scores.set(date, (scores.get(date) ?? 0) + (x - xMean) * residual);
    }
    const meat = [...scores.values()].reduce((sum, score) => sum + score ** 2, 0);
    const cr1 = (dates / (dates - 1)) * ((n - 1) / (n - 2));
    slopeSE = Math.sqrt(cr1 * meat) / sxx;
  }
  return { ...summary, intercept, slope, slopeSE };
}
