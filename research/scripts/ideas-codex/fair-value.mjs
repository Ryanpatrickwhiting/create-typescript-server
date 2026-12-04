import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import jstat from "jstat";

// Only observed Kraken trades. An integer-second observation uses the last trade at or before
// that instant. Unchanged seconds are previous-tick samples, never interpolations from the future.
export class Spot {
  constructor(file) {
    const ticks = readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line));
    assert(ticks.length > 1);
    for (let i = 0; i < ticks.length; i++) {
      assert(Number.isFinite(ticks[i][0]) && ticks[i][1] > 0);
      if (i > 0) assert(ticks[i][0] >= ticks[i - 1][0]);
    }
    this.start = Math.ceil(ticks[0][0] / 1000);
    this.end = Math.floor(ticks.at(-1)[0] / 1000);
    this.values = [];
    this.ages = [];
    this.sums = [0];
    let j = 0;
    for (let s = this.start; s <= this.end; s++) {
      while (j + 1 < ticks.length && ticks[j + 1][0] <= 1000 * s) j++;
      this.values.push(ticks[j][1]);
      this.ages.push(s - ticks[j][0] / 1000);
      this.sums.push(this.sums.at(-1) + ticks[j][1]);
    }
  }

  at(s) { return this.values[s - this.start]; }
  age(s) { return this.ages[s - this.start]; }
  sum(first, end) { return this.sums[end - this.start] - this.sums[first - this.start]; }

  fixing(end) {
    if (end - 60 < this.start || end - 1 > this.end) return null;
    const ages = this.ages.slice(end - 60 - this.start, end - this.start);
    return { value: this.sum(end - 60, end) / 60, maxAge: Math.max(...ages) };
  }

  // USD per sqrt(second), realized RMS over 180 nonoverlapping five-second changes.
  sigma(s) {
    if (s - 900 < this.start) return NaN;
    let squares = 0;
    for (let t = s - 895; t <= s; t += 5) squares += (this.at(t) - this.at(t - 5)) ** 2;
    return Math.sqrt(squares / 900);
  }
}

export function summarizeMarket(m) {
  const open = Date.parse(m.open_time) / 1000;
  const close = Date.parse(m.close_time) / 1000;
  const strike = Number(m.floor_strike);
  const settle = Number(m.expiration_value);
  const payout = Number(m.settlement_value_dollars);
  assert(m.floor_strike != null && m.expiration_value && settle > 0 && strike > 0);
  assert.equal(close - open, 900);
  assert.equal(m.strike_type, "greater_or_equal");
  assert.equal(m.status, "finalized");
  assert.equal(payout, Number(settle >= strike));
  assert.equal(m.result, payout ? "yes" : "no");
  const paid = Date.parse(m.settlement_ts);
  assert(paid >= close * 1000);
  return { ticker: m.ticker, open, close, strike, settle, payout, paid };
}

export function proxyCheck(m, spot) {
  const opening = spot.fixing(m.open), ending = spot.fixing(m.close);
  if (!opening || !ending) return null;
  const bias = opening.value - m.strike;
  const rawError = ending.value - m.settle;
  return {
    ticker: m.ticker, paid: m.paid, rawError, error: rawError - bias, bias,
    rawWrong: Number(ending.value >= m.strike) !== m.payout,
    anchoredWrong: Number(ending.value - bias >= m.strike) !== m.payout,
    openMaxAge: opening.maxAge, closeMaxAge: ending.maxAge,
  };
}

// The noise estimate is entirely historical at the open of this market. Use up to 24 preceding
// settled quarter-hours for this same asset. Never use the outcome being priced.
export function basisNoise(m, history) {
  const earlier = history.filter(p => p.paid <= m.open * 1000).slice(-24);
  if (earlier.length < 4) return null;
  return Math.sqrt(earlier.reduce((sum, p) => sum + p.error ** 2, 0) / earlier.length);
}

function probability(distance, variance) {
  if (variance === 0) return Number(distance >= 0);
  return jstat.normal.cdf(distance / Math.sqrt(variance), 0, 1);
}

export function valueAt(m, spot, s, basis, noise) {
  if (noise === null || spot.age(s) > 5 || !Number.isFinite(spot.at(s))) return null;
  const sigma = spot.sigma(s);
  if (!(sigma > 0)) return null;
  const first = m.close - 60;
  const known = Math.max(0, Math.min(60, s - first + 1));
  const missing = 60 - known;
  const spotNow = spot.at(s);
  const knownSum = known > 0 ? spot.sum(first, first + known) : 0;
  const mean = (knownSum + missing * spotNow) / 60 - basis;
  // E[average | past] holds unknown ticks at the last observable spot. Under independent,
  // zero-drift price increments the first future increment enters every missing tick, then
  // the weights fall by one. A single-endpoint approximation would overstate this variance.
  const gap = Math.max(0, first + known - s);
  const priceVariance = sigma ** 2 *
    (missing ** 2 * gap + (missing - 1) * missing * (2 * missing - 1) / 6) / 3600;
  return {
    fair: probability(mean - m.strike, priceVariance + noise ** 2),
    terminal: probability(spotNow - basis - m.strike, sigma ** 2 * (m.close - s) + noise ** 2),
  };
}
