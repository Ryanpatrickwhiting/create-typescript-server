/**
 * Deep rulebook & live-depth audit of KXGREENLAND-29-27 vs GEMI-BUYGREEN-B4Y2027,
 * plus a broader live scan of other 2026-expiring Gemini Titan Politics/Economics/Business/Culture
 * events against Kalshi.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { Level } from "../../src/types.js";
import { normalizeKalshiBook, type KalshiOrderbookResponse } from "../../src/venues/kalshi.js";
import { geminiTitanOrderFee, kalshiOrderFee, walkCrossVenueArb } from "../../src/venues-gemini/fees.js";

const DATA_DIR = "C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues";
const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const GEMINI_BASE = "https://api.gemini.com";
const UA = "research-readonly/1.0";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 1. Fetch full Kalshi series + market record for KXGREENLAND-29-27
const kSer = await (await fetch(`${KALSHI_BASE}/series/KXGREENLAND`, { headers: { "User-Agent": UA } })).json();
await sleep(600);
const kMkt = await (await fetch(`${KALSHI_BASE}/markets/KXGREENLAND-29-27`, { headers: { "User-Agent": UA } })).json();
await sleep(600);

console.log("=== KALSHI KXGREENLAND SERIES ===");
console.log(JSON.stringify(kSer.series, null, 2));
console.log("\n=== KALSHI KXGREENLAND-29-27 MARKET RULES ===");
console.log("title:", kMkt.market.title);
console.log("close_time:", kMkt.market.close_time, "expected_expiration_time:", kMkt.market.expected_expiration_time, "latest_expiration_time:", kMkt.market.latest_expiration_time);
console.log("rules_primary:", kMkt.market.rules_primary);
console.log("rules_secondary:", kMkt.market.rules_secondary);
console.log("price_level_structure:", kMkt.market.price_level_structure);

// 2. Fetch Gemini event BUYGREEN + full orderbook + recent trades
const gEv = await (await fetch(`${GEMINI_BASE}/v1/prediction-markets/events/BUYGREEN`, { headers: { "User-Agent": UA } })).json().catch(() => null);
await sleep(1100);
const [kBookRaw, gBookRaw] = await Promise.all([
  fetch(`${KALSHI_BASE}/markets/KXGREENLAND-29-27/orderbook`, { headers: { "User-Agent": UA } }).then(async (r) => ({ d: (await r.json()) as KalshiOrderbookResponse, ts: Date.now() })),
  fetch(`${GEMINI_BASE}/v1/book/GEMI-BUYGREEN-B4Y2027`, { headers: { "User-Agent": UA } }).then(async (r) => ({ d: (await r.json()) as { bids: Array<{ price: string; amount: string; timestamp: string }>; asks: Array<{ price: string; amount: string; timestamp: string }> }, ts: Date.now() })),
]);
await sleep(1100);
const gTrades = await (await fetch(`${GEMINI_BASE}/v1/trades/GEMI-BUYGREEN-B4Y2027?limit_trades=20`, { headers: { "User-Agent": UA } })).json();

const kBook = normalizeKalshiBook("KXGREENLAND-29-27", kBookRaw.d, kBookRaw.ts);
const gBids: Level[] = (gBookRaw.d.bids ?? []).map((l) => ({ price: Number(l.price), size: Number(l.amount) })).sort((a, b) => b.price - a.price);
const gAsks: Level[] = (gBookRaw.d.asks ?? []).map((l) => ({ price: Number(l.price), size: Number(l.amount) })).sort((a, b) => a.price - b.price);

console.log("\n=== RE-CHECK LIVE BOOKS (skew =", Math.abs(kBookRaw.ts - gBookRaw.ts), "ms) ===");
console.log("Kalshi YES asks (top 8):", kBook.yesAsks.slice(0, 8));
console.log("Kalshi YES bids (top 5):", kBook.yesBids.slice(0, 5));
console.log("Gemini YES bids (all):", gBids);
console.log("Gemini YES asks (all):", gAsks);
console.log("Gemini recent trades (top 8):", gTrades.slice(0, 8));

const expMs = Date.parse(String(kMkt.market.expected_expiration_time ?? kMkt.market.close_time));
const days = (expMs - Date.now()) / 86_400_000;
const tt = walkCrossVenueArb({
  asksA: kBook.yesAsks,
  bidsA: kBook.yesBids,
  asksB: gAsks,
  bidsB: gBids,
  feeA: (f) => kalshiOrderFee(f, Number(kSer.series.fee_multiplier ?? 0), "taker"),
  feeB: (f) => geminiTitanOrderFee(f, "taker"),
  daysToExpiry: days,
});
console.log("\n=== DEPTH-WALKED RESULT (RE-VERIFIED) ===");
console.log("daysToExpiry:", days.toFixed(2));
console.log("taker+taker:", tt.best);

// 3. Download BOTH official PDF terms & conditions so we can read every single clause!
const kPdfUrl = kSer.series.contract_terms_url || kSer.series.contract_url;
const gPdfUrl = "https://images.ctfassets.net/jg6lo9a2ukvr/2RI2XzqFRIYwLa2lhHghAe/38d88ab281c6767fa56309007460d7a6/Greenland_Purchase_Terms_and_Conditions.pdf";

if (kPdfUrl) {
  const res = await fetch(kPdfUrl, { headers: { "User-Agent": UA } });
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(path.join(DATA_DIR, "kalshi-greenland-terms.pdf"), buf);
  console.log(`\nDownloaded Kalshi PDF (${buf.length} B): ${kPdfUrl}`);
}
{
  const res = await fetch(gPdfUrl, { headers: { "User-Agent": UA } });
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(path.join(DATA_DIR, "gemini-greenland-terms.pdf"), buf);
  console.log(`Downloaded Gemini PDF (${buf.length} B): ${gPdfUrl}`);
}

await fs.writeFile(path.join(DATA_DIR, "audit-greenland.json"), JSON.stringify({
  ranAt: new Date().toISOString(),
  skewMs: Math.abs(kBookRaw.ts - gBookRaw.ts),
  daysToExpiry: days,
  kalshiSeries: kSer.series,
  kalshiMarket: kMkt.market,
  kalshiYesAsksTop10: kBook.yesAsks.slice(0, 10),
  kalshiYesBidsTop5: kBook.yesBids.slice(0, 5),
  geminiBids: gBids,
  geminiAsks: gAsks,
  geminiRecentTrades: gTrades,
  walkResult: tt,
  geminiEventMeta: gEv,
}, null, 2));
