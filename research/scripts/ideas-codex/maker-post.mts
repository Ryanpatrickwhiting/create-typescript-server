// Historical price-through test of small resting orders. From research/:
// node --import tsx scripts/ideas-codex/maker-post.mts [--holdout]
// No quotes are submitted. The reference prices and credited trade sizes are real tape observations.
import jStat from "jstat";
import { feeSchedule, loadTape, selectSample, writeOutput } from "./maker.mjs";
import type { Market, Trade } from "./maker.mjs";
import type { FeeModel } from "../../src/types.js";

const step = 5000, delay = 1000, lifetime = 3000, freshness = 1000;
const sideInventoryHundredths = 1000 * 100;
const dayMs = 86400000;
const variants = ["strict through", "strict through with crossing veto", "touch and through",
  "losing touches and all through", "strict through, favorite side only"] as const;
type Variant = typeof variants[number];
type Side = 0 | 1; // 0 receives a YES sale at our YES bid. 1 receives a YES buy at our YES ask.

function firstAtOrAfter(trades: Trade[], time: number) {
  let lo = 0, hi = trades.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (trades[mid][0] < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Reference each side to its latest timestamp strictly before decision. For ties
// use the lowest price hit on the bid / highest lifted on the ask. Both prices
// actually printed, including when an incoming order swept several levels.
function recentPrices(trades: Trade[], before: number, decision: number) {
  const times = [-Infinity, -Infinity], prices = [1, 0];
  for (let i = before - 1; i >= 0 && trades[i][0] > decision - freshness; i--) {
    const [t, p, , side] = trades[i];
    if (times[side] > t) continue;
    times[side] = t;
    prices[side] = side ? Math.max(prices[side], p) : Math.min(prices[side], p);
  }
  if (!times.every(Number.isFinite) || prices[0] >= prices[1]) return null;
  return prices[1] < .20 || prices[0] >= .80 ? prices : null;
}

function observedCycles(trades: Trade[], open: number, close: number) {
  const eligible = [];
  let decisions = 0;
  // Quote lifetime must finish before the 5-minute-to-expiry boundary.
  for (let d = open + step; d + delay + lifetime <= close - 300000; d += step) {
    decisions++;
    const start = firstAtOrAfter(trades, d);
    const prices = recentPrices(trades, start, d);
    if (!prices) continue;
    const arrival = d + delay, expiry = arrival + lifetime;
    const touched = [0, 0], through = [0, 0], possiblyMarketable = [false, false];
    for (let j = start; j < trades.length && trades[j][0] < expiry; j++) {
      const [t, p, q, taker] = trades[j];
      if (t < arrival) {
        // A lifted historical ask at/below our bid (or bid hit at/above our
        // ask) is a warning that the post-only limit could be rejected.
        if (taker === 1 && p <= prices[0]) possiblyMarketable[0] = true;
        if (taker === 0 && p >= prices[1]) possiblyMarketable[1] = true;
        continue;
      }
      if (t === arrival) continue; // arrival ordering unknown
      const qty = Math.round(q * 100);
      if (p === prices[taker]) touched[taker] += qty;
      else if (taker ? p > prices[1] : p < prices[0]) through[taker] += qty;
    }
    eligible.push({ d, arrival, expiry, prices, touched, through, possiblyMarketable });
  }
  return {decisions, eligible};
}

function counts() {
  return {
    attempts: 0, inventorySkips: 0, signaledSides: 0, crossingWarnings: 0, vetoes: 0,
    liveOrders: 0, misses: 0, partialOrders: 0, filledOrders: 0, filledQty: 0,
    makerYesQty: 0, makerNoQty: 0,
    touchOnlyFills: 0, positive20: 0, negative20: 0, realizedBoth: 0, positiveOrders: 0,
    pnl: 0, capitalDays: 0, fee: 0,
  };
}
type Order = {market: string; decisionUTC: string; side: string; yesPrice: number; qty: number; pnl: number};
function replay(m: Market, cycles: ReturnType<typeof observedCycles>, settlement: number, model: FeeModel, variant: Variant) {
  const s = counts();
  const remaining = [sideInventoryHundredths, sideInventoryHundredths];
  let best: Order | null = null, worst: Order | null = null;
  let firstFavorite: {premium: number; wins: boolean} | null = null;
  for (const c of cycles.eligible) {
    for (const side of [0, 1] as Side[]) {
      const p = c.prices[side], premium = side ? 1 - p : p;
      if (variant === "strict through, favorite side only" && premium < .5) continue;
      s.signaledSides++;
      if (remaining[side] <= 0) { s.inventorySkips++; continue; }
      s.attempts++;
      if (c.possiblyMarketable[side]) {
        s.crossingWarnings++;
        if (variant === "strict through with crossing veto") { s.vetoes++; continue; }
      }
      s.liveOrders++;
      const wins = side === 0 ? m.result === "yes" : m.result === "no";
      // Outcome is used only in this explicitly adversarial sensitivity and for P&L.
      const includeTouches = variant === "touch and through" || (variant === "losing touches and all through" && !wins);
      const evidence = c.through[side] + (includeTouches ? c.touched[side] : 0);
      const fill = Math.min(remaining[side], evidence);
      const q = fill / 100;
      const fee = model.fee(p, q, "maker");
      // Reserve full offered collateral while live. After cancellation, keep only filled
      // premium plus fees committed to settlement. Give no credit for position netting.
      const capitalDays = ((remaining[side] / 100 * premium) * (c.expiry - c.arrival)
        + (q * premium + fee) * (settlement - c.expiry)) / dayMs;
      s.capitalDays += capitalDays;
      if (!fill) { s.misses++; continue; }
      if (!firstFavorite && premium > .5) firstFavorite = {premium, wins};
      s.filledOrders++;
      if (fill < remaining[side]) s.partialOrders++;
      if (!c.through[side]) s.touchOnlyFills++;
      remaining[side] -= fill;
      s.filledQty += q;
      if (side === 0) s.makerYesQty += q;
      else s.makerNoQty += q;
      const pnl = q * (Number(wins) - premium) - fee;
      s.pnl += pnl;
      s.fee += fee;
      if (pnl > 0) s.positiveOrders++;
      if (pnl >= 20 - 1e-9) {
        s.positive20++;
        if (365 * pnl >= .15 * capitalDays) s.realizedBoth++;
      }
      if (pnl <= -20 + 1e-9) s.negative20++;
      const order = {market: m.ticker, decisionUTC: new Date(c.d).toISOString(), side: side ? "maker buys NO" : "maker buys YES",
        yesPrice: p, qty: q, pnl};
      if (!best || pnl > best.pnl) best = order;
      if (!worst || pnl < worst.pnl) worst = order;
    }
  }
  if (s.liveOrders !== s.misses + s.filledOrders || s.attempts !== s.liveOrders + s.vetoes ||
      s.filledQty > 2 * sideInventoryHundredths / 100 + 1e-6) throw new Error("Inventory/order count mismatch");
  return {s, best, worst, firstFavorite};
}

type Replay = ReturnType<typeof replay>;
// Each market contributes one first filled favorite order, irrespective of size.
// The Wilson lower bound retains downside uncertainty even if every favorite won.
function firstFavoriteSummary(rows: Replay[]) {
  const filled = rows.flatMap(r => r.firstFavorite ? [r.firstFavorite] : []);
  const n = filled.length, wins = filled.filter(o => o.wins).length, rate = wins / n;
  const z = 1.96;
  const wilsonLow = (rate + z*z/(2*n) - z*Math.sqrt(rate*(1-rate)/n + z*z/(4*n*n))) / (1 + z*z/n);
  // Exact Poisson-binomial upper tail if the observed premia were independent fair probabilities.
  const counts = new Array<number>(n + 1).fill(0);
  counts[0] = 1;
  for (const {premium} of filled) {
    for (let k = n; k >= 1; k--) counts[k] = counts[k] * (1 - premium) + counts[k - 1] * premium;
    counts[0] *= 1 - premium;
  }
  return {markets: n, wins, meanPremium: filled.reduce((a,o) => a + o.premium, 0) / n,
    wilson95Lower: wilsonLow, probabilityAtLeastWinsIfIndependentAndFair: n ? counts.slice(wins).reduce((a,b) => a+b, 0) : null};
}
function summarize(rows: Replay[]) {
  const agg = counts();
  for (const {s} of rows) for (const k of Object.keys(s) as (keyof typeof s)[]) agg[k] += s[k];
  const nonempty = rows.filter(r => r.s.filledOrders);
  const n = nonempty.length;
  const mean = agg.pnl / agg.filledOrders;
  const scoreVariance = nonempty.reduce((sum, r) => sum + (r.s.pnl - mean * r.s.filledOrders) ** 2, 0);
  const se = Math.sqrt(n / (n - 1) * scoreVariance) / agg.filledOrders;
  const margin = n >= 2 && se > 1e-12 ? jStat.studentt.inv(.975, n - 1) * se : NaN;
  const best = rows.map(r => r.best).filter((o): o is Order => o !== null).sort((a,b) => b.pnl - a.pnl)[0];
  const worst = rows.map(r => r.worst).filter((o): o is Order => o !== null).sort((a,b) => a.pnl - b.pnl)[0];
  return {
    ...agg, totalMarkets: rows.length, filledMarkets: n, positiveMarkets: rows.filter(r => r.s.pnl > 0).length,
    bothInventoriesFull: rows.filter(r => Math.min(r.s.makerYesQty, r.s.makerNoQty) >= sideInventoryHundredths / 100 - 1e-8).length,
    unmatchedContractsAtSettlement: rows.reduce((sum, r) => sum + Math.abs(r.s.makerYesQty - r.s.makerNoQty), 0),
    meanDollarsPerFilledOrder: mean, mean95ClusterInterval: [mean - margin, mean + margin],
    meanDollarsPerAttempt: agg.pnl / agg.attempts, centsPerContract: 100 * agg.pnl / agg.filledQty,
    annualizedPct: 36500 * agg.pnl / agg.capitalDays, best, worst, firstFavoriteFillPerMarket: firstFavoriteSummary(rows),
  };
}
function run(series: string, holdout: boolean) {
  const {windows, tape, missing} = selectSample(series, holdout);
  const {fees} = feeSchedule(series);
  const rows = windows.map(m => {
    const {trades, open, close, settle} = loadTape(m, tape);
    const cycles = observedCycles(trades, open, close);
    return {ticker: m.ticker, decisions: cycles.decisions, eligible: cycles.eligible.length,
      cases: variants.map(v => replay(m, cycles, settle, fees, v))};
  });
  return {
    series, sample: holdout ? "Dec 3 holdout" : "Dec 2 trade date", missingUTC: missing, stepMs: step, delayMs: delay,
    lifetimeMs: lifetime, sideInventoryLimit: sideInventoryHundredths / 100,
    decisions: rows.reduce((a,r) => a + r.decisions, 0), eligibleDecisions: rows.reduce((a,r) => a + r.eligible, 0),
    variants: variants.map((v, i) => ({variant: v, ...summarize(rows.map(r => r.cases[i]))})),
    strictByWindow: rows.map(r => ({ticker: r.ticker, eligibleDecisions: r.eligible, ...r.cases[0].s})),
  };
}
const holdout = process.argv.includes("--holdout");
writeOutput("maker-post-output.json", holdout, ["KXBTC15M", "KXETH15M"].map(s => run(s, holdout)));
