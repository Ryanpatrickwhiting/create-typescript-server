// Read-only: score the weather-lag test by the rules in src/weather/rules.ts.
// Usage: node --import tsx scripts/weather-lag/score.ts <data dir>
// Reads events.json, obs/*.csv and tapes/*.json under <data dir>; writes <data dir>/score.json and prints tables.
import fs from "node:fs";
import path from "node:path";
import {
  available, insideDay, lastBefore, tStat, verdict,
  CEILING, ENTRY_DELAYS_MS, LST_OFFSET_HOURS, MARGIN_F, PRIMARY_DELAY_MS, SAMPLE_FIRST, SAMPLE_LAST, SECONDARY_MARGINS_F,
  stationOf, type Trade,
} from "../../src/weather/rules.js";
import { loadObs, signals, type SignalRow } from "./lib.js";

const dir = process.argv[2]!;
const dates: string[] = [];
for (let d = new Date(`${SAMPLE_FIRST}T00:00:00Z`); d.toISOString().slice(0, 10) <= SAMPLE_LAST; d.setUTCDate(d.getUTCDate() + 1)) dates.push(d.toISOString().slice(0, 10));
const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const r2 = (x: number) => Math.round(x * 100) / 100;
const quantile = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : null; };

function loadTape(ticker: string): Trade[] | null {
  const file = path.join(dir, "tapes", `${ticker}.json`);
  if (!fs.existsSync(file)) return null;
  const j = JSON.parse(fs.readFileSync(file, "utf8")) as { trades: { ts: number; yes: number; count: number; taker: string }[] };
  return j.trades.map((t) => ({ ts: t.ts, yes: t.yes, count: t.count, takerSide: t.taker === "no" ? "no" : "yes" }));
}

interface Scored {
  row: SignalRow; right: boolean; before: ReturnType<typeof lastBefore>; beforeObs: ReturnType<typeof lastBefore>;
  byDelay: Record<string, { taker: ReturnType<typeof available>; either: ReturnType<typeof available> }>;
  buckets: Record<string, number>; timing: Record<string, number>;
}

function scoreMargin(marginF: number) {
  const { rows, skipped } = signals(dir, marginF);
  const scored: Scored[] = [];
  let noTape = 0, notBinary = 0;
  for (const row of rows) {
    if (row.result !== "yes" && row.result !== "no") { notBinary++; continue; }
    const trades = loadTape(row.ticker);
    if (!trades) { noTape++; continue; }
    const right = row.result === row.sig.side;
    const byDelay: Scored["byDelay"] = {};
    for (const d of ENTRY_DELAYS_MS) {
      byDelay[String(d)] = {
        taker: available(trades, row.sig.side, row.sig.signalMs, d, row.closeMs, right, true),
        either: available(trades, row.sig.side, row.sig.signalMs, d, row.closeMs, right, false),
      };
    }
    const buckets: Record<string, number> = { "under 50c": 0, "50-80c": 0, "80-90c": 0, "90-95c": 0 };
    const timing: Record<string, number> = { "5-15 min": 0, "15-60 min": 0, "1-3 h": 0, "over 3 h": 0 };
    for (const t of trades) {
      if (t.ts < row.sig.signalMs + PRIMARY_DELAY_MS || t.ts >= row.closeMs || t.takerSide !== row.sig.side) continue;
      const p = row.sig.side === "yes" ? t.yes : 1 - t.yes;
      if (!(p < CEILING - 1e-9)) continue;
      buckets[p < 0.5 ? "under 50c" : p < 0.8 ? "50-80c" : p < 0.9 ? "80-90c" : "90-95c"]! += t.count;
      const min = (t.ts - row.sig.signalMs) / 60_000;
      timing[min < 15 ? "5-15 min" : min < 60 ? "15-60 min" : min < 180 ? "1-3 h" : "over 3 h"]! += t.count;
    }
    scored.push({ row, right, before: lastBefore(trades, row.sig.side, row.sig.signalMs), beforeObs: lastBefore(trades, row.sig.side, row.sig.obsMs), byDelay, buckets, timing });
  }
  const cityDays = new Set(scored.map((s) => s.row.event)).size;
  const wrong = scored.filter((s) => !s.right);
  const table = ENTRY_DELAYS_MS.map((d) => {
    const pick = (kind: "taker" | "either") => {
      const xs = scored.map((s) => s.byDelay[String(d)]![kind]);
      const contracts = xs.reduce((a, x) => a + x.contracts, 0);
      const cost = xs.reduce((a, x) => a + x.cost, 0);
      const profit = xs.reduce((a, x) => a + x.profit, 0);
      const profitRightOnly = scored.filter((s) => s.right).reduce((a, s) => a + s.byDelay[String(d)]![kind].profit, 0);
      const withTrades = xs.filter((x) => x.contracts > 0).length;
      const byDate = dates.map((date) => scored.filter((s) => s.row.date === date).reduce((a, s) => a + s.byDelay[String(d)]![kind].profit, 0));
      const lingering = scored.map((s) => s.byDelay[String(d)]![kind]).filter((x) => x.lastMs !== null);
      const lingerMin = scored.filter((s) => s.byDelay[String(d)]![kind].lastMs !== null).map((s) => (s.byDelay[String(d)]![kind].lastMs! - s.row.sig.signalMs) / 60_000);
      return {
        marketsWithTrades: withTrades, trades: xs.reduce((a, x) => a + x.trades, 0), contracts: r2(contracts), cost: r2(cost), profit: r2(profit),
        profitWhereRight: r2(profitRightOnly), lossWhereWrong: r2(profit - profitRightOnly),
        meanPrice: contracts ? r4(cost / contracts) : null, profitPerContract: contracts ? r4(profit / contracts) : null,
        contractsPerDate: r2(contracts / dates.length), t: r2(tStat(byDate)), datesPositive: byDate.filter((x) => x > 0).length, datesNegative: byDate.filter((x) => x < 0).length,
        medianMinutesToLastSuchTrade: lingering.length ? r2(quantile(lingerMin, 0.5)!) : null, byDate: byDate.map(r2),
      };
    };
    return { delayMin: d / 60_000, taker: pick("taker"), either: pick("either") };
  });
  const primary = table.find((t) => t.delayMin === PRIMARY_DELAY_MS / 60_000)!;
  const v = verdict({ cityDays, signalMarkets: scored.length, disagreements: wrong.length, profitByDate: primary.taker.byDate, contracts: primary.taker.contracts });
  const sum = (key: "buckets" | "timing") => { const o: Record<string, number> = {}; for (const s of scored) for (const [k, n] of Object.entries(s[key])) o[k] = r2((o[k] ?? 0) + n); return o; };
  const befores = scored.filter((s) => s.before).map((s) => s.before!.price);
  // Post hoc description, not in the pre-declared rules: the last trade before the time stamped in the deciding report itself.
  const beforeObs = scored.filter((s) => s.beforeObs).map((s) => s.beforeObs!.price);
  const bySeries: Record<string, { signalMarkets: number; wrong: number; contracts: number; profit: number }> = {};
  for (const s of scored) {
    const b = (bySeries[s.row.series] ??= { signalMarkets: 0, wrong: 0, contracts: 0, profit: 0 });
    const a = s.byDelay[String(PRIMARY_DELAY_MS)]!.taker;
    b.signalMarkets++; if (!s.right) b.wrong++; b.contracts = r2(b.contracts + a.contracts); b.profit = r2(b.profit + a.profit);
  }
  const top = [...scored].sort((x, y) => Math.abs(y.byDelay[String(PRIMARY_DELAY_MS)]!.taker.profit) - Math.abs(x.byDelay[String(PRIMARY_DELAY_MS)]!.taker.profit)).slice(0, 25).map((s) => {
    const a = s.byDelay[String(PRIMARY_DELAY_MS)]!.taker;
    return {
      ticker: s.row.ticker, side: s.row.sig.side, obs: iso(s.row.sig.obsMs), obsLowF: s.row.sig.lowF, settledValue: s.row.value, result: s.row.result, right: s.right,
      lastBefore: s.before ? r4(s.before.price) : null, contracts: r2(a.contracts), meanPrice: a.contracts ? r4(a.cost / a.contracts) : null, profit: r2(a.profit), first: iso(a.firstMs), last: iso(a.lastMs),
    };
  });
  return {
    marginF, signalMarkets: scored.length, cityDays, notBinary, noTape, skipped,
    disagreements: wrong.length, disagreementRate: scored.length ? r4(wrong.length / scored.length) : null,
    wrong: wrong.map((s) => ({ ticker: s.row.ticker, side: s.row.sig.side, obs: iso(s.row.sig.obsMs), obsLowF: s.row.sig.lowF, settledValue: s.row.value, result: s.row.result })),
    lastTradeBeforeSignal: {
      markets: befores.length, median: quantile(befores, 0.5), p10: quantile(befores, 0.1), p25: quantile(befores, 0.25),
      below95: befores.filter((p) => p < CEILING - 1e-9).length, below80: befores.filter((p) => p < 0.8).length,
    },
    lastTradeBeforeObservationTime: {
      markets: beforeObs.length, median: quantile(beforeObs, 0.5), p10: quantile(beforeObs, 0.1), p25: quantile(beforeObs, 0.25),
      below95: beforeObs.filter((p) => p < CEILING - 1e-9).length, below80: beforeObs.filter((p) => p < 0.8).length,
    },
    table, priceBucketsAtPrimaryDelay: sum("buckets"), timingAtPrimaryDelay: sum("timing"), bySeries, top, verdict: v,
  };
}

/** How the highest routine or special observation of the day compares with the settled value. */
function observedVersusSettled() {
  const { events } = signals(dir, 0);
  const diffs: Record<string, number> = {};
  const below: { event: string; observedMax: number; settled: number }[] = [];
  let n = 0;
  const obsCache = new Map<string, ReturnType<typeof loadObs>>();
  for (const e of events) {
    const station = stationOf(e.markets[0]?.rules ?? "");
    const value = Number(e.markets[0]?.value);
    if (!station || !Number.isFinite(value) || e.markets[0]?.result === "scalar") continue;
    if (!obsCache.has(station)) obsCache.set(station, loadObs(dir, station));
    const so = obsCache.get(station);
    if (!so) continue;
    const inDay = so.obs.filter((o) => insideDay(o.ts, e.date, LST_OFFSET_HOURS[station]!));
    if (!inDay.length) continue;
    const max = Math.max(...inDay.map((o) => o.lowF));
    const d = value - max;
    n++;
    const key = d <= -2 ? "settled 2F or more below" : d === -1 ? "settled 1F below" : d === 0 ? "equal" : d === 1 ? "settled 1F above" : d === 2 ? "settled 2F above" : "settled 3F or more above";
    diffs[key] = (diffs[key] ?? 0) + 1;
    if (d < 0) below.push({ event: e.event, observedMax: max, settled: value });
  }
  return { cityDays: n, diffs, settledBelowObserved: below };
}

const { obsStats } = signals(dir, 0);
const result = {
  scored: new Date().toISOString(), sample: { first: SAMPLE_FIRST, last: SAMPLE_LAST, dates: dates.length },
  observations: obsStats, observedVersusSettled: observedVersusSettled(),
  primary: scoreMargin(MARGIN_F), secondary: SECONDARY_MARGINS_F.map((m) => scoreMargin(m)),
};
fs.writeFileSync(path.join(dir, "score.json"), JSON.stringify(result, null, 1));

const show = (m: ReturnType<typeof scoreMargin>, label: string) => {
  console.log(`\n== margin ${m.marginF}F (${label}) ==`);
  console.log(`signal markets ${m.signalMarkets} | city-days ${m.cityDays} | not binary ${m.notBinary} | no tape ${m.noTape} | disagreements ${m.disagreements} (${m.disagreementRate})`);
  console.log("last trade before signal:", JSON.stringify(m.lastTradeBeforeSignal));
  console.log("last trade before the observation time (post hoc):", JSON.stringify(m.lastTradeBeforeObservationTime));
  for (const t of m.table) for (const kind of ["taker", "either"] as const) {
    const { byDate: _b, ...x } = t[kind];
    console.log(`delay ${t.delayMin} min, ${kind}:`, JSON.stringify(x));
  }
  console.log("price buckets (contracts, primary delay, taker):", JSON.stringify(m.priceBucketsAtPrimaryDelay));
  console.log("timing (contracts, primary delay, taker):", JSON.stringify(m.timingAtPrimaryDelay));
  console.log("verdict:", JSON.stringify(m.verdict));
};
console.log("observed max versus settled:", JSON.stringify({ cityDays: result.observedVersusSettled.cityDays, diffs: result.observedVersusSettled.diffs, below: result.observedVersusSettled.settledBelowObserved.length }));
show(result.primary, "primary");
for (const s of result.secondary) show(s, "secondary");
console.log("\nwrong at primary margin:"); for (const w of result.primary.wrong) console.log(" ", JSON.stringify(w));
console.log("\nlargest markets by |profit| at primary margin and delay:"); for (const t of result.primary.top) console.log(" ", JSON.stringify(t));
console.log("\nby series:"); for (const [k, v] of Object.entries(result.primary.bySeries)) console.log(" ", k, JSON.stringify(v));
