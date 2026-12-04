/**
 * Study 2 (Seed 4): Combination / Parlay Products (Kalshi Multivariate Event / MVE markets)
 *
 * Tests two angles on Kalshi's public MVE endpoints (sequential, <= 2 req/s, User-Agent: research-readonly/1.0):
 *   Part A (Structural Fréchet Bounds on Live Books):
 *     Scans open MVE markets (GET /markets?mve_filter=only&status=open), collects quoted combos, fetches live
 *     synchronized batch order books (GET /markets/orderbooks) for each combo and all constituent single-leg tickers,
 *     and checks Fréchet upper bound P(AND L_i) <= min P(L_i) and lower bound P(AND L_i) >= max(0, 1 - sum(1 - P(L_i)))
 *     after exact series fees. Also extracts and prints exact void/cancelled/DNP leg settlement rules.
 *   Part B (Settled MVE Parlay Calibration & Void Frequency):
 *     Pages settled MVE markets (GET /markets?mve_filter=only&status=settled) to measure leg counts, void rates,
 *     and whether buyers of multi-leg parlays overpay (or sellers of parlay YES / buyers of parlay NO earn positive EV).
 *
 * Run from research/:
 *   node --import tsx scripts/ideas-gemini/mve-combos-test.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/mve-combos.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { KALSHI_BASE, normalizeKalshiBook, type KalshiOrderbookResponse } from "../../src/venues/kalshi.js";
import { checkFrechetBounds, kalshiUnitTakerFee, wilsonBounds, type LegQuote } from "../../src/ideas-gemini/stats.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const outFile = opt("out", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/mve-combos.json");
const openPages = Number(opt("open-pages", "15"));
const settledPages = Number(opt("settled-pages", "12"));
const useCache = args.includes("--use-cache");

mkdirSync(dirname(outFile), { recursive: true });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let reqCount = 0;
let lastReq = 0;

async function kalshiGet<T>(path: string): Promise<T> {
  const url = `${KALSHI_BASE}${path}`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const wait = lastReq + 550 - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    reqCount++;
    try {
      const r = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "research-readonly/1.0" },
        signal: AbortSignal.timeout(30_000),
      });
      if (r.status === 429) {
        await sleep(5500 + attempt * 2500);
        continue;
      }
      if (r.status >= 500) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      const text = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status} ${path.slice(0, 80)}: ${text.slice(0, 200)}`);
      return JSON.parse(text) as T;
    } catch (e) {
      if (attempt >= 7 || (e instanceof Error && /^HTTP 4\d\d/.test(e.message))) throw e;
      await sleep(2000 * (attempt + 1));
    }
  }
  throw new Error(`Failed after retries: ${path}`);
}

interface MveLeg {
  event_ticker: string;
  market_ticker: string;
  side: "yes" | "no";
}

interface StoredMveData {
  fetchedAt: string;
  seriesMeta: Record<string, { feeType: string; feeMultiplier: number; title: string }>;
  openScanned: number;
  openQuoted: Record<string, any>[];
  books: Record<string, { yesBids: { price: number; size: number }[]; yesAsks: { price: number; size: number }[]; ts: number }>;
  settled: Record<string, any>[];
}

let data: StoredMveData;

if (useCache && existsSync(outFile)) {
  data = JSON.parse(readFileSync(outFile, "utf8")) as StoredMveData;
  process.stderr.write(`[cache] loaded ${outFile}\n`);
} else {
  // 1. Fetch series fee metadata for MVE series
  const seriesMeta: StoredMveData["seriesMeta"] = {};
  for (const s of ["KXMVECROSSCATEGORY", "KXMVESPORTSMULTIGAMEEXTENDED"]) {
    try {
      const r = await kalshiGet<{ series?: { fee_type?: string; fee_multiplier?: number; title?: string } }>(`/series/${s}`);
      seriesMeta[s] = {
        feeType: String(r.series?.fee_type ?? "unknown"),
        feeMultiplier: Number(r.series?.fee_multiplier ?? 1),
        title: String(r.series?.title ?? ""),
      };
    } catch (e) {
      seriesMeta[s] = { feeType: "error", feeMultiplier: 1, title: String((e as Error).message) };
    }
  }

  // 2. Scan open MVE markets to find ALL with active bids or asks
  const openQuoted: Record<string, any>[] = [];
  let openScanned = 0;
  let cursor = "";
  for (let p = 0; p < openPages; p++) {
    const r = await kalshiGet<{ markets?: Record<string, any>[]; cursor?: string }>(
      `/markets?mve_filter=only&status=open&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    const ms = r.markets ?? [];
    for (const m of ms) {
      openScanned++;
      const bid = Number(m.yes_bid_dollars || 0);
      const ask = Number(m.yes_ask_dollars || 0);
      const hasBid = bid > 0 && bid < 1;
      const hasAsk = ask > 0 && ask < 1;
      if ((hasBid || hasAsk) && Array.isArray(m.mve_selected_legs) && m.mve_selected_legs.length >= 2) {
        openQuoted.push(m);
      }
    }
    cursor = r.cursor ?? "";
    if (!cursor || !ms.length) break;
  }
  process.stderr.write(`[mve-open] scanned=${openScanned}, quoted=${openQuoted.length}\n`);

  // 3. Collect live batch order books for quoted combos (prioritize all with bid>0 and lowest-leg-count asks) + their single legs
  const prioritized = [
    ...openQuoted.filter((m) => Number(m.yes_bid_dollars || 0) > 0),
    ...openQuoted
      .filter((m) => !(Number(m.yes_bid_dollars || 0) > 0))
      .sort((a, b) => (a.mve_selected_legs?.length ?? 99) - (b.mve_selected_legs?.length ?? 99))
      .slice(0, 80),
  ].slice(0, 120);

  const tickerSet = new Set<string>();
  for (const m of prioritized) {
    tickerSet.add(m.ticker);
    for (const leg of (m.mve_selected_legs as MveLeg[]) ?? []) {
      tickerSet.add(leg.market_ticker);
    }
  }

  const allTickers = [...tickerSet];
  process.stderr.write(`[mve-books] fetching live order books for ${allTickers.length} tickers (${prioritized.length} combos + legs)\n`);
  const books: StoredMveData["books"] = {};
  for (let i = 0; i < allTickers.length; i += 50) {
    const chunk = allTickers.slice(i, i + 50);
    const q = chunk.map((t) => `tickers=${encodeURIComponent(t)}`).join("&");
    try {
      const r = await kalshiGet<{ orderbooks?: ({ ticker: string } & KalshiOrderbookResponse)[] }>(`/markets/orderbooks?${q}`);
      const ts = Date.now();
      for (const ob of r.orderbooks ?? []) {
        const b = normalizeKalshiBook(ob.ticker, ob, ts);
        books[ob.ticker] = { yesBids: b.yesBids, yesAsks: b.yesAsks, ts: b.ts };
      }
    } catch (e) {
      process.stderr.write(`  [book-err] chunk ${i}: ${(e as Error).message.slice(0, 100)}\n`);
    }
  }

  // 4. Page settled MVE markets for calibration & void-rate analysis
  const settled: Record<string, any>[] = [];
  cursor = "";
  for (let p = 0; p < settledPages; p++) {
    const r = await kalshiGet<{ markets?: Record<string, any>[]; cursor?: string }>(
      `/markets?mve_filter=only&status=settled&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    const ms = r.markets ?? [];
    for (const m of ms) {
      settled.push({
        ticker: m.ticker,
        mve_collection_ticker: m.mve_collection_ticker,
        result: m.result,
        volume: Number(m.volume_fp ?? 0),
        last: Number(m.last_price_dollars ?? NaN),
        prevBid: Number(m.previous_yes_bid_dollars ?? NaN),
        prevAsk: Number(m.previous_yes_ask_dollars ?? NaN),
        legs: Array.isArray(m.mve_selected_legs) ? m.mve_selected_legs.length : 0,
        close: m.close_time,
        settle: m.settlement_ts,
        title: String(m.title ?? "").slice(0, 140),
        rulesPrimary: settled.length < 3 ? String(m.rules_primary ?? "") : undefined,
        rulesSecondary: settled.length < 3 ? String(m.rules_secondary ?? "") : undefined,
      });
    }
    cursor = r.cursor ?? "";
    if (!cursor || !ms.length) break;
  }
  process.stderr.write(`[mve-settled] fetched=${settled.length}, totalReqs=${reqCount}\n`);

  data = {
    fetchedAt: new Date().toISOString(),
    seriesMeta,
    openScanned,
    openQuoted: prioritized,
    books,
    settled,
  };
  writeFileSync(outFile, JSON.stringify(data, null, 2));
}

// ---------- ANALYSIS ----------
console.log("\n======================================================================");
console.log("STUDY 2 (SEED 4): KALSHI COMBINATION / PARLAY (MVE) PRODUCTS");
console.log("======================================================================");
console.log(`Fetched at: ${data.fetchedAt} | API requests: ${reqCount}`);
console.log("Series metadata:", JSON.stringify(data.seriesMeta, null, 2));

// Print exact rules (void leg handling!) from first quoted open combo & first settled combo
const sampleRuleMkt = data.openQuoted[0] ?? data.settled[0];
if (sampleRuleMkt) {
  console.log("\n--- MVE CONTRACT RULES (VOID / CANCELLED LEG TREATMENT) ---");
  console.log("Sample ticker:", sampleRuleMkt.ticker);
  console.log("rules_primary:\n", sampleRuleMkt.rules_primary ?? sampleRuleMkt.rulesPrimary ?? "(none)");
  console.log("rules_secondary:\n", sampleRuleMkt.rules_secondary ?? sampleRuleMkt.rulesSecondary ?? "(none)");
}

// Part A: Live Fréchet bounds check
console.log(`\n--- PART A: LIVE FRÉCHET BOUNDS ON OPEN MVE PARLAYS ---`);
console.log(`Open MVE markets scanned: ${data.openScanned} | Quoted combos found: ${data.openQuoted.length}`);

let checkedCombos = 0;
let withBid = 0;
let withAsk = 0;
let withBoth = 0;
let upperGrossHits = 0;
let upperNetHits = 0;
let lowerGrossHits = 0;
let lowerNetHits = 0;
let missingLegBooks = 0;
const legCounts = new Map<number, number>();
const upperResults: any[] = [];
const lowerResults: any[] = [];

for (const m of data.openQuoted) {
  const cb = data.books[m.ticker];
  const legs = (m.mve_selected_legs as MveLeg[]) ?? [];
  legCounts.set(legs.length, (legCounts.get(legs.length) ?? 0) + 1);
  if (!cb) continue;

  const comboBid = cb.yesBids[0]?.price ?? 0;
  const comboBidSz = cb.yesBids[0]?.size ?? 0;
  const comboAsk = cb.yesAsks[0]?.price ?? 1;
  const comboAskSz = cb.yesAsks[0]?.size ?? 0;

  if (comboBid > 0) withBid++;
  if (comboAsk < 1) withAsk++;
  if (comboBid > 0 && comboAsk < 1) withBoth++;

  const legQuotes: LegQuote[] = [];
  let complete = true;
  for (const leg of legs) {
    const lb = data.books[leg.market_ticker];
    if (!lb) { complete = false; break; }
    const yBid = lb.yesBids[0]?.price ?? 0;
    const yAsk = lb.yesAsks[0]?.price ?? 1;
    // Map to effective leg direction required by the parlay
    const effBid = leg.side === "yes" ? yBid : 1 - yAsk;
    const effAsk = leg.side === "yes" ? yAsk : 1 - yBid;
    legQuotes.push({ ticker: `${leg.market_ticker}:${leg.side}`, bid: effBid, ask: effAsk, feeMultiplier: 1 });
  }
  if (!complete || !legQuotes.length) {
    missingLegBooks++;
    continue;
  }
  checkedCombos++;

  const f = checkFrechetBounds(comboBid, comboAsk, legQuotes, 1);
  if (comboBid > 0) {
    if (f.upperGross > 0) upperGrossHits++;
    if (f.upperNet > 0) upperNetHits++;
    upperResults.push({
      ticker: m.ticker,
      legs: legs.length,
      comboBid,
      comboBidSz,
      cheapestLeg: f.cheapestLegTicker,
      cheapestLegAsk: f.cheapestLegAsk,
      upperGross: f.upperGross,
      upperNet: f.upperNet,
      title: String(m.title ?? "").slice(0, 70),
    });
  }
  if (comboAsk < 1) {
    if (f.lowerGross > 0) lowerGrossHits++;
    if (f.lowerNet > 0) lowerNetHits++;
    // Compute naive independence product of leg mids for comparison
    const prodMid = legQuotes.reduce((acc, l) => acc * ((l.bid + l.ask) / 2), 1);
    lowerResults.push({
      ticker: m.ticker,
      legs: legs.length,
      comboAsk,
      comboAskSz,
      lowerGross: f.lowerGross,
      lowerNet: f.lowerNet,
      prodMid,
      ratioToIndep: prodMid > 0 ? comboAsk / prodMid : NaN,
      title: String(m.title ?? "").slice(0, 70),
    });
  }
}

console.log(`Combos with full live leg books: ${checkedCombos} (missing leg books: ${missingLegBooks})`);
console.log(`Live quotes: withBid=${withBid}, withAsk=${withAsk}, two-sided=${withBoth}`);
console.log(`Leg-count distribution (quoted sample):`, [...legCounts.entries()].sort((a, b) => a[0] - b[0]));
console.log(`Upper Fréchet bound violations (comboBid > min legAsk): gross>0 = ${upperGrossHits}, net>0 = ${upperNetHits}`);
console.log(`Lower Fréchet bound violations (comboAsk < 1 - sum(1-legBid)): gross>0 = ${lowerGrossHits}, net>0 = ${lowerNetHits}`);

if (upperResults.length) {
  console.log("\nTop 10 bid-quoted combos by upper-bound margin (comboBid - minLegAsk):");
  for (const r of upperResults.sort((a, b) => b.upperGross - a.upperGross).slice(0, 10)) {
    console.log(
      `  ${r.ticker} (${r.legs}L) bid=${r.comboBid.toFixed(4)} (sz=${r.comboBidSz}) vs minLegAsk=${r.cheapestLegAsk.toFixed(4)} (${r.cheapestLeg}) | gross=${(r.upperGross*100).toFixed(2)}c net=${(r.upperNet*100).toFixed(2)}c`,
    );
  }
}

if (lowerResults.length) {
  console.log("\nTop 10 ask-quoted combos by lower-bound margin & comparison to independence product:");
  for (const r of lowerResults.sort((a, b) => b.lowerGross - a.lowerGross).slice(0, 10)) {
    console.log(
      `  ${r.ticker} (${r.legs}L) ask=${r.comboAsk.toFixed(4)} (sz=${r.comboAskSz}) | indepProd=${r.prodMid.toFixed(4)} (ask/indep=${Number.isFinite(r.ratioToIndep) ? r.ratioToIndep.toFixed(2) + "x" : "-"}) | lowerGross=${(r.lowerGross*100).toFixed(2)}c`,
    );
  }
  const validRatios = lowerResults.filter((r) => r.prodMid >= 0.005 && Number.isFinite(r.ratioToIndep)).map((r) => r.ratioToIndep).sort((a, b) => a - b);
  if (validRatios.length) {
    console.log(
      `  Ask / independence-product ratio (n=${validRatios.length} with indepProd>=0.5c): ` +
      `p25=${validRatios[Math.floor(validRatios.length * 0.25)].toFixed(2)}x, median=${validRatios[Math.floor(validRatios.length * 0.5)].toFixed(2)}x, p75=${validRatios[Math.floor(validRatios.length * 0.75)].toFixed(2)}x`,
    );
  }
}

// Part B: Settled MVE Parlay Calibration & Void Frequency
console.log(`\n--- PART B: SETTLED MVE PARLAYS (n=${data.settled.length}) ---`);
const resCounts = new Map<string, number>();
for (const m of data.settled) resCounts.set(String(m.result || "(empty)"), (resCounts.get(String(m.result || "(empty)")) ?? 0) + 1);
console.log("Settlement outcomes:", [...resCounts.entries()]);

const binarySettled = data.settled.filter((m) => (m.result === "yes" || m.result === "no") && m.volume > 0 && Number.isFinite(m.last) && m.last > 0 && m.last < 1);
const totalVol = binarySettled.reduce((s, m) => s + m.volume, 0);
const totalNotionalYes = binarySettled.reduce((s, m) => s + m.volume * m.last, 0);
const wins = binarySettled.filter((m) => m.result === "yes").length;
const avgLast = binarySettled.reduce((s, m) => s + m.last, 0) / Math.max(1, binarySettled.length);
const volWtdWin = binarySettled.reduce((s, m) => s + (m.result === "yes" ? m.volume : 0), 0) / Math.max(1, totalVol);
const volWtdPx = totalNotionalYes / Math.max(1, totalVol);
console.log(
  `Binary traded settled parlays: n=${binarySettled.length}, total contracts=${Math.round(totalVol).toLocaleString()}, ` +
  `unweighted YES win=${((wins / Math.max(1, binarySettled.length)) * 100).toFixed(2)}% vs avg last=${(avgLast * 100).toFixed(2)}% | ` +
  `vol-weighted YES win=${(volWtdWin * 100).toFixed(2)}% vs vol-weighted last=${(volWtdPx * 100).toFixed(2)}%`,
);

// Breakdown by last-price band (both buying YES at last and buying NO at 1 - last)
const PBANDS: [string, number, number][] = [
  ["0.0001-0.02", 0.0001, 0.02],
  ["0.02-0.05",   0.02,   0.05],
  ["0.05-0.15",   0.05,   0.15],
  ["0.15-0.35",   0.15,   0.35],
  ["0.35-0.65",   0.35,   0.65],
  ["0.65-0.99",   0.65,   0.999],
];
console.log("\nSettled MVE calibration by last trade price (Note: last trade is proxy, not resting ask; no spread included!):");
console.log("Last Px Band |   n  | avgLast | YES win% | YES EV(net) | NO price | NO win% | NO WLB% | NO EV(net after fee)");
for (const [bName, lo, hi] of PBANDS) {
  const sub = binarySettled.filter((m) => m.last >= lo && m.last < hi);
  if (!sub.length) continue;
  const w = sub.filter((m) => m.result === "yes").length;
  const p = sub.reduce((s, m) => s + m.last, 0) / sub.length;
  const yFee = sub.reduce((s, m) => s + kalshiUnitTakerFee(m.last), 0) / sub.length;
  const yesEv = w / sub.length - p - yFee;
  const noP = 1 - p;
  const noWin = 1 - w / sub.length;
  const noWlb = wilsonBounds(sub.length - w, sub.length).lower;
  const noEv = noWin - noP - yFee;
  console.log(
    `${bName.padEnd(12)} | ${String(sub.length).padStart(4)} | ${(p * 100).toFixed(2).padStart(6)}% | ${((w / sub.length) * 100).toFixed(2).padStart(7)}% | ` +
    `${(yesEv >= 0 ? "+" : "") + (yesEv * 100).toFixed(2)}c`.padStart(11) + ` | ${(noP * 100).toFixed(2).padStart(7)}% | ${(noWin * 100).toFixed(2).padStart(6)}% | ` +
    `${(noWlb * 100).toFixed(2).padStart(6)}% | ${(noEv >= 0 ? "+" : "") + (noEv * 100).toFixed(2)}c`,
  );
}
