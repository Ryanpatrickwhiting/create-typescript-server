// Test L2 (descriptive): one pass over every active liquidity program's order book.
// Usage: node --import tsx scripts/lip/snapshot.ts <data dir>
import { join } from "node:path";
import { NEWCOMER_SIZE, REWARD_UNIT, shareWith, sideScore, type Level } from "../../src/lip/rules.js";
import { ensureDir, get, getMarkets, listPrograms, quantile, requests, writeJson } from "./lib.js";

const dir = process.argv[2];
if (!dir) throw new Error("usage: snapshot.ts <data dir>");
ensureDir(dir);

const now = Date.now();
const programs = (await listPrograms("active")).filter((p) => p.incentive_type === "liquidity");
const live = programs.filter((p) => Date.parse(p.start_date) <= now && now < Date.parse(p.end_date));
console.log(`active programs ${programs.length}, running now ${live.length}`);

interface Pool { ticker: string; event: string; series: string; perDay: number; target: number; discount: number; kinds: string[] }
const pools = new Map<string, Pool>();
for (const p of live) {
  const days = (Date.parse(p.end_date) - Date.parse(p.start_date)) / 86_400_000;
  const e = pools.get(p.market_ticker) ?? { ticker: p.market_ticker, event: p.event_ticker, series: p.series_ticker, perDay: 0, target: Number(p.target_size_fp), discount: p.discount_factor_bps / 10_000, kinds: [] };
  e.perDay += p.period_reward / REWARD_UNIT / days;
  if (!e.kinds.includes(p.incentive_description)) e.kinds.push(p.incentive_description);
  pools.set(p.market_ticker, e);
}
const tickers = [...pools.keys()];
const markets = await getMarkets(tickers);

type Book = { yes: Level[]; no: Level[] };
const books = new Map<string, Book>();
const toLevels = (rows?: [string, string][] | null): Level[] => (rows ?? []).map(([p, s]) => ({ cents: Math.round(Number(p) * 100), size: Number(s) })).filter((l) => l.size > 0);
for (let i = 0; i < tickers.length; i += 90) {
  const part = tickers.slice(i, i + 90);
  const j = await get<{ orderbooks?: { ticker: string; orderbook_fp?: { yes_dollars?: [string, string][] | null; no_dollars?: [string, string][] | null } }[] }>(`/markets/orderbooks?${part.map((t) => `tickers=${encodeURIComponent(t)}`).join("&")}`);
  for (const ob of j.orderbooks ?? []) books.set(ob.ticker, { yes: toLevels(ob.orderbook_fp?.yes_dollars), no: toLevels(ob.orderbook_fp?.no_dollars) });
}

const rows = [];
for (const pool of pools.values()) {
  const m = markets.get(pool.ticker);
  const b = books.get(pool.ticker);
  if (!m || !b) continue;
  const cent = m.price_level_structure === "linear_cent";
  const y = sideScore(b.yes, pool.target, pool.discount);
  const n = sideScore(b.no, pool.target, pool.discount);
  const counts = y.reaches && n.reaches;
  const bestYes = b.yes.length ? Math.max(...b.yes.map((l) => l.cents)) : null;
  const bestNo = b.no.length ? Math.max(...b.no.map((l) => l.cents)) : null;
  // Joining at the reference price on both sides (pre-declared measure).
  const shareYes = y.ref !== null ? shareWith(b.yes, y.ref, NEWCOMER_SIZE, pool.target, pool.discount) : 0;
  const shareNo = n.ref !== null ? shareWith(b.no, n.ref, NEWCOMER_SIZE, pool.target, pool.discount) : 0;
  const bothAfter = shareYes > 0 && shareNo > 0;
  const collateral = y.ref !== null && n.ref !== null ? (NEWCOMER_SIZE * (y.ref + n.ref)) / 100 : null;
  const rewardDay = bothAfter ? (pool.perDay * (shareYes + shareNo)) / 2 : 0;
  rows.push({
    ...pool,
    status: m.status,
    close: m.close_time,
    cent,
    vol24: Number(m.volume_24h_fp),
    oi: Number(m.open_interest_fp),
    bestYes,
    bestNo,
    spread: bestYes !== null && bestNo !== null ? 100 - bestNo - bestYes : null,
    depthYes: y.depth,
    depthNo: n.depth,
    refYes: y.ref,
    refNo: n.ref,
    rawYes: y.raw,
    rawNo: n.raw,
    counts,
    shareYes,
    shareNo,
    rewardDay,
    collateral,
    yieldDay: collateral && collateral > 0 ? rewardDay / collateral : null,
  });
}
writeJson(join(dir, "snapshot.json"), { takenAt: new Date(now).toISOString(), requests, rows });

const usable = rows.filter((r) => r.cent && r.status === "active");
const counted = usable.filter((r) => r.counts);
const fmt = (x: number, d = 2) => x.toFixed(d);
console.log(`markets with a pool running now: ${rows.length}; open on the 1-cent grid: ${usable.length}; both sides hold the target: ${counted.length}`);
console.log(`pool dollars per day: all ${fmt(usable.reduce((s, r) => s + r.perDay, 0), 0)}; in markets whose snapshot counts ${fmt(counted.reduce((s, r) => s + r.perDay, 0), 0)}`);
const ys = counted.filter((r) => r.yieldDay !== null).map((r) => r.yieldDay as number);
console.log(`newcomer (${NEWCOMER_SIZE} a side at the reference price) yield per day, counted markets: p10 ${fmt(quantile(ys, 0.1) * 100, 3)}% median ${fmt(quantile(ys, 0.5) * 100, 3)}% p90 ${fmt(quantile(ys, 0.9) * 100, 3)}% max ${fmt(Math.max(...ys) * 100, 2)}%`);
console.log(`sum of newcomer reward per day over counted markets: $${fmt(counted.reduce((s, r) => s + r.rewardDay, 0))} on collateral $${fmt(counted.reduce((s, r) => s + (r.collateral ?? 0), 0), 0)}`);
const top = [...counted].sort((a, b) => (b.yieldDay ?? 0) - (a.yieldDay ?? 0)).slice(0, 25);
for (const r of top) console.log(`${r.ticker.padEnd(40)} pool/day $${fmt(r.perDay, 0).padStart(4)} reward/day $${fmt(r.rewardDay).padStart(6)} collateral $${fmt(r.collateral ?? 0, 0).padStart(4)} yield/day ${fmt((r.yieldDay ?? 0) * 100, 2)}% bid/ask ${r.bestYes}/${100 - (r.bestNo ?? 0)} ref ${r.refYes}/${r.refNo} raw ${fmt(r.rawYes, 0)}/${fmt(r.rawNo, 0)} vol24 ${r.vol24}`);
console.log(`requests ${requests}`);
