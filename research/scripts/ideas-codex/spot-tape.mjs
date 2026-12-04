// From research/: node --import tsx scripts/ideas-codex/spot-tape.mjs [--holdout]
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { kalshiFeeModel } from "../../src/venues/fees.ts";
import { Spot, summarizeMarket, proxyCheck, basisNoise, valueAt } from "./fair-value.mjs";

const root = process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex";
const old = process.env.IDEAS_ORIGINAL ?? "C:/Users/Ryanp/Projects/create-typescript-server/research/data";
const holdout = process.argv.includes("--holdout");
const base = holdout ? join(root, "holdout") : root;
const tapes = holdout ? join(base, "tapes") : join(old, "pmus-tape", "kalshi-trades");
const spotPath = holdout ? join(root, "spot", "holdout") : join(root, "spot");
const read = file => JSON.parse(readFileSync(file, "utf8"));
const cap = 1000;
const year = 365 * 86400000;
const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
function median(xs) {
  if (!xs.length) return null;
  const sorted = xs.slice().sort((a, b) => a - b);
  return (sorted[Math.floor((xs.length - 1) / 2)] + sorted[Math.floor(xs.length / 2)]) / 2;
}
const firstHalfEnds = Date.parse(holdout ? "2026-12-03T12:00Z" : "2026-12-02T10:00Z");

// Time-ordered array, with one index of fills per aggressor side so thin ETH periods need no guessing.
function lowerBound(rows, time) {
  let left = 0, right = rows.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (rows[mid][0] < time) left = mid + 1;
    else right = mid;
  }
  return left;
}
function recent(rows, clock) {
  const row = rows[lowerBound(rows, clock) - 1];
  return row && clock - row[0] <= 2000 ? row : null;
}
const cost = (yesPrice, side) => side ? yesPrice : 1 - yesPrice;
function firstExecution(rows, clock, side) {
  const i = lowerBound(rows, clock);
  if (i === rows.length || rows[i][0] >= clock + 1000) return null;
  // Microsecond ties have no reliable ordering. Take one print at the least favorable tied price.
  let fill = rows[i];
  for (let j = i + 1; j < rows.length && rows[j][0] === fill[0]; j++) {
    if (cost(rows[j][1], side) > cost(fill[1], side) ||
       (rows[j][1] === fill[1] && rows[j][2] < fill[2])) fill = rows[j];
  }
  return fill;
}

function trySignal({ market, sides, value, s, delay, fee, minDollars }) {
  const clock = s * 1000;
  const refs = sides.map(rows => recent(rows, clock));
  // A trade tape can temporarily imply a crossed book because its sides trade asynchronously.
  if (refs[0] && refs[1] && refs[0][1] > refs[1][1]) return { reason: "crossedReferences" };
  let best = null;
  for (let side = 0; side <= 1; side++) {
    if (!refs[side]) continue;
    const p = cost(refs[side][1], side), fair = cost(value, side);
    const edge = fair - p - fee.fee(p, cap, "taker") / cap;
    if (edge > 0 && edge * cap >= minDollars && (!best || edge > best.edge)) best = { side, limit: p, fair, edge };
  }
  if (!best) return { reason: "noEdgeOrReference" };
  const { side, limit, fair } = best;
  const row = firstExecution(sides[side], clock + delay * 1000, side);
  if (!row || row[0] >= market.close * 1000 || cost(row[1], side) > limit + 1e-10) {
    return { reason: "noPrintWithinLimit" };
  }
  const q = Math.min(cap, row[2]), p = cost(row[1], side);
  const capital = p * q + fee.fee(p, q, "taker");
  const expected = fair * q - capital, net = cost(market.payout, side) * q - capital;
  const capitalMs = capital * (market.paid - row[0]);
  assert(capitalMs > 0);
  let exit = null;
  const other = 1 - side;
  const next = firstExecution(sides[other], row[0] + 30000, other);
  if (next && next[0] < market.close * 1000) {
    const units = Math.min(q, next[2]);
    const sale = cost(next[1], side);
    exit = { q: units, net: units * (sale - p) - fee.fee(sale, units, "taker") - fee.fee(p, units, "taker") };
  }
  return { reason: "matched", fill: {
    ticker: market.ticker, decision: s, fillMs: row[0], side, p, q, observed: row[2], limit, fair,
    expected, net, capital, capitalMs, exAntePass: expected >= 20 && expected * year / capitalMs >= 0.15,
    realizedPass: net >= 20 && net * year / capitalMs >= 0.15, exit,
  } };
}

function printStats() {
  return { assessed: 0, positive: 0, qty: 0, expected: 0, net: 0, modelsPass: 0, bothPass: 0 };
}
function scanPrints(m, trades, values, fee, accum) {
  for (const delay of [1, 5]) for (const [ms, yes, qty, side] of trades) {
    const executionS = Math.floor(ms / 1000);
    const s = executionS - delay;
    if (s < m.open + 30 || s >= m.close || executionS >= m.close) continue;
    const phase = m.close - s <= 60 ? "fix" : "pre";
    if (phase === "pre" && m.close - executionS <= 60) continue;
    const v = values[s - m.open];
    if (!v) continue;
    const stat = accum[phase + delay], p = cost(yes, side), fair = cost(v.fair, side);
    const q = Math.min(qty, cap), capital = p * q + fee.fee(p, q, "taker");
    stat.assessed++;
    const expected = fair * q - capital;
    if (expected <= 1e-9) continue;
    const net = cost(m.payout, side) * q - capital;
    stat.positive++;
    stat.qty += q;
    stat.expected += expected;
    stat.net += net;
    const annualFactor = year / ((m.paid - ms) * capital);
    if (expected >= 20 && expected * annualFactor >= .15) {
      stat.modelsPass++;
      if (net >= 20 && net * annualFactor >= .15) stat.bothPass++;
    }
  }
}

function summarizeFills(rows) {
  const sum = field => rows.reduce((n, r) => n + r[field], 0);
  const exits = rows.flatMap(r => r.exit ? [r.exit] : []);
  const q = sum("q"), net = sum("net"), expected = sum("expected");
  return {
    n: rows.length, q, medianQ: median(rows.map(r => r.q)), maxQ: rows.length ? Math.max(...rows.map(r => r.q)) : null,
    expected, net, perContractCents: q ? 100 * net / q : null,
    expectedPass: rows.filter(r => r.exAntePass).length, actualPass: rows.filter(r => r.realizedPass).length,
    bothPass: rows.filter(r => r.exAntePass && r.realizedPass).length,
    worst: rows.length ? Math.min(...rows.map(r => r.net)) : null,
    largestModel: rows.length ? Math.max(...rows.map(r => r.expected)) : null,
    positive: rows.filter(r => r.net > 0).length,
    annualPct: rows.length ? 100 * year * net / sum("capitalMs") : null,
    earlyNet: rows.filter(r => r.decision * 1000 < firstHalfEnds).reduce((n, r) => n + r.net, 0),
    lateNet: rows.filter(r => r.decision * 1000 >= firstHalfEnds).reduce((n, r) => n + r.net, 0),
    exitN: exits.length, exitQty: exits.reduce((n, r) => n + r.q, 0), exitNet: exits.reduce((n, r) => n + r.net, 0),
  };
}

function summarizeProxy(rows) {
  const errors = key => {
    const x = rows.map(r => r[key]);
    return { signed: mean(x), mae: mean(x.map(Math.abs)), rmse: Math.sqrt(mean(x.map(v => v * v))),
      maxAbs: Math.max(...x.map(Math.abs)) };
  };
  return { n: rows.length, raw: errors("rawError"), anchored: errors("error"),
    rawWrong: rows.filter(r => r.rawWrong).length, anchoredWrong: rows.filter(r => r.anchoredWrong).length,
    worstRaw: rows.reduce((worst,r)=> Math.abs(r.rawError) > Math.abs(worst.rawError) ? r : worst) };
}

// Positive lag places the spot model first. Match observed trade-implied bid and ask changes
// within each market and compute a within-market correlation, avoiding splicing windows.
function leadLag(m, sides, values) {
  const mid = values.map((_, i) => {
    const s = (m.open + i) * 1000, bid = recent(sides[0], s), ask = recent(sides[1], s);
    return bid && ask && bid[1] <= ask[1] ? (bid[1] + ask[1]) / 2 : null;
  });
  const result = {};
  for (const lag of [-5, -1, 0, 1, 5]) {
    let n = 0, x = 0, y = 0, xx = 0, yy = 0, xy = 0;
    for (let i = Math.max(31, 31 - lag); i < Math.min(840, 840 - lag); i++) {
      const j = i + lag;
      if (!values[i] || !values[i - 1] || mid[j] == null || mid[j - 1] == null) continue;
      const a = values[i].fair - values[i - 1].fair, b = mid[j] - mid[j - 1];
      n++; x += a; y += b; xx += a * a; yy += b * b; xy += a * b;
    }
    const den = Math.sqrt((n * xx - x * x) * (n * yy - y * y));
    if (n >= 30 && den > 0) result[lag] = { n, r: (n * xy - x * y) / den };
  }
  return result;
}

const results = {};
for (const asset of ["BTC", "ETH"]) {
  const series = "KX" + asset + "15M";
  const spot = new Spot(join(spotPath, asset + "-USD.jsonl"));
  const markets = read(join(base, "markets-" + series + ".json")).markets.map(summarizeMarket).sort((a, b) => a.open - b.open);
  const history = markets.map(m => proxyCheck(m, spot)).filter(Boolean);
  const chosen = readdirSync(tapes).filter(f => f.startsWith(series) && f.endsWith("-15.json")).sort();
  const unavailable = [];
  if (holdout) for (let h = 0; h < 24; h += asset === "BTC" ? 3 : 6) {
    const file = join(base, `unavailable-${series}-${String(h).padStart(2,"0")}.json`);
    if (existsSync(file)) {
      const response = read(file);
      assert(!response.cursor && !response.markets.some(m => m.status === "finalized"));
      unavailable.push(h);
    }
  }
  assert.equal(chosen.length + unavailable.length, holdout ? asset === "BTC" ? 8 : 4 : asset === "BTC" ? 24 : 12);
  const meta = read(join(root, "series-" + series + ".json")).series;
  assert(meta.fee_type === "quadratic" && meta.fee_multiplier === 1);
  const fee = kalshiFeeModel({ feeType: meta.fee_type, feeMultiplier: meta.fee_multiplier });
  const proxy = [], scores = [], strategies = {}, coverage = [], correlations = [];
  const printScan = Object.fromEntries(["pre1", "pre5", "fix1", "fix5"].map(name => [name, printStats()]));
  for (const file of chosen) {
    const { trades, market } = read(join(tapes, file));
    const m = markets.find(x => x.ticker === market.ticker);
    assert(m && market.floor_strike === m.strike && market.result === (m.payout ? "yes" : "no"));
    const check = history.find(x => x.ticker === m.ticker);
    assert(check, m.ticker + " missing Kraken coverage");
    proxy.push(check);
    const noise = basisNoise(m, history);
    const values = Array.from({ length: 900 }, (_, j) => valueAt(m, spot, m.open + j, check.bias, noise));
    const sides = [trades.filter(r => !r[3]), trades.filter(r => r[3])];
    correlations.push({ ticker: m.ticker, lags: leadLag(m, sides, values) });
    coverage.push({ ticker: m.ticker, noise, usableSeconds: values.filter(Boolean).length });
    for (const left of [60, 30, 10]) {
      const s = m.close - left, v = values[s - m.open], tape = recent(trades, s * 1000);
      if (v && tape) scores.push({ ticker: m.ticker, left, fair: v.fair, terminal: v.terminal,
        tape: tape[1], paid: m.payout });
    }
    scanPrints(m, trades, values, fee, printScan);
    // Alternative strategies are separate replays. Never sum their results or reuse a matched
    // print inside one strategy. Failure to meet a limit expires the attempt after one second.
    for (const delay of [1, 5]) {
      const policies = {
        pre: Array.from({ length: 54 }, (_, j) => m.open + 30 + 15 * j),
        fix: [m.close - 60, m.close - 30, m.close - 10],
        fixTerminal: [m.close - 60, m.close - 30, m.close - 10],
        fix60: [m.close - 60], fix30: [m.close - 30], fix10: [m.close - 10],
      };
      policies.preAlert = policies.pre;
      policies.fixAlert = policies.fix;
      for (const [policy, clocks] of Object.entries(policies)) {
        const key = policy + "_" + delay;
        const group = strategies[key] ??= { fills: [], counts: {} };
        for (const s of clocks) {
          const v = values[s - m.open];
          const attempt = v ? trySignal({ market: m, sides, value: policy === "fixTerminal" ? v.terminal : v.fair,
            s, delay, fee, minDollars: policy.endsWith("Alert") ? 20 : 0 })
            : { reason: "noFreshModel" };
          group.counts[attempt.reason] = (group.counts[attempt.reason] ?? 0) + 1;
          if (attempt.fill) {
            const f = attempt.fill;
            const atFill = values[Math.floor(f.fillMs / 1000) - m.open];
            const quoteValue = atFill ? (policy === "fixTerminal" ? atFill.terminal : atFill.fair) : null;
            // Diagnostics only. The arrived size and this fresher spot observation never select
            // the decision clock, the maximum price, or which historical print is used.
            f.arrivalFair = quoteValue === null ? null : cost(quoteValue, f.side);
            f.arrivalExpected = f.arrivalFair === null ? null : f.q * f.arrivalFair - f.capital;
            f.originalLimitExpected = f.q * (f.fair - f.limit) - fee.fee(f.limit, f.q, "taker");
            group.fills.push(f);
            break;
          }
        }
      }
    }
  }
  const reliability = {};
  for (const left of [60, 30, 10]) {
    const rows = scores.filter(r => r.left === left);
    const brier = key => mean(rows.map(r => (r[key] - r.paid) ** 2));
    reliability[left] = { n: rows.length, fair: brier("fair"), terminal: brier("terminal"), tape: brier("tape"),
      meanAbsFairTape: mean(rows.map(r => Math.abs(r.fair - r.tape))) };
  }
  const policies = Object.fromEntries(Object.entries(strategies).map(([name, g]) => [name, summarizeFills(g.fills)]));
  const meanCorrelation = Object.fromEntries([-5, -1, 0, 1, 5].map(lag => {
    const rows = correlations.flatMap(r => r.lags[lag] ? [r.lags[lag]] : []);
    return [lag, { markets: rows.length, observations: rows.reduce((n, r) => n + r.n, 0),
      mean: mean(rows.map(r => r.r)), positive: rows.filter(r => r.r > 0).length }];
  }));
  results[asset] = { unavailable, proxySummary: summarizeProxy(proxy), fullProxySummary: summarizeProxy(history), proxy, coverage, reliability, scores, printScan,
    meanCorrelation, correlations, policies, strategies };
  console.log(asset, "endpoints", JSON.stringify(results[asset].proxySummary), "modelled windows", coverage.filter(r => r.noise !== null).length);
  console.table(reliability);
  console.table(Object.fromEntries(Object.entries(policies).map(([key, p]) => [key, { entries: p.n, q: +p.q.toFixed(2),
    expected: +p.expected.toFixed(2), actual: +p.net.toFixed(2), priorPass: p.expectedPass, bothPass: p.bothPass }])));
}
const output = join(base, "spot-tape-results.json");
writeFileSync(output, JSON.stringify(results, null, 2) + "\n");
console.log(output);
