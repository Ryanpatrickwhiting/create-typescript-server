// Test L3 scoring: the hypothetical newcomer on the recorded books.
// Usage: node --import tsx scripts/lip/forward.ts <books dir> <work dir> [--smoke] [--sample N]
//   <books dir>  the recorder's output (data/lip-books), read only
//   <work dir>   where tapes and market results are cached and score-forward.json is written
//   --smoke      print coverage counts only, no results (to check the pipeline before the test is due)
//   --sample N   score the N markets with the lowest SHA-1 at each refresh (default 400, Test L3 as declared;
//                1600 is the labelled extension L3x, on which the portfolio test L5 is scored)
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MAX_INTERVAL_MS, MIN_DAYS, MIN_EVENTS, MIN_T, MIN_YIELD_PER_DAY, clusteredT, fillResult, payable, simulate, type Print, type Snap } from "../../src/lip/forward.js";
import { MAKER_FEE, referencePrice } from "../../src/lip/rules.js";
const FAR_DAYS = 30; // Test R4's forward version: quiet and more than this many days to the archived expected expiration
import { ensureDir, get, getMarkets, readJson, requests, writeJson, type Market } from "./lib.js";

const [booksDir, workDir] = process.argv.slice(2);
const smoke = process.argv.includes("--smoke");
if (!booksDir || !workDir) throw new Error("usage: forward.ts <books dir> <work dir> [--smoke]");
ensureDir(workDir);
ensureDir(join(workDir, "tapes"));
const DAY = 86_400_000;
const sampleArg = process.argv.indexOf("--sample");
const SAMPLE = sampleArg > 0 ? Number(process.argv[sampleArg + 1]) : 400;
const PORTFOLIO = 10_000; // Test L5: dollars of resting collateral
const sha = (x: string) => createHash("sha1").update(x).digest("hex");

interface PoolRec { e: string; s: string; d: number; g: number; f: number; p: [number, number, number][] }
type Detail = [status: string, vol24: number, structure: string, expected: string, close: string];
interface RawSnap { t: number; y: [number, number][]; n: [number, number][]; dy: number; dn: number; pool: PoolRec | undefined; detail: Detail | undefined }

// 1. Read the recording in time order. Each snapshot keeps the pool and market details in force when it was taken.
const raw = new Map<string, RawSnap[]>();
const meta = new Map<string, { event: string; series: string; periods: Map<string, [number, number, number]>; structures: Set<string> }>();
let pools: Record<string, PoolRec> = {};
let details: Record<string, Detail> = {};
const times: number[] = [];
for (const f of readdirSync(booksDir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()) {
  for (const line of readFileSync(join(booksDir, f), "utf8").split("\n")) {
    if (!line) continue;
    let rec: { k: string; t?: number; t1?: number; pools?: Record<string, PoolRec>; m?: Record<string, Detail>; books?: Record<string, { y: [number, number][]; n: [number, number][]; dy: number; dn: number }> };
    try {
      rec = JSON.parse(line);
    } catch {
      continue; // a line cut short by a crash
    }
    if (rec.k === "pools" && rec.pools) {
      // Only the SAMPLE markets with the lowest SHA-1 among those the recorder holds at this refresh.
      const keep = new Set(Object.keys(rec.pools).sort((a, b) => sha(a).localeCompare(sha(b))).slice(0, SAMPLE));
      pools = Object.fromEntries(Object.entries(rec.pools).filter(([t]) => keep.has(t)));
      for (const [t, p] of Object.entries(pools)) {
        const m = meta.get(t) ?? { event: p.e, series: p.s, periods: new Map(), structures: new Set<string>() };
        for (const per of p.p ?? []) m.periods.set(per.join("-"), per);
        meta.set(t, m);
      }
    } else if (rec.k === "details" && rec.m) {
      details = rec.m;
      for (const [t, d] of Object.entries(details)) meta.get(t)?.structures.add(d[2]);
    } else if (rec.k === "snap" && rec.books && rec.t1) {
      times.push(rec.t1);
      for (const [t, b] of Object.entries(rec.books)) if (pools[t]) raw.set(t, [...(raw.get(t) ?? []), { t: rec.t1, y: b.y, n: b.n, dy: b.dy, dn: b.dn, pool: pools[t], detail: details[t] }]);
    }
  }
}
times.sort((a, b) => a - b);
let covered = 0;
for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] <= MAX_INTERVAL_MS) covered += times[i] - times[i - 1];
const recordedDays = covered / DAY;
const all = [...raw.keys()].sort();
// Only markets on the plain 1-cent grid: the recorder stores whole cents.
const tickers = all.filter((t) => {
  const s = meta.get(t)?.structures;
  return s && s.size === 1 && s.has("linear_cent");
});
console.log(`recording ${new Date(times[0]).toISOString()} to ${new Date(times[times.length - 1]).toISOString()}, ${recordedDays.toFixed(2)} days covered; ${all.length} markets recorded, ${tickers.length} on the 1-cent grid`);

// 2. Tapes over each market's recorded span (cached), results and series fee types.
type Row = [number, number, number, 0 | 1];
for (const t of tickers) {
  const file = join(workDir, "tapes", `${t}.json`);
  const snaps = raw.get(t)!;
  const to = snaps[snaps.length - 1].t;
  if (existsSync(file) && readJson<{ to: number }>(file).to >= to) continue;
  const rows: Row[] = [];
  const seen = new Set<string>();
  let cursor = "";
  let complete = false;
  for (let page = 0; page < 2000; page++) {
    const j = await get<{ trades?: { trade_id: string; created_time: string; yes_price_dollars: string; count_fp: string; taker_side: string }[]; cursor?: string }>(
      `/markets/trades?ticker=${encodeURIComponent(t)}&limit=1000&min_ts=${Math.floor(snaps[0].t / 1000)}&max_ts=${Math.ceil(to / 1000)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    for (const tr of j.trades ?? []) {
      if (seen.has(tr.trade_id)) continue;
      seen.add(tr.trade_id);
      rows.push([Date.parse(tr.created_time), Number(tr.yes_price_dollars), Number(tr.count_fp), tr.taker_side === "yes" ? 1 : 0]);
    }
    cursor = j.cursor ?? "";
    if (!cursor || (j.trades ?? []).length === 0) {
      complete = true;
      break;
    }
  }
  if (!complete) throw new Error(`tape of ${t} did not finish paging`);
  writeJson(file, { from: snaps[0].t, to, rows });
}
const markets: Map<string, Market> = await getMarkets(tickers);
const seriesFile = join(workDir, "series.json");
const series: Record<string, { fee_type: string }> = existsSync(seriesFile) ? readJson(seriesFile) : {};
for (const s of new Set(tickers.map((t) => meta.get(t)!.series))) {
  if (series[s]) continue;
  series[s] = { fee_type: (await get<{ series: { fee_type: string } }>(`/series/${encodeURIComponent(s)}`)).series.fee_type };
}
writeJson(seriesFile, series);
console.log(`tapes and results ready; requests ${requests}`);

// 3. Simulate each market.
interface DayRow { ticker: string; event: string; day: number; reward: number; fills: number; filled: number; collateral: number; vol24: number | null; highRef: boolean; daysToExpiry: number | null; startYield: number | null; startCollateral: number }
function run(capThrough: boolean): DayRow[] {
  const out: DayRow[] = [];
  for (const t of tickers) {
    const m = markets.get(t);
    const info = meta.get(t)!;
    if (!m) continue;
    const rs = raw.get(t)!.sort((a, b) => a.t - b.t);
    const snaps: Snap[] = rs.map((r) => {
      const running = (r.pool?.p ?? []).some(([a, z]) => a <= r.t && r.t < z);
      const open = r.detail ? r.detail[0] === "active" : false;
      return {
        t: r.t,
        yes: r.y.map(([cents, size]) => ({ cents, size })),
        no: r.n.map(([cents, size]) => ({ cents, size })),
        depthYes: r.dy,
        depthNo: r.dn,
        pool: r.pool && running && open ? { target: r.pool.g, discount: r.pool.f } : null,
      };
    });
    const prints: Print[] = readJson<{ rows: Row[] }>(join(workDir, "tapes", `${t}.json`))
      .rows.map(([ms, yes, count, takerYes]) => ({ t: ms, cents: Math.round(yes * 100), count, taker: takerYes ? ("yes" as const) : ("no" as const) }))
      .sort((a, b) => a.t - b.t);
    const sim = simulate(snaps, prints, capThrough);
    const end = snaps[snaps.length - 1];
    const settledValue = (m as unknown as { settlement_value_dollars?: string }).settlement_value_dollars;
    const bestYes = end.yes[0]?.cents;
    const bestNo = end.no[0]?.cents;
    const value =
      m.result === "yes" ? 1 : m.result === "no" ? 0 : settledValue !== undefined && settledValue !== "" && Number.isFinite(Number(settledValue)) ? Number(settledValue) : bestYes !== undefined && bestNo !== undefined ? (bestYes + 100 - bestNo) / 200 : Number(m.last_price_dollars);
    const fee = (series[info.series]?.fee_type ?? "").includes("maker_fees") ? MAKER_FEE : 0;
    const days = new Map<number, DayRow>();
    const row = (d: number) => {
      let r = days.get(d);
      if (!r) {
        r = { ticker: t, event: info.event, day: d, reward: 0, fills: 0, filled: 0, collateral: 0, vol24: null, highRef: false, daysToExpiry: null, startYield: null, startCollateral: 0 };
        days.set(d, r);
      }
      return r;
    };
    // Rewards: each interval's score earns from every program for the part of the interval inside its period.
    const perPeriod = new Map<string, { accrued: number; byDay: Map<number, number> }>();
    for (const iv of sim.intervals) {
      const d = Math.floor(iv.from / DAY);
      const r0 = row(d);
      if (r0.startYield === null) {
        // What the day's first interval implies per day: used to choose markets before the day's outcome is known.
        const perDay = [...info.periods.values()].filter(([a, z]) => a <= iv.from && iv.from < z).reduce((x, [a, z, reward]) => x + (reward * DAY) / (z - a), 0);
        r0.startCollateral = iv.resting;
        r0.startYield = iv.resting > 0 ? (perDay * iv.score) / iv.resting : 0;
      }
      r0.collateral += (iv.resting * (iv.to - iv.from)) / DAY;
      for (const [key, [a, z, reward]] of info.periods) {
        const overlap = Math.min(iv.to, z) - Math.max(iv.from, a);
        if (overlap <= 0) continue;
        const e = perPeriod.get(key) ?? { accrued: 0, byDay: new Map<number, number>() };
        const amount = (reward * iv.score * overlap) / (z - a);
        e.accrued += amount;
        e.byDay.set(d, (e.byDay.get(d) ?? 0) + amount);
        perPeriod.set(key, e);
      }
    }
    for (const e of perPeriod.values()) {
      const pay = payable(e.accrued);
      if (pay <= 0) continue;
      for (const [d, amount] of e.byDay) row(d).reward += (amount * pay) / e.accrued;
    }
    for (const f of sim.fills) {
      const d = Math.floor(f.t / DAY);
      const r = row(d);
      r.fills += fillResult(f, value, fee);
      r.filled += f.count;
      // Inventory cost counts as collateral from the fill to the end of the recording, day by day.
      const cost = (f.count * f.cents) / 100;
      for (let x = d; x * DAY < end.t; x++) row(x).collateral += (cost * (Math.min(end.t, (x + 1) * DAY) - Math.max(f.t, x * DAY))) / DAY;
    }
    for (const r of days.values()) {
      const firstOfDay = rs.find((s) => Math.floor(s.t / DAY) === r.day);
      if (firstOfDay) {
        const target = firstOfDay.pool?.g ?? 1000;
        const refYes = referencePrice(firstOfDay.y.map(([cents, size]) => ({ cents, size })), target);
        const refNo = referencePrice(firstOfDay.n.map(([cents, size]) => ({ cents, size })), target);
        r.highRef = (refYes ?? 0) >= 85 || (refNo ?? 0) >= 85;
        r.vol24 = firstOfDay.detail ? firstOfDay.detail[1] : null;
        const exp = firstOfDay.detail ? Date.parse(firstOfDay.detail[3]) : NaN;
        r.daysToExpiry = Number.isFinite(exp) ? (exp - firstOfDay.t) / DAY : null;
      }
      out.push(r);
    }
  }
  return out;
}

const summarize = (label: string, rows: DayRow[]) => {
  const eventDays = new Map<string, { cluster: string; x: number }>();
  let reward = 0;
  let fills = 0;
  let collateral = 0;
  for (const r of rows) {
    const key = `${r.event}|${r.day}`;
    const e = eventDays.get(key) ?? { cluster: r.event, x: 0 };
    e.x += r.reward + r.fills;
    eventDays.set(key, e);
    reward += r.reward;
    fills += r.fills;
    collateral += r.collateral;
  }
  const c = clusteredT([...eventDays.values()]);
  const total = reward + fills;
  const yieldPerDay = collateral > 0 ? total / collateral : 0;
  const pass = recordedDays >= MIN_DAYS && c.clusters >= MIN_EVENTS && c.mean > 0 && c.t >= MIN_T && yieldPerDay >= MIN_YIELD_PER_DAY;
  return { label, marketDays: rows.length, eventDays: eventDays.size, events: c.clusters, reward, fills, total, collateralDays: collateral, yieldPerDay, meanPerEventDay: c.mean, t: c.t, pass };
};

const primaryRows = run(false);
if (smoke) {
  console.log(`smoke: ${primaryRows.length} market-days simulated in ${new Set(primaryRows.map((r) => r.event)).size} events; results withheld until the test is due (${MIN_DAYS} days of coverage)`);
} else {
  const cappedRows = run(true);
  const lines = [
    summarize("pre-declared rule (trade-through fills completely)", primaryRows),
    summarize("secondary: trade-through capped at the print", cappedRows),
    summarize("24-hour volume 0 at the day's first snapshot", primaryRows.filter((r) => r.vol24 === 0)),
    summarize("24-hour volume 1 to 1,000", primaryRows.filter((r) => r.vol24 !== null && r.vol24 > 0 && r.vol24 <= 1000)),
    summarize("24-hour volume above 1,000", primaryRows.filter((r) => r.vol24 !== null && r.vol24 > 1000)),
    summarize("R4 forward: volume 0 and over 30 days to expiry", primaryRows.filter((r) => r.vol24 === 0 && r.daysToExpiry !== null && r.daysToExpiry > FAR_DAYS)),
    summarize("first interval implies 1% a day or more", primaryRows.filter((r) => r.startYield !== null && r.startYield >= 0.01)),
    summarize("a reference price of 85c or more", primaryRows.filter((r) => r.highRef)),
    summarize("no reference price of 85c or more", primaryRows.filter((r) => !r.highRef)),
  ];
  for (const l of lines)
    console.log(`${l.label.padEnd(52)} event-days ${l.eventDays} events ${l.events} reward $${l.reward.toFixed(2)} fills $${l.fills.toFixed(2)} total $${l.total.toFixed(2)} yield/day ${(100 * l.yieldPerDay).toFixed(3)}% mean/event-day $${l.meanPerEventDay.toFixed(3)} t ${l.t.toFixed(2)} ${l.pass ? "PASS" : "fail"}`);
  // Test L5: each UTC day, the quiet far-dated markets with the highest implied yield at their first interval, taken
  // in that order while they fit in PORTFOLIO dollars of collateral, and held for the day.
  const byDay = new Map<number, DayRow[]>();
  for (const r of primaryRows) if (r.vol24 === 0 && r.daysToExpiry !== null && r.daysToExpiry > FAR_DAYS && r.startYield !== null && r.startYield > 0) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
  const portfolio = [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([day, rs]) => {
    let used = 0;
    const picked: DayRow[] = [];
    for (const r of rs.sort((a, b) => (b.startYield as number) - (a.startYield as number))) {
      if (used + r.startCollateral > PORTFOLIO) continue;
      used += r.startCollateral;
      picked.push(r);
    }
    return { day: new Date(day * DAY).toISOString().slice(0, 10), markets: picked.length, collateral: used, implied: picked.reduce((x, r) => x + (r.startYield as number) * r.startCollateral, 0), reward: picked.reduce((x, r) => x + r.reward, 0), fills: picked.reduce((x, r) => x + r.fills, 0) };
  });
  const total = portfolio.reduce((x, d) => x + d.reward + d.fills, 0);
  const positive = portfolio.filter((d) => d.reward + d.fills > 0).length;
  const l5 = { days: portfolio.length, total, positive, meanPerDay: portfolio.length ? total / portfolio.length : 0, pass: recordedDays >= MIN_DAYS && portfolio.length >= 5 && total > 0 && positive >= 0.8 * portfolio.length && total / Math.max(1, portfolio.length) >= 0.005 * PORTFOLIO };
  console.log(`Test L5 portfolio (sample ${SAMPLE}): ${JSON.stringify(l5)}`);
  for (const d of portfolio) console.log(`  ${d.day} markets ${d.markets} collateral $${d.collateral.toFixed(0)} implied at start $${d.implied.toFixed(2)} reward $${d.reward.toFixed(2)} fills $${d.fills.toFixed(2)}`);
  writeJson(join(workDir, `score-forward-${SAMPLE}.json`), { recordedDays, sample: SAMPLE, lines, l5, portfolio, rows: primaryRows });
}
