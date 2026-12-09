// Test L3 scoring: the hypothetical newcomer on the recorded books.
// Usage: node --import tsx scripts/lip/forward.ts <books dir> <work dir> [--smoke]
//   <books dir>  the recorder's output (data/lip-books), read only
//   <work dir>   where tapes and market details are cached and score-forward.json is written
//   --smoke      print coverage counts only, no results (for checking the pipeline before the test is due)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INVENTORY_CAP, MIN_DAYS, MIN_EVENTS, MIN_T, MIN_YIELD_PER_DAY, fillResult, payable, simulate, type Print, type Snap } from "../../src/lip/forward.js";
import { MAKER_FEE, tStat } from "../../src/lip/rules.js";
import { ensureDir, get, getMarkets, readJson, requests, writeJson, type Market } from "./lib.js";

const [booksDir, workDir] = process.argv.slice(2);
const smoke = process.argv.includes("--smoke");
if (!booksDir || !workDir) throw new Error("usage: forward.ts <books dir> <work dir> [--smoke]");
ensureDir(workDir);
ensureDir(join(workDir, "tapes"));
const DAY = 86_400_000;

interface PoolRec { e: string; s: string; d: number; g: number; f: number; p: [number, number, number][] }
interface PoolsLine { k: "pools"; t: number; pools: Record<string, PoolRec> }
interface SnapLine { k: "snap"; t0: number; t1: number; books: Record<string, { y: [number, number][]; n: [number, number][]; dy: number; dn: number }> }

// 1. Read the recording in time order.
const snapsBy = new Map<string, Snap[]>();
const meta = new Map<string, { event: string; series: string; periods: Map<string, [number, number, number]> }>();
let pools: Record<string, PoolRec> = {};
let first = Infinity;
let last = -Infinity;
for (const f of readdirSync(booksDir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()) {
  for (const line of readFileSync(join(booksDir, f), "utf8").split("\n")) {
    if (!line) continue;
    let rec: PoolsLine | SnapLine;
    try {
      rec = JSON.parse(line);
    } catch {
      continue; // a line cut short by a crash
    }
    if (rec.k === "pools") {
      pools = rec.pools;
      for (const [t, p] of Object.entries(pools)) {
        const m = meta.get(t) ?? { event: p.e, series: p.s, periods: new Map() };
        for (const per of p.p ?? []) m.periods.set(`${per[0]}-${per[1]}-${per[2]}`, per);
        meta.set(t, m);
      }
    } else if (rec.k === "snap") {
      first = Math.min(first, rec.t1);
      last = Math.max(last, rec.t1);
      for (const [t, b] of Object.entries(rec.books)) {
        const p = pools[t];
        // Programs running at this instant, from the stored periods.
        const running = (p?.p ?? []).filter(([a, z]) => a <= rec.t1 && rec.t1 < z);
        const perDay = running.reduce((s, [a, z, r]) => s + r / ((z - a) / DAY), 0);
        const snap: Snap = {
          t: rec.t1,
          yes: b.y.map(([cents, size]) => ({ cents, size })),
          no: b.n.map(([cents, size]) => ({ cents, size })),
          depthYes: b.dy,
          depthNo: b.dn,
          pool: p && perDay > 0 ? { perDay, target: p.g, discount: p.f } : null,
        };
        snapsBy.set(t, [...(snapsBy.get(t) ?? []), snap]);
      }
    }
  }
}
const tickers = [...snapsBy.keys()].sort();
const recordedDays = (last - first) / DAY;
console.log(`recording ${new Date(first).toISOString()} to ${new Date(last).toISOString()} (${recordedDays.toFixed(2)} days), ${tickers.length} markets`);

// 2. Tapes over each market's recorded span (cached), and market details for settlement and marks.
type Row = [number, number, number, 0 | 1];
for (const t of tickers) {
  const file = join(workDir, "tapes", `${t}.json`);
  const snaps = snapsBy.get(t)!;
  const to = snaps[snaps.length - 1].t;
  if (existsSync(file) && readJson<{ to: number }>(file).to >= to) continue;
  const rows: Row[] = [];
  const seen = new Set<string>();
  let cursor = "";
  for (let page = 0; page < 500; page++) {
    const j = await get<{ trades?: { trade_id: string; created_time: string; yes_price_dollars: string; count_fp: string; taker_side: string }[]; cursor?: string }>(
      `/markets/trades?ticker=${encodeURIComponent(t)}&limit=1000&min_ts=${Math.floor(snaps[0].t / 1000)}&max_ts=${Math.ceil(to / 1000)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    for (const tr of j.trades ?? []) {
      if (seen.has(tr.trade_id)) continue;
      seen.add(tr.trade_id);
      rows.push([Date.parse(tr.created_time), Number(tr.yes_price_dollars), Number(tr.count_fp), tr.taker_side === "yes" ? 1 : 0]);
    }
    cursor = j.cursor ?? "";
    if (!cursor || (j.trades ?? []).length === 0) break;
  }
  writeJson(file, { to, rows });
}
const markets: Map<string, Market> = await getMarkets(tickers);
const seriesFile = join(workDir, "series.json");
const series: Record<string, { fee_type: string }> = existsSync(seriesFile) ? readJson(seriesFile) : {};
for (const s of new Set([...meta.values()].map((m) => m.series))) {
  if (series[s]) continue;
  try {
    series[s] = { fee_type: (await get<{ series: { fee_type: string } }>(`/series/${encodeURIComponent(s)}`)).series.fee_type };
  } catch {
    series[s] = { fee_type: "" };
  }
}
writeJson(seriesFile, series);
console.log(`tapes and details ready; requests ${requests}`);

// 3. Simulate each market under the pre-declared fill rule and the capped secondary.
interface DayRow { ticker: string; event: string; day: number; reward: number; fills: number; filled: number; collateral: number; vol24: number | null; highRef: boolean }
function run(capThrough: boolean): DayRow[] {
  const out: DayRow[] = [];
  for (const t of tickers) {
    const m = markets.get(t);
    const info = meta.get(t);
    if (!m || !info) continue;
    const snaps = snapsBy.get(t)!.sort((a, b) => a.t - b.t);
    const prints: Print[] = readJson<{ rows: Row[] }>(join(workDir, "tapes", `${t}.json`))
      .rows.map(([ms, yes, count, takerYes]) => ({ t: ms, cents: Math.round(yes * 100), count, taker: takerYes ? ("yes" as const) : ("no" as const) }))
      .sort((a, b) => a.t - b.t);
    const sim = simulate(snaps, prints, capThrough);
    const lastSnap = snaps[snaps.length - 1];
    const bestYes = lastSnap.yes[0]?.cents;
    const bestNo = lastSnap.no[0]?.cents;
    const settled = m.result === "yes" || m.result === "no";
    const value = settled ? (m.result === "yes" ? 1 : 0) : bestYes !== undefined && bestNo !== undefined ? (bestYes + 100 - bestNo) / 200 : Number(m.last_price_dollars);
    const fee = (series[info.series]?.fee_type ?? "").includes("maker_fees") ? MAKER_FEE : 0;
    const days = new Map<number, DayRow>();
    const row = (ms: number) => {
      const d = Math.floor(ms / DAY);
      let r = days.get(d);
      if (!r) {
        r = { ticker: t, event: info.event, day: d, reward: 0, fills: 0, filled: 0, collateral: 0, vol24: null, highRef: false };
        days.set(d, r);
      }
      return r;
    };
    // Rewards: each interval's score is paid from every program running at its start; a program pays only if the
    // newcomer's amount for the whole period would reach $1.00.
    const perPeriod = new Map<string, { accrued: number; covered: number; byDay: Map<number, number> }>();
    for (const iv of sim.intervals) {
      const r = row(iv.from);
      r.collateral += (iv.resting * (iv.to - iv.from)) / DAY;
      for (const [key, [a, z, reward]] of info.periods) {
        if (!(a <= iv.from && iv.from < z)) continue;
        const e = perPeriod.get(key) ?? { accrued: 0, covered: 0, byDay: new Map() };
        const amount = (reward * iv.score * (iv.to - iv.from)) / (z - a);
        e.accrued += amount;
        e.covered += (iv.to - iv.from) / (z - a);
        e.byDay.set(r.day, (e.byDay.get(r.day) ?? 0) + amount);
        perPeriod.set(key, e);
      }
    }
    for (const e of perPeriod.values()) {
      if (payable([e]) <= 0) continue;
      for (const [d, amount] of e.byDay) days.get(d)!.reward += amount;
    }
    let held = 0;
    for (const f of sim.fills) {
      const r = row(f.t);
      r.fills += fillResult(f, value, fee);
      r.filled += f.count;
      held += (f.count * f.cents) / 100;
    }
    for (const r of days.values()) {
      const firstOfDay = snaps.find((s) => Math.floor(s.t / DAY) === r.day);
      r.highRef = !!firstOfDay && ((firstOfDay.yes[0]?.cents ?? 0) >= 85 || (firstOfDay.no[0]?.cents ?? 0) >= 85);
      // Inventory cost is carried as collateral from the fill onwards; charged in full to each later day (an upper bound).
      r.collateral += held > 0 ? Math.min(held, (INVENTORY_CAP * 2 * 99) / 100) : 0;
      out.push(r);
    }
  }
  return out;
}

const summarize = (label: string, rows: DayRow[]) => {
  const ev = new Map<string, number>();
  let reward = 0;
  let fills = 0;
  let collateral = 0;
  for (const r of rows) {
    ev.set(r.event, (ev.get(r.event) ?? 0) + r.reward + r.fills);
    reward += r.reward;
    fills += r.fills;
    collateral += r.collateral;
  }
  const days = new Set(rows.map((r) => r.day)).size;
  const total = reward + fills;
  const yieldPerDay = collateral > 0 ? total / collateral : 0;
  const t = tStat([...ev.values()]);
  const pass = recordedDays >= MIN_DAYS && ev.size >= MIN_EVENTS && total > 0 && t >= MIN_T && yieldPerDay >= MIN_YIELD_PER_DAY;
  return { label, marketDays: rows.length, events: ev.size, days, reward, fills, total, collateralDays: collateral, yieldPerDay, t, pass };
};

const primaryRows = run(false);
if (smoke) {
  console.log(`smoke: ${primaryRows.length} market-days simulated, ${new Set(primaryRows.map((r) => r.event)).size} events; results withheld until the test is due`);
} else {
  const cappedRows = run(true);
  const lines = [
    summarize("pre-declared rule (trade-through fills completely)", primaryRows),
    summarize("secondary: trade-through capped at the print", cappedRows),
    summarize("high reference price (85c or more) at day start", primaryRows.filter((r) => r.highRef)),
    summarize("no high reference price", primaryRows.filter((r) => !r.highRef)),
  ];
  for (const l of lines)
    console.log(`${l.label.padEnd(52)} market-days ${l.marketDays} events ${l.events} reward $${l.reward.toFixed(2)} fills $${l.fills.toFixed(2)} total $${l.total.toFixed(2)} yield/day ${(100 * l.yieldPerDay).toFixed(3)}% t ${l.t.toFixed(2)} ${l.pass ? "PASS" : "fail"}`);
  writeJson(join(workDir, "score-forward.json"), { first, last, recordedDays, lines, rows: primaryRows });
}
