// From research/: node --import tsx scripts/ideas-codex/maker.mts
// Add --holdout for the separately sampled Dec 3 markets. The holdout screen
// uses the full first day's mean, before reading any second-day outcomes.
// Reads the existing tape and fetch-kalshi.mjs cache. Full tables go to stdout as JSON.
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import jStat from "jstat";
import { kalshiFeeModel } from "../../src/venues/fees.js";
import type { FeeModel } from "../../src/types.js";

const dataDir = process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex";
const tapeDir = process.env.IDEAS_TAPE ?? "C:/Users/Ryanp/Projects/create-typescript-server/research/data/pmus-tape/kalshi-trades";
const horizons = [1, 5, 30, 60];
const dayMs = 86_400_000;
const firstOpen = Date.parse("2026-12-01T22:00:00Z");
const maxAgeMs = 1000;
const minProfit = 20;
const minAnnualized = 0.15;
const timeBands = ["(0,60]s", "(60,300]s", "(300,900]s"];
const yesPriceBands = ["[0,.20)", "[.20,.80)", "[.80,1]"];
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

export type Trade = [ms: number, price: number, qty: number, takerYes: 0 | 1];
export type Market = {
  ticker: string; open_time: string; close_time: string; result: string; volume_fp: string;
  settlement_ts: string; status: string;
};

// A single exchange timestamp can cover several prices. The tape has no ordering
// information within that timestamp. Use the volume-weighted price of that group.
function groupTimes(trades: Trade[]) {
  const groups = [];
  for (let start = 0; start < trades.length; ) {
    const t = trades[start][0];
    const qty = [0, 0], dollars = [0, 0];
    let end = start;
    while (end < trades.length && trades[end][0] === t) {
      const [, p, q, side] = trades[end++];
      qty[side] += q;
      dollars[side] += p * q;
    }
    groups.push({
      t, start, end,
      price: (dollars[0] + dollars[1]) / (qty[0] + qty[1]),
      bid: qty[0] ? dollars[0] / qty[0] : NaN,
      ask: qty[1] ? dollars[1] / qty[1] : NaN,
    });
    start = end;
  }
  return groups;
}

function horizonReader(groups: ReturnType<typeof groupTimes>, seconds: number, close: number) {
  let latest = -1, bid = -1, ask = -1;
  return (entry: number) => {
    const target = entry + seconds * 1000;
    if (target >= close) return null;
    while (latest + 1 < groups.length && groups[latest + 1].t <= target) {
      latest++;
      if (Number.isFinite(groups[latest].bid)) bid = latest;
      if (Number.isFinite(groups[latest].ask)) ask = latest;
    }
    const fresh = (index: number) => index >= 0 && groups[index].t > entry && target - groups[index].t <= maxAgeMs;
    const bidPrice = fresh(bid) ? groups[bid].bid : NaN;
    const askPrice = fresh(ask) ? groups[ask].ask : NaN;
    return {
      last: fresh(latest) ? groups[latest].price : NaN,
      mid: bidPrice <= askPrice + 1e-12 ? (bidPrice + askPrice) / 2 : NaN,
      bid: bidPrice, ask: askPrice,
    };
  };
}

function horizonStats() {
  return {
    eligibleQty: 0, lastQty: 0, lastPnl: 0, midQty: 0, midPnl: 0, lastPnlOnMidSample: 0,
    exitQty: 0, exitPnl: 0,
  };
}
function settlementStats() {
  return {
    prints: 0, qty: 0, pnl: 0, capitalDays: 0, positive20: 0, negative20: 0,
    realizedBoth: 0, fees: 0,
  };
}
type Settlement = ReturnType<typeof settlementStats>;
type Horizon = ReturnType<typeof horizonStats>;
function addNumbers<K extends string>(into: Record<K, number>, from: Record<K, number>) {
  for (const key in into) into[key] += from[key];
}
function cell() {
  return { settle: settlementStats(), marks: horizons.map(horizonStats) };
}
type Cell = ReturnType<typeof cell>;
function sumCells(cells: Cell[]) {
  const result = cell();
  for (const c of cells) {
    addNumbers(result.settle, c.settle);
    c.marks.forEach((mark, i) => addNumbers(result.marks[i], mark));
  }
  return result;
}
function summarizeSettlement(s: Settlement) {
  return {
    prints: s.prints, qty: s.qty, cents: 100 * s.pnl / s.qty, pnl: s.pnl,
    dollarsPerPrint: s.pnl / s.prints, capitalDays: s.capitalDays,
    annualizedPct: 36500 * s.pnl / s.capitalDays, positive20: s.positive20, negative20: s.negative20,
    realizedBoth: s.realizedBoth, makerFees: s.fees,
  };
}
function summarizeHorizon(h: Horizon) {
  return {
    eligibleQty: h.eligibleQty, lastQty: h.lastQty, lastCents: 100 * h.lastPnl / h.lastQty,
    lastCoveragePct: 100 * h.lastQty / h.eligibleQty,
    midQty: h.midQty, midCents: 100 * h.midPnl / h.midQty,
    midCoveragePct: 100 * h.midQty / h.eligibleQty, lastOnMidCents: 100 * h.lastPnlOnMidSample / h.midQty,
    exitCoveragePct: 100 * h.exitQty / h.eligibleQty, exitAfterTakerFeeCents: 100 * h.exitPnl / h.exitQty,
  };
}
// Ratio of total dollars to total contracts. Cluster score SE with a small-sample
// correction; Student reference with (number of markets - 1) df. No trade-level IID assumption.
function clusterStats(rows: Settlement[]) {
  rows = rows.filter(s => s.qty > 0);
  const agg = settlementStats();
  rows.forEach(s => addNumbers(agg, s));
  const k = rows.length, mean = agg.pnl / agg.qty;
  const variance = rows.reduce((sum, s) => sum + (s.pnl - mean * s.qty) ** 2, 0);
  const se = Math.sqrt(k / (k - 1) * variance) / agg.qty;
  const margin = k > 1 && se > 1e-12 ? jStat.studentt.inv(.975, k - 1) * se : NaN;
  const dollarsPerPrint = agg.pnl / agg.prints;
  const printVariance = rows.reduce((sum, s) => sum + (s.pnl - dollarsPerPrint * s.prints) ** 2, 0);
  const printSe = Math.sqrt(k / (k - 1) * printVariance) / agg.prints;
  const printMargin = k > 1 && printSe > 1e-12 ? jStat.studentt.inv(.975, k - 1) * printSe : NaN;
  return {
    ...summarizeSettlement(agg), markets: k, profitableMarkets: rows.filter(s => s.pnl > 0).length,
    ci95cents: [100 * (mean - margin), 100 * (mean + margin)], ci95DollarsPerPrint: [dollarsPerPrint - printMargin, dollarsPerPrint + printMargin],
    equalMarketCents: 100 * rows.reduce((sum, s) => sum + s.pnl / s.qty, 0) / k,
  };
}
function recordSettlement(s: Settlement, q: number, pnl: number, capitalDays: number, fee: number) {
  s.prints++;
  s.qty += q;
  s.pnl += pnl;
  s.capitalDays += capitalDays;
  s.fees += fee;
  if (pnl + 1e-9 >= minProfit) {
    s.positive20++;
    if (365 * pnl >= minAnnualized * capitalDays) s.realizedBoth++;
  }
  if (pnl <= -minProfit + 1e-9) s.negative20++;
}

export function loadTape(m: Market, tape: string) {
  const cached: { market: Market; trades: Trade[] } = read(join(tape, m.ticker + ".json"));
  const trades = cached.trades;
  const open = Date.parse(m.open_time), close = Date.parse(m.close_time), settle = Date.parse(m.settlement_ts);
  if (!(settle >= close && close - open === 900000 && m.status === "finalized" && ["yes", "no"].includes(m.result))) {
    throw new Error("Unexpected window or settlement: " + m.ticker);
  }
  for (const key of ["ticker", "result", "volume_fp", "open_time", "close_time"] as const) {
    if (cached.market[key] !== m[key]) throw new Error("Metadata mismatch in " + key + " for " + m.ticker);
  }
  let hundredths = 0, previous = -Infinity;
  for (const [t, p, q, side] of trades) {
    if (!(t >= open && t < close && t >= previous && p > 0 && p < 1 && q > 0 && (side === 0 || side === 1))) {
      throw new Error("Invalid or unsorted trade in " + m.ticker);
    }
    hundredths += Math.round(q * 100);
    previous = t;
  }
  if (hundredths !== Math.round(Number(m.volume_fp) * 100)) throw new Error("Incomplete trade volume for " + m.ticker);
  return {trades, open, close, settle};
}
type Training = { net: number; lag: number; earlyTailNet: number };
function analyzeWindow(m: Market, fees: FeeModel, sizes: number[], tape: string, training?: Training) {
  const {trades, open, close, settle} = loadTape(m, tape);
  for (const [, , q] of trades) sizes.push(q);
  const groups = groupTimes(trades);
  const readers = horizons.map(h => horizonReader(groups, h, close));
  const cells = timeBands.flatMap(() => yesPriceBands.map(cell));
  const outcome = Number(m.result === "yes");
  const large = settlementStats(), laterQualified = settlementStats();
  const earlyTails = settlementStats(), qualifyingEarlyTails = settlementStats();
  const cappedTails = settlementStats(), qualifyingCappedTails = settlementStats();
  const makerBuysFavorite = settlementStats(), makerBuysLongshot = settlementStats();
  for (const group of groups) {
    const left = close - group.t;
    const timeIndex = left <= 60000 ? 0 : left <= 300000 ? 1 : 2;
    const marks = readers.map(reader => reader(group.t));
    for (let i = group.start; i < group.end; i++) {
      const [t, p, q, takerYes] = trades[i];
      const sign = takerYes ? -1 : 1;
      const paid = fees.fee(p, q, "maker");
      const pnl = sign * (outcome - p) * q - paid;
      const capital = q * (takerYes ? 1 - p : p) + paid;
      const capitalDays = capital * (settle - t) / dayMs;
      const priceIndex = p < .20 ? 0 : p < .80 ? 1 : 2;
      const c = cells[timeIndex * yesPriceBands.length + priceIndex];
      recordSettlement(c.settle, q, pnl, capitalDays, paid);
      if (q >= 1000) recordSettlement(large, q, pnl, capitalDays, paid);
      const earlyTail = timeIndex === 2 && priceIndex !== 1;
      if (earlyTail) {
        recordSettlement(earlyTails, q, pnl, capitalDays, paid);
        const buysFavorite = takerYes ? priceIndex === 0 : priceIndex === 2;
        recordSettlement(buysFavorite ? makerBuysFavorite : makerBuysLongshot, q, pnl, capitalDays, paid);
        const cap = Math.min(1000, q), cappedFee = fees.fee(p, cap, "maker");
        const cappedCapital = cap * (takerYes ? 1 - p : p) + cappedFee;
        const cappedCapitalDays = cappedCapital * (settle - t) / dayMs;
        const cappedPnl = cap * sign * (outcome - p) - cappedFee;
        recordSettlement(cappedTails, cap, cappedPnl, cappedCapitalDays, cappedFee);
        if (training) {
          const plannedHold = (left + training.lag) / dayMs;
          const expected = q * training.earlyTailNet, cappedExpected = cap * training.earlyTailNet;
          if (expected >= minProfit && expected * 365 >= minAnnualized * capital * plannedHold) {
            recordSettlement(qualifyingEarlyTails, q, pnl, capitalDays, paid);
          }
          if (cappedExpected >= minProfit && cappedExpected * 365 >= minAnnualized * cappedCapital * plannedHold) {
            recordSettlement(qualifyingCappedTails, cap, cappedPnl, cappedCapitalDays, cappedFee);
          }
        }
      }
      if (training) {
        const expected = q * training.net;
        const plannedCapitalDays = capital * (left + training.lag) / dayMs;
        if (expected >= minProfit && 365 * expected >= minAnnualized * plannedCapitalDays) {
          recordSettlement(laterQualified, q, pnl, capitalDays, paid);
        }
      }
      for (let j = 0; j < marks.length; j++) {
        const ref = marks[j];
        if (!ref) continue;
        const h = c.marks[j];
        h.eligibleQty += q;
        if (Number.isFinite(ref.last)) {
          h.lastQty += q;
          h.lastPnl += sign * (ref.last - p) * q - paid;
        }
        if (Number.isFinite(ref.mid)) {
          h.midQty += q;
          h.midPnl += sign * (ref.mid - p) * q - paid;
          h.lastPnlOnMidSample += sign * (ref.last - p) * q - paid;
        }
        // If the maker bought YES, liquidation would hit the bid; if the maker
        // bought NO, it would lift the YES ask. Only a price sensitivity, no exit size claim.
        const exit = takerYes ? ref.ask : ref.bid;
        if (Number.isFinite(exit)) {
          h.exitQty += q;
          h.exitPnl += sign * (exit - p) * q - paid - fees.fee(exit, q, "taker");
        }
      }
    }
  }
  return { ticker: m.ticker, all: sumCells(cells), cells, large, laterQualified,
    earlyTails, qualifyingEarlyTails, cappedTails, qualifyingCappedTails, makerBuysFavorite, makerBuysLongshot, lag: settle - close,
    timestamps: groups.length, first: trades[0][0], last: trades.at(-1)![0] };
}

type Window = ReturnType<typeof analyzeWindow>;
function train(rows: Window[]): Training {
  const pool = sumCells(rows.map(w => w.all)).settle;
  const tail = clusterStats(rows.map(w => w.earlyTails));
  return {net: pool.pnl / pool.qty, lag: Math.max(...rows.map(w => w.lag)), earlyTailNet: tail.cents / 100};
}
export function selectSample(series: string, holdout: boolean) {
  const metaDir = holdout ? join(dataDir, "holdout") : dataDir;
  const tape = holdout ? join(metaDir, "tapes") : tapeDir;
  const start = holdout ? Date.parse("2026-12-03T00:00:00Z") : firstOpen;
  const spacingHours = (series === "KXBTC15M" ? 1 : 2) * (holdout ? 3 : 1);
  const meta: Market[] = read(join(metaDir, "markets-" + series + ".json")).markets;
  const cached = readdirSync(tape);
  const missing: string[] = [], windows: Market[] = [];
  for (let i = 0; i < 24 / spacingHours; i++) {
    const open = start + 3600000 * i * spacingHours;
    const m = meta.find(m => Date.parse(m.open_time) === open && m.ticker.startsWith(series + "-"));
    const utc = new Date(open).toISOString();
    const evidence = join(metaDir, "unavailable-" + series + "-" + utc.slice(11, 13) + ".json");
    if (!m && holdout && existsSync(evidence)) {
      read(evidence); // require the archived unfiltered response to be readable
      missing.push(utc);
      continue;
    }
    if (!m || !cached.includes(m.ticker + ".json")) throw new Error("Missing window at " + new Date(open).toISOString());
    windows.push(m);
  }
  return {windows, tape, missing};
}
export function feeSchedule(series: string) {
  const response = read(join(dataDir, "series-" + series + ".json")).series;
  if (response.ticker !== series || response.fee_type !== "quadratic" || response.fee_multiplier !== 1) {
    throw new Error("Unexpected fee metadata for " + series + "; review effective fee schedule");
  }
  const fees = kalshiFeeModel({ feeType: response.fee_type, feeMultiplier: response.fee_multiplier, ticker: series });
  return {fees, response};
}
function run(series: string) {
  const {fees, response} = feeSchedule(series);
  const {windows} = selectSample(series, false);
  const sizes: number[] = [];
  const half = windows.length / 2;
  const early = windows.slice(0, half).map(m => analyzeWindow(m, fees, sizes, tapeDir));
  let training = train(early);
  const late = windows.slice(half).map(m => analyzeWindow(m, fees, sizes, tapeDir, training));
  let rows = [...early, ...late];
  let missing: string[] = [];
  const holdout = process.argv.includes("--holdout");
  if (holdout) {
    training = train(rows);
    sizes.length = 0;
    const {windows: next, tape, missing: unavailable} = selectSample(series, true);
    missing = unavailable;
    rows = next.map(m => analyzeWindow(m, fees, sizes, tape, training));
  }
  const midpoint = (holdout ? Date.parse("2026-12-03T00:00:00Z") : firstOpen) + dayMs / 2;
  const firstHalf = rows.filter(w => w.first < midpoint), secondHalf = rows.filter(w => w.first >= midpoint);
  const compact = (c: Cell) => ({
    volume: c.settle.qty, settleCents: 100 * c.settle.pnl / c.settle.qty,
    lastCents: c.marks.map(h => summarizeHorizon(h).lastCents),
    lastQty: c.marks.map(h => h.lastQty),
    midCents: c.marks.map(h => summarizeHorizon(h).midCents),
  });
  const cells = rows[0].cells.map((_, i) => sumCells(rows.map(w => w.cells[i])));
  sizes.sort((a, b) => a - b);
  const total = sumCells(rows.map(w => w.all));
  return {
    series, sample: holdout ? "Dec 3 holdout" : "Dec 2 trade date", missingUTC: missing,
    feeType: response.fee_type, multiplier: response.fee_multiplier,
    first: new Date(rows[0].first).toISOString(), last: new Date(rows.at(-1)!.last).toISOString(),
    volumeMatchedWindows: rows.length, distinctExchangeTimes: rows.reduce((sum,w) => sum + w.timestamps, 0),
    settlement: clusterStats(rows.map(w => w.all.settle)),
    early: clusterStats(firstHalf.map(w => w.all.settle)), late: clusterStats(secondHalf.map(w => w.all.settle)),
    horizons: total.marks.map((h, i) => ({seconds: horizons[i], ...summarizeHorizon(h)})),
    priceAndTime: cells.map((c, i) => {
      const stats = clusterStats(rows.map(w => w.cells[i].settle));
      return {time: timeBands[Math.floor(i / yesPriceBands.length)], yesPrice: yesPriceBands[i % yesPriceBands.length],
        ...compact(c), markets: stats.markets, profitableMarkets: stats.profitableMarkets,
        ci95cents: stats.ci95cents, prints: stats.prints, dollarsPerPrint: stats.dollarsPerPrint,
        earlyCents: clusterStats(firstHalf.map(w => w.cells[i].settle)).cents,
        lateCents: clusterStats(secondHalf.map(w => w.cells[i].settle)).cents};
    }),
    byTime: timeBands.map((time, i) => ({time, ...compact(sumCells(cells.slice(i * 3, i * 3 + 3)))})),
    byPrice: yesPriceBands.map((yesPrice, j) => ({yesPrice, ...compact(sumCells(cells.filter((_,i) => i % 3 === j)))})),
    printSizes: Object.fromEntries([.5, .9, .99, 1].map(p => [p, sizes[Math.ceil(p * sizes.length) - 1]])),
    largePrints: clusterStats(rows.map(w => w.large)),
    minSizeAtTrainingMean: training.net > 0 ? Math.ceil(minProfit / training.net) : null,
    trainingCents: 100 * training.net, trainingEarlyTailCents: 100 * training.earlyTailNet,
    minTailSizeAtTrainingMean: training.earlyTailNet > 0 ? Math.ceil(minProfit / training.earlyTailNet) : null,
    trainingMaxSettlementLagSeconds: training.lag / 1000,
    passingTrainingScreen: clusterStats((holdout ? rows : late).map(w => w.laterQualified)),
    earlyTimeExtremePrices: clusterStats(rows.map(w => w.earlyTails)),
    earlyTailsMakerBuysFavorite: clusterStats(rows.map(w => w.makerBuysFavorite)),
    earlyTailsMakerBuysLongshot: clusterStats(rows.map(w => w.makerBuysLongshot)),
    earlyTimeExtremePricesAt1000Cap: clusterStats(rows.map(w => w.cappedTails)),
    earlyTimeExtremePassingScreen: clusterStats((holdout ? rows : late).map(w => w.qualifyingEarlyTails)),
    earlyTimeExtremePassingScreenAt1000Cap: clusterStats((holdout ? rows : late).map(w => w.qualifyingCappedTails)),
    windows: rows.map(w => ({ticker: w.ticker, ...summarizeSettlement(w.all.settle), settlementLagSeconds: w.lag / 1000})),
  };
}

export function writeOutput(name: string, holdout: boolean, result: unknown) {
  const output = JSON.stringify(result, (_, v) =>
    typeof v === "number" && Number.isFinite(v) ? Number(v.toFixed(6)) : v, 2);
  const path = join(holdout ? join(dataDir, "holdout") : dataDir, name);
  const partial = path + "." + process.pid + ".part";
  writeFileSync(partial, output + "\n");
  renameSync(partial, path);
  console.log(output);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  writeOutput("maker-output.json", process.argv.includes("--holdout"), [run("KXBTC15M"), run("KXETH15M")]);
}
