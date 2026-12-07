/**
 * Fetch and score the "follow the large bet" study. The rule lives in src/informed/flow.ts and was committed before
 * this was first run. Read-only: Kalshi's public series list, settled events, and anonymous trade tapes.
 *
 *   npx tsx scripts/informed-flow/study.ts [--out ../../research-ideas-data/informed-flow] [--gap 450] [--max-markets 0] [--list 15]
 *       [--universe <regex>] [--category Politics] [--tag primary]
 *
 * --universe / --category / --tag exist so that a later, clearly labelled secondary universe can reuse the code;
 * the primary run uses the defaults.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { KALSHI_BASE } from "../../src/venues/kalshi.js";
import { clusteredMean } from "../../src/maker/longshot.js";
import { bursts, entryPrice, profitPerContract, signals, MIN_COST, MIN_VOLUME, SMALL_COST, UNIVERSE, type Trade } from "../../src/informed/flow.js";

const { values } = parseArgs({
  options: {
    out: { type: "string", default: "../../research-ideas-data/informed-flow" },
    gap: { type: "string", default: "450" },
    "max-markets": { type: "string", default: "0" },
    list: { type: "string", default: "15" },
    universe: { type: "string" },
    category: { type: "string", default: "Politics" },
    tag: { type: "string", default: "primary" },
  },
});
const universe = values.universe ? new RegExp(values.universe) : UNIVERSE;
const out = join(values.out, values.tag);
mkdirSync(join(out, "tape"), { recursive: true });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
let requests = 0;
async function get<T>(path: string): Promise<T> {
  for (let i = 0; ; i++) {
    await pause(Number(values.gap));
    requests++;
    const r = await fetch(`${KALSHI_BASE}${path}`, { headers: { "User-Agent": "research-readonly/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(30000) }).catch(() => undefined);
    if (r?.ok) return (await r.json()) as T;
    if (r && r.status !== 429 && r.status < 500) throw new Error(`HTTP ${r.status} ${path}`);
    if (i >= 6) throw new Error(`gave up on ${path}`);
    await pause(6000);
  }
}
const FROM = Date.UTC(2026, 0, 1);

interface M { ticker: string; event: string; series: string; result: "yes" | "no"; close: number; open: number; volume: number; title: string }
const marketsFile = join(out, "markets.json");
let markets: M[];
if (existsSync(marketsFile)) markets = JSON.parse(readFileSync(marketsFile, "utf8"));
else {
  const { series } = await get<{ series: { ticker: string }[] }>(`/series?category=${encodeURIComponent(values.category)}`);
  const chosen = series.map((s) => s.ticker).filter((t) => universe.test(t));
  console.log(`${series.length} series in ${values.category}; ${chosen.length} match the universe`);
  markets = [];
  for (const s of chosen) {
    let cursor = "";
    do {
      const r = await get<{ events: { event_ticker: string; title: string; markets?: Record<string, unknown>[] }[]; cursor?: string }>(
        `/events?series_ticker=${s}&status=settled&with_nested_markets=true&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      for (const e of r.events ?? [])
        for (const m of e.markets ?? []) {
          const result = String(m.result ?? "");
          const close = Date.parse(String(m.close_time ?? ""));
          const volume = Number(m.volume_fp ?? m.volume ?? 0);
          if ((result !== "yes" && result !== "no") || !(close >= FROM) || volume < MIN_VOLUME) continue;
          markets.push({ ticker: String(m.ticker), event: e.event_ticker, series: s, result, close, open: Date.parse(String(m.open_time ?? "")) || FROM, volume, title: `${e.title} | ${String(m.yes_sub_title ?? "")}` });
        }
      cursor = r.events?.length ? (r.cursor ?? "") : "";
    } while (cursor);
  }
  writeFileSync(marketsFile, JSON.stringify(markets));
}
markets.sort((a, b) => b.volume - a.volume);
if (Number(values["max-markets"]) > 0) markets = markets.slice(0, Number(values["max-markets"]));
console.log(`${markets.length} settled markets in the universe (closed since 2026-01-01, volume >= ${MIN_VOLUME}); ${new Set(markets.map((m) => m.event)).size} events, ${new Set(markets.map((m) => m.series)).size} series`);

async function tape(m: M): Promise<Trade[]> {
  const file = join(out, "tape", `${m.ticker.replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const trades: Trade[] = [];
  for (const base of ["/markets/trades", "/historical/trades"]) {
    let cursor = "";
    do {
      let r: { trades?: { created_time: string; yes_price_dollars: string; count_fp: string; taker_side: "yes" | "no" }[]; cursor?: string };
      try {
        r = await get(`${base}?ticker=${encodeURIComponent(m.ticker)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      } catch (e) {
        if (base === "/historical/trades") break; // not every deployment serves it; the live endpoint is the primary source
        throw e;
      }
      for (const t of r.trades ?? []) trades.push({ ts: Date.parse(t.created_time), yesPrice: Number(t.yes_price_dollars), count: Number(t.count_fp), takerSide: t.taker_side });
      cursor = r.trades?.length ? (r.cursor ?? "") : "";
    } while (cursor);
  }
  trades.sort((a, b) => a.ts - b.ts);
  writeFileSync(file, JSON.stringify(trades));
  return trades;
}

interface Row { cluster: string; value: number; weight: number; ts: number; m: M; side: string; cost: number; avg: number; entry: number }
const big: Row[] = [];
const small: Row[] = [];
let tapes = 0;
let tradeCount = 0;
let covered = 0;
for (const m of markets) {
  const tr = await tape(m);
  tapes++;
  tradeCount += tr.length;
  const traded = tr.reduce((s, t) => s + t.count, 0);
  if (traded >= 0.9 * m.volume) covered++;
  const all = bursts(tr);
  for (const [rows, accept] of [[big, (c: number) => c >= MIN_COST], [small, (c: number) => c < SMALL_COST]] as const)
    for (const b of signals(all, (x) => accept(x.cost))) {
      const entry = entryPrice(b, tr);
      rows.push({ cluster: m.event, value: profitPerContract(entry, b.side, m.result), weight: 1, ts: b.start, m, side: b.side, cost: b.cost, avg: b.avgPrice, entry });
    }
  if (tapes % 100 === 0) console.log(`  ${tapes}/${markets.length} tapes, ${requests} requests`);
}
console.log(`${tapes} tapes, ${tradeCount} trades; ${covered} tapes hold at least 90% of the market's reported volume`);
const show = (name: string, rows: Row[]) => {
  if (!rows.length) return console.log(`${name}: no signals`);
  const c = clusteredMean(rows);
  const wins = rows.filter((r) => r.value > 0).length;
  const avgEntry = rows.reduce((s, r) => s + r.entry, 0) / rows.length;
  console.log(`${name}: ${rows.length} signals in ${c.clusters} events; won ${wins} (${((100 * wins) / rows.length).toFixed(1)}%), average entry ${(avgEntry * 100).toFixed(1)}c; profit per contract ${(c.mean * 100).toFixed(2)}c (s.e. ${(c.se * 100).toFixed(2)}c, t ${(c.mean / c.se).toFixed(2)})`);
  return c;
};
const c = show("LARGE bursts (the test)", big);
show("small bursts (comparison)", small);
big.sort((a, b) => a.ts - b.ts);
const h = big.length >> 1;
const h1 = big.length ? clusteredMean(big.slice(0, h)) : undefined;
const h2 = big.length ? clusteredMean(big.slice(h)) : undefined;
if (h1 && h2) console.log(`halves by time: ${(h1.mean * 100).toFixed(2)}c (${h} signals) and ${(h2.mean * 100).toFixed(2)}c (${big.length - h} signals)`);
for (const band of [[0, 0.1], [0.1, 0.25], [0.25, 0.4001]] as const) show(`  large, burst price ${band[0]}-${band[1].toFixed(2)}`, big.filter((r) => r.avg >= band[0] && r.avg < band[1]));
for (const s of ["yes", "no"]) show(`  large, bought ${s.toUpperCase()}`, big.filter((r) => r.side === s));
const pass = !!c && c.clusters >= 30 && c.mean > 0.02 && c.mean / c.se >= 2.5 && !!h1 && !!h2 && h1.mean > 0 && h2.mean > 0;
console.log(`RESULT: ${pass ? "PASS" : "no finding"} under the pre-declared rule.`);
const n = Number(values.list);
if (n > 0) {
  console.log(`largest ${n} signals by cost:`);
  for (const r of [...big].sort((a, b) => b.cost - a.cost).slice(0, n))
    console.log(`  ${new Date(r.ts).toISOString().slice(0, 16)} ${r.m.ticker} bought ${r.side.toUpperCase()} $${r.cost.toFixed(0)} at ${(r.avg * 100).toFixed(1)}c, follower entry ${(r.entry * 100).toFixed(0)}c, result ${r.m.result}, ${(r.value * 100).toFixed(1)}c | ${r.m.title.slice(0, 70)}`);
}
