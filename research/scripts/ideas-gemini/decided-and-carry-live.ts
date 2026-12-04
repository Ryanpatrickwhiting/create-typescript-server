/**
 * Study 3 (Seeds 2 & 3 Live): Decided-But-Still-Trading & Live Near-Certain Carry Depth Walk
 *
 * Scans real-time Kalshi public books + rules against live public ground-truth data:
 *   Part A (Live Daily Weather Highs, 2026-12-03 evening EST):
 *     Reads live Kalshi order books + exact rules for today's 7 major city daily high events
 *     (KXHIGHNY, KXHIGHCHI, KXHIGHMIA, KXHIGHDEN, KXHIGHLAX, KXHIGHTHOU, KXHIGHAUS -26DEC03)
 *     and compares against live NWS/NOAA ASOS observations (api.weather.gov) already recorded today!
 *     Tests whether buckets ALREADY ruled out by observed highs (strictly below observed max) or
 *     locked-in evening highs offer > $0 net profit after fees, and measures exact live depth & annualized yield.
 *   Part B (Kalshi Markets Past expected_expiration_time Still Open):
 *     Checks the highest-volume markets from kalshi.jsonl whose expected_expiration_time < now,
 *     fetches their current live status, live order books, and exact rules_primary/rules_secondary.
 *   Part C (Live Near-Certain Carry Depth Walk across Kalshi Open Universe):
 *     Walks actual live Kalshi order books (GET /markets/orderbooks) for the top 45 short-horizon (<=14d)
 *     0.93-0.99 markets from kalshi.jsonl (excluding far-future entertainment) to measure real executable
 *     contract depth, dollar profit, and annualized carry yield after fees (and compare vs Study 1 loss rates!).
 *   Part D (Polymarket US Live Depth Walk on Short-Horizon Near-Certain & Potentially Decided Markets):
 *     Fetches live Polymarket US books with cache headers (getBookWithCacheInfo) on top short-horizon
 *     0.93-0.99 markets and calculates net profit & annualized yield under api (0.0695) and api-rebate (0.02085).
 *   Part E (Historical Post-Afternoon Weather Trading Analysis on Cached KXHIGHNY/CHI/MIA):
 *     Uses Study 1's cached 60-day hourly candles for KXHIGHNY/CHI/MIA to measure win rate & carry EV
 *     specifically in the final 1-6 hours before close_time (7pm-1am EST, AFTER afternoon peak temperature!).
 *
 * Run from research/:
 *   node --import tsx scripts/ideas-gemini/decided-and-carry-live.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/decided-live.json
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { KALSHI_BASE, normalizeKalshiBook, type KalshiOrderbookResponse } from "../../src/venues/kalshi.js";
import { kalshiOrderTakerFee, kalshiUnitTakerFee, simpleAnnualized, summarizeCalibrationCell, type CalibrationObs } from "../../src/ideas-gemini/stats.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const outFile = opt("out", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/decided-live.json");
const universeDir = opt("universe", "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe");
const calDir = opt("cal-dir", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/calibration");

mkdirSync(dirname(outFile), { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let kalshiReqs = 0;
let lastKalshi = 0;

async function kalshiGet<T>(path: string): Promise<T> {
  const url = `${KALSHI_BASE}${path}`;
  for (let i = 0; i < 7; i++) {
    const wait = lastKalshi + 550 - Date.now();
    if (wait > 0) await sleep(wait);
    lastKalshi = Date.now();
    kalshiReqs++;
    const r = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "research-readonly/1.0" },
      signal: AbortSignal.timeout(25_000),
    });
    if (r.status === 429) { await sleep(5500 + i * 2500); continue; }
    if (r.status >= 500) { await sleep(2000 * (i + 1)); continue; }
    const text = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status} ${path}: ${text.slice(0, 180)}`);
    return JSON.parse(text) as T;
  }
  throw new Error(`Kalshi retry exhausted: ${path}`);
}

async function fetchJsonPolite<T>(url: string, delayMs = 300): Promise<{ json: T | null; status: number; headers: Headers }> {
  await sleep(delayMs);
  const r = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "research-readonly/1.0" },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await r.text();
  return { json: r.ok ? (JSON.parse(text) as T) : null, status: r.status, headers: r.headers };
}

/** Walk a Kalshi ask ladder (YES asks or NO asks = 1 - YES bids) up to maxAskPrice (e.g. 0.99). */
function walkCarrySide(levels: { price: number; size: number }[], maxPrice = 0.99, feeMult = 1) {
  let contracts = 0, grossCost = 0, rawFee = 0;
  const fills: { price: number; size: number }[] = [];
  for (const lv of levels) {
    if (lv.price > maxPrice || lv.price <= 0) break;
    const netUnit = 1 - lv.price - kalshiUnitTakerFee(lv.price, feeMult);
    if (netUnit <= 0) break;
    contracts += lv.size;
    grossCost += lv.price * lv.size;
    rawFee += kalshiUnitTakerFee(lv.price, feeMult) * lv.size;
    fills.push(lv);
  }
  const orderFee = contracts > 0 ? Math.ceil(rawFee * 100 - 1e-7) / 100 : 0;
  const totalCost = grossCost + orderFee;
  const netProfit = contracts - totalCost;
  const avgPrice = contracts > 0 ? grossCost / contracts : NaN;
  return { contracts, avgPrice, orderFee, totalCost, netProfit, fills };
}

const nowMs = Date.now();
console.log("======================================================================");
console.log(`STUDY 3 (SEEDS 2 & 3 LIVE): DECIDED-BUT-STILL-TRADING & LIVE CARRY`);
console.log(`Timestamp: ${new Date(nowMs).toISOString()}`);
console.log("======================================================================");

// ---------- PART A: LIVE 2026-12-03 DAILY WEATHER HIGHS vs NWS OBSERVATIONS ----------
console.log("\n--- PART A: LIVE 2026-12-03 DAILY WEATHER HIGHS (KALSHI LIVE BOOKS vs NWS ASOS) ---");
const WX_STATIONS = [
  { series: "KXHIGHNY",   event: "KXHIGHNY-26DEC03",   station: "KNYC", tzOffsetH: -5 },
  { series: "KXHIGHCHI",  event: "KXHIGHCHI-26DEC03",  station: "KMDW", tzOffsetH: -6 },
  { series: "KXHIGHMIA",  event: "KXHIGHMIA-26DEC03",  station: "KMIA", tzOffsetH: -5 },
  { series: "KXHIGHDEN",  event: "KXHIGHDEN-26DEC03",  station: "KDEN", tzOffsetH: -7 },
  { series: "KXHIGHLAX",  event: "KXHIGHLAX-26DEC03",  station: "KLAX", tzOffsetH: -8 },
  { series: "KXHIGHTHOU", event: "KXHIGHTHOU-26DEC03", station: "KHOU", tzOffsetH: -6 },
  { series: "KXHIGHAUS",  event: "KXHIGHAUS-26DEC03",  station: "KAUS", tzOffsetH: -6 },
];

const weatherReport: any[] = [];
let printedWeatherRules = false;

for (const st of WX_STATIONS) {
  // 1. Live NWS observations for Dec 3 local standard time
  const startUtc = new Date(Date.UTC(2026, 11, 3, -st.tzOffsetH, 0, 0)).toISOString();
  const nws = await fetchJsonPolite<{ features?: any[] }>(`https://api.weather.gov/stations/${st.station}/observations?start=${encodeURIComponent(startUtc)}&limit=100`, 350);
  let maxF = -Infinity, maxTime = "", curF = NaN, curTime = "";
  for (const f of nws.json?.features ?? []) {
    const tc = f.properties?.temperature?.value;
    if (typeof tc === "number") {
      const tf = (tc * 9) / 5 + 32;
      if (!Number.isFinite(curF)) { curF = tf; curTime = f.properties.timestamp; }
      if (tf > maxF) { maxF = tf; maxTime = f.properties.timestamp; }
    }
  }

  // 2. Live Kalshi markets for this event + batch order books
  const mkResp = await kalshiGet<{ markets?: Record<string, any>[] }>(`/markets?event_ticker=${encodeURIComponent(st.event)}&limit=50`);
  const ms = mkResp.markets ?? [];
  if (!printedWeatherRules && ms[0]) {
    printedWeatherRules = true;
    console.log(`\nExact Kalshi weather rules (${ms[0].ticker}):`);
    console.log("  rules_primary:", ms[0].rules_primary);
    console.log("  rules_secondary:", ms[0].rules_secondary);
    console.log("  can_close_early:", ms[0].can_close_early, "| close_time:", ms[0].close_time, "| expected_exp:", ms[0].expected_expiration_time);
  }

  const tickers = ms.map((m) => m.ticker);
  const obResp = tickers.length
    ? await kalshiGet<{ orderbooks?: ({ ticker: string } & KalshiOrderbookResponse)[] }>(
        `/markets/orderbooks?${tickers.map((t) => `tickers=${encodeURIComponent(t)}`).join("&")}`,
      )
    : { orderbooks: [] };
  const obMap = new Map<string, ReturnType<typeof normalizeKalshiBook>>();
  for (const ob of obResp.orderbooks ?? []) obMap.set(ob.ticker, normalizeKalshiBook(ob.ticker, ob, Date.now()));

  console.log(`\n${st.event} (${st.station}): NWS obsMax=${maxF.toFixed(1)}F (at ${maxTime.slice(11, 16)}Z), latest=${curF.toFixed(1)}F (${curTime.slice(11, 16)}Z)`);
  for (const m of ms) {
    const b = obMap.get(m.ticker);
    const yBid = b?.yesBids[0]?.price ?? 0, yBidSz = b?.yesBids[0]?.size ?? 0;
    const yAsk = b?.yesAsks[0]?.price ?? 1, yAskSz = b?.yesAsks[0]?.size ?? 0;
    // Only walk the LIKELY WINNING side (yBid>=0.50 -> YES asks <=0.99; yAsk<=0.50 -> NO asks = 1 - yesBids <=0.99)
    // Walking deep-book 0.01 YES bids on a 0.99 YES winner would buy the LOSING NO side at 0.99!
    const noAsks = yAsk <= 0.50
      ? (b?.yesBids ?? [])
          .map((l) => ({ price: Math.round((1 - l.price) * 10000) / 10000, size: l.size }))
          .filter((l) => l.price >= 0.90 && l.price <= 0.99)
      : [];
    const yesHighAsks = yBid >= 0.50
      ? (b?.yesAsks ?? []).filter((l) => l.price >= 0.90 && l.price <= 0.99)
      : [];
    const noWalk = walkCarrySide(noAsks, 0.99, 1);
    const yesWalk = walkCarrySide(yesHighAsks, 0.99, 1);

    // Check if strictly ruled out as YES (cap_strike < maxF - 1.5F margin for ASOS vs CLI rounding!)
    const cap = m.cap_strike != null ? Number(m.cap_strike) : null;
    const flr = m.floor_strike != null ? Number(m.floor_strike) : null;
    const ruledOutYes = cap !== null && Number.isFinite(maxF) && maxF >= cap + 1.5;
    const alreadyCrossedYes = m.strike_type === "greater" && flr !== null && Number.isFinite(maxF) && maxF >= flr + 1.5;
    const tag = ruledOutYes ? " [RULED-OUT->NO]" : alreadyCrossedYes ? " [CROSSED->YES]" : "";

    // Settlement is ~13:00Z tomorrow (Dec 4) => ~13h from now
    const settleHrs = Math.max(1, (Date.UTC(2026, 11, 4, 13, 15) - Date.now()) / 3600_000);
    const noAnn = noWalk.netProfit > 0 ? simpleAnnualized(noWalk.netProfit, noWalk.totalCost, settleHrs / 24) : 0;
    const yesAnn = yesWalk.netProfit > 0 ? simpleAnnualized(yesWalk.netProfit, yesWalk.totalCost, settleHrs / 24) : 0;

    console.log(
      `  ${m.ticker.padEnd(26)} status=${m.status.padEnd(6)} ${String(m.yes_sub_title || "").padEnd(16)} | ` +
      `YES ${yBid.toFixed(2)}(${Math.round(yBidSz)})/${yAsk.toFixed(2)}(${Math.round(yAskSz)}) | ` +
      `NO<=0.99: ${Math.round(noWalk.contracts)}ct net=$${noWalk.netProfit.toFixed(2)} (${(noAnn * 100).toFixed(0)}%) | ` +
      `YES<=0.99: ${Math.round(yesWalk.contracts)}ct net=$${yesWalk.netProfit.toFixed(2)} (${(yesAnn * 100).toFixed(0)}%)${tag}`,
    );
    weatherReport.push({
      event: st.event, station: st.station, maxF, curF, ticker: m.ticker, status: m.status,
      sub: m.yes_sub_title, cap, flr, ruledOutYes, alreadyCrossedYes, yBid, yAsk, yBidSz, yAskSz,
      noWalk, yesWalk, settleHrs,
    });
  }
}

// ---------- PART B & C: KALSHI PAST-EXPIRATION + TOP LIVE NEAR-CERTAIN CARRY DEPTH WALK ----------
console.log("\n--- PART B & C: KALSHI PAST-EXPIRATION & TOP SHORT-HORIZON (<=14d) NEAR-CERTAIN CARRY ---");
const pastExpCandidates: any[] = [];
const carryCandidates: any[] = [];
{
  const rl = createInterface({ input: createReadStream(join(universeDir, "kalshi.jsonl")), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    for (const m of ev.markets || []) {
      const yBid = Number(m.yes_bid_dollars || 0), yAsk = Number(m.yes_ask_dollars || 1);
      const yBidSz = Number(m.yes_bid_size_fp || 0), yAskSz = Number(m.yes_ask_size_fp || 0);
      const vol = Number(m.volume_fp || 0);
      const expMs = m.expected_expiration_time ? Date.parse(m.expected_expiration_time) : NaN;
      const closeMs = m.close_time ? Date.parse(m.close_time) : NaN;
      const hMs = Number.isFinite(expMs) ? expMs - nowMs : closeMs - nowMs;
      const hDays = hMs / 86400_000;

      // Past expected expiration (in snapshot, high volume)
      if (Number.isFinite(expMs) && expMs < nowMs && vol >= 5000 && (yBid > 0 || yAsk < 1)) {
        pastExpCandidates.push({ ticker: m.ticker, series: ev.series_ticker, title: m.title, sub: m.yes_sub_title, exp: m.expected_expiration_time, vol, rulesPrimary: m.rules_primary });
      }
      // Short-horizon (<=14d, not expired) near-certain YES or NO with real size & tight spread
      if (Number.isFinite(hDays) && hDays > 0.05 && hDays <= 14 && vol >= 500) {
        if (yAsk >= 0.93 && yAsk <= 0.99 && yBid >= 0.88 && yAskSz >= 500) {
          const estNet = (1 - yAsk - kalshiUnitTakerFee(yAsk)) * yAskSz;
          carryCandidates.push({ side: "YES", ticker: m.ticker, series: ev.series_ticker, cat: ev.category, title: m.title, sub: m.yes_sub_title, hDays, estNet, vol });
        }
        const nAsk = 1 - yBid, nBid = 1 - yAsk;
        if (nAsk >= 0.93 && nAsk <= 0.99 && nBid >= 0.88 && yBidSz >= 500) {
          const estNet = (1 - nAsk - kalshiUnitTakerFee(nAsk)) * yBidSz;
          carryCandidates.push({ side: "NO", ticker: m.ticker, series: ev.series_ticker, cat: ev.category, title: m.title, sub: m.yes_sub_title, hDays, estNet, vol });
        }
      }
    }
  }
}

// Check live status & books for top 20 past-expiration markets
const topPast = pastExpCandidates.sort((a, b) => b.vol - a.vol).slice(0, 20);
console.log(`\nChecking live status & books of top ${topPast.length} past-expected-expiration markets (of ${pastExpCandidates.length} in snapshot):`);
const pastLive: any[] = [];
if (topPast.length) {
  const mkList = await kalshiGet<{ markets?: Record<string, any>[] }>(`/markets?tickers=${encodeURIComponent(topPast.map((x) => x.ticker).join(","))}&limit=50`);
  const liveByT = new Map((mkList.markets ?? []).map((m) => [m.ticker, m]));
  const stillOpen = topPast.filter((x) => liveByT.get(x.ticker)?.status === "active");
  const obResp = stillOpen.length
    ? await kalshiGet<{ orderbooks?: ({ ticker: string } & KalshiOrderbookResponse)[] }>(
        `/markets/orderbooks?${stillOpen.map((x) => `tickers=${encodeURIComponent(x.ticker)}`).join("&")}`,
      )
    : { orderbooks: [] };
  const obMap = new Map((obResp.orderbooks ?? []).map((ob) => [ob.ticker, normalizeKalshiBook(ob.ticker, ob, Date.now())]));

  let activeCnt = 0, settledCnt = 0;
  for (const x of topPast) {
    const lm = liveByT.get(x.ticker);
    const st = lm?.status ?? "missing";
    if (st === "active") activeCnt++;
    else settledCnt++;
    const b = obMap.get(x.ticker);
    const yb = b?.yesBids[0]?.price ?? 0, ya = b?.yesAsks[0]?.price ?? 1;
    const ybs = b?.yesBids[0]?.size ?? 0, yas = b?.yesAsks[0]?.size ?? 0;
    console.log(
      `  ${x.ticker.padEnd(40)} status=${st.padEnd(10)} res=${String(lm?.result || "-").padEnd(4)} | ` +
      `live=${yb.toFixed(2)}(${Math.round(ybs)})/${ya.toFixed(2)}(${Math.round(yas)}) | exp=${x.exp} | ${x.title.slice(0, 38)}`,
    );
    pastLive.push({ ...x, liveStatus: st, liveResult: lm?.result, yb, ya, ybs, yas, rulesPrimary: lm?.rules_primary?.slice(0, 300) });
  }
  console.log(`Summary of top 20 past-expected-expiration: still active=${activeCnt}, settled/closed=${settledCnt}`);
}

// Check live depth walk on top 35 short-horizon near-certain carry markets (diverse: max 4 per series)
const pickedCarry: typeof carryCandidates = [];
const perSerCnt = new Map<string, number>();
for (const c of carryCandidates.sort((a, b) => b.estNet - a.estNet)) {
  const n = perSerCnt.get(c.series) ?? 0;
  if (n >= 4) continue;
  perSerCnt.set(c.series, n + 1);
  pickedCarry.push(c);
  if (pickedCarry.length >= 36) break;
}

console.log(`\nLive order-book depth walk on ${pickedCarry.length} top short-horizon (<=14d) near-certain Kalshi contracts (0.93-0.99):`);
const carryLiveResults: any[] = [];
if (pickedCarry.length) {
  const obResp = await kalshiGet<{ orderbooks?: ({ ticker: string } & KalshiOrderbookResponse)[] }>(
    `/markets/orderbooks?${pickedCarry.map((x) => `tickers=${encodeURIComponent(x.ticker)}`).join("&")}`,
  );
  const obMap = new Map((obResp.orderbooks ?? []).map((ob) => [ob.ticker, normalizeKalshiBook(ob.ticker, ob, Date.now())]));
  for (const c of pickedCarry) {
    const b = obMap.get(c.ticker);
    if (!b) continue;
    const levels = c.side === "YES"
      ? b.yesAsks
      : b.yesBids.map((l) => ({ price: Math.round((1 - l.price) * 10000) / 10000, size: l.size }));
    // Only walk levels in [0.93, 0.99]
    const filtered = levels.filter((l) => l.price >= 0.93 && l.price <= 0.99);
    const w = walkCarrySide(filtered, 0.99, 1);
    if (w.contracts <= 0) continue;
    const annIfWin = simpleAnnualized(w.netProfit, w.totalCost, Math.max(0.25, c.hDays));
    carryLiveResults.push({ ...c, ...w, annIfWin });
    console.log(
      `  ${c.side.padEnd(3)} ${c.ticker.padEnd(38)} (${c.cat.slice(0, 8).padEnd(8)}) avgPx=${w.avgPrice.toFixed(3)} ` +
      `ct=${Math.round(w.contracts).toLocaleString().padStart(8)} cap=$${Math.round(w.totalCost).toLocaleString().padStart(8)} ` +
      `netIfWin=$${w.netProfit.toFixed(2).padStart(8)} h=${c.hDays.toFixed(1)}d annIfWin=${(annIfWin * 100).toFixed(0).padStart(5)}%`,
    );
  }
}

// ---------- PART D: POLYMARKET US LIVE NEAR-CERTAIN DEPTH CHECK ----------
console.log("\n--- PART D: POLYMARKET US LIVE NEAR-CERTAIN & POTENTIALLY DECIDED DEPTH ---");
const PMUS_SLUGS = [
  { slug: "aachc-cfb-2026-11-28-mostrushtds-calhel", side: "NO" as const, hDays: 9.2, note: "Army QB (Army-Navy Dec 12)" },
  { slug: "cpc-btc-hit-h-w-2026-12-04-62500", side: "NO" as const, hDays: 0.9, note: "BTC >= $62.5k by Fri 5pm ET (spot ~$52k)" },
  { slug: "cpc-btc-hit-h-w-2026-12-04-65000", side: "NO" as const, hDays: 0.9, note: "BTC >= $65k by Fri 5pm ET (spot ~$52k)" },
  { slug: "cpc-btc-hit-h-w-2026-12-04-67500", side: "NO" as const, hDays: 0.9, note: "BTC >= $67.5k by Fri 5pm ET" },
  { slug: "aachc-ufc-lightw-2026-12-31-champ-jusgae", side: "YES" as const, hDays: 28.0, note: "UFC LW Champ Dec 31" },
  { slug: "aachc-ufc-welterw-2026-12-31-champ-islmak", side: "YES" as const, hDays: 28.0, note: "UFC WW Champ Dec 31" },
  { slug: "aachc-ufc-middlew-2026-12-31-champ-seastr", side: "YES" as const, hDays: 28.0, note: "UFC MW Champ Dec 31" },
];
const pmusResults: any[] = [];
for (const item of PMUS_SLUGS) {
  const bk = await fetchJsonPolite<any>(`https://gateway.polymarket.us/v1/markets/${encodeURIComponent(item.slug)}/book`, 250);
  const md = bk.json?.marketData;
  const bids = (md?.bids || []).map((x: any) => ({ price: Number(x.px?.value), size: Number(x.qty) })).filter((l: any) => l.size > 0).sort((a: any, b: any) => b.price - a.price);
  const asks = (md?.offers || []).map((x: any) => ({ price: Number(x.px?.value), size: Number(x.qty) })).filter((l: any) => l.size > 0).sort((a: any, b: any) => a.price - b.price);
  const levels = item.side === "YES" ? asks : bids.map((l: any) => ({ price: Math.round((1 - l.price) * 10000) / 10000, size: l.size }));
  let ct = 0, cost = 0, feeApi = 0, feeReb = 0;
  for (const lv of levels) {
    if (lv.price > 0.99 || lv.price < 0.90) break;
    const fA = 0.0695 * lv.price * (1 - lv.price);
    if (1 - lv.price - fA <= 0) break;
    ct += lv.size;
    cost += lv.price * lv.size;
    feeApi += fA * lv.size;
    feeReb += 0.0695 * 0.3 * lv.price * (1 - lv.price) * lv.size;
  }
  const netApi = ct - cost - feeApi;
  const netReb = ct - cost - feeReb;
  const annApi = ct > 0 ? simpleAnnualized(netApi, cost + feeApi, item.hDays) : 0;
  const annReb = ct > 0 ? simpleAnnualized(netReb, cost + feeReb, item.hDays) : 0;
  console.log(
    `  ${item.side.padEnd(3)} ${item.slug.padEnd(42)} | ct=${ct.toFixed(0).padStart(7)} avgPx=${(cost / Math.max(1e-9, ct)).toFixed(3)} | ` +
    `netApi=$${netApi.toFixed(2).padStart(7)} (${(annApi * 100).toFixed(0).padStart(4)}%) | netReb=$${netReb.toFixed(2).padStart(7)} (${(annReb * 100).toFixed(0).padStart(4)}%) | ${item.note}`,
  );
  pmusResults.push({ ...item, ct, avgPx: cost / Math.max(1e-9, ct), cost, netApi, netReb, annApi, annReb, cache: bk.headers.get("cf-cache-status") });
}

// ---------- PART E: HISTORICAL POST-AFTERNOON WEATHER HIGH TRADING (FINAL 1-6H BEFORE CLOSE) ----------
console.log("\n--- PART E: HISTORICAL POST-AFTERNOON WEATHER HIGHS (FINAL 1-6H BEFORE 06:00Z CLOSE, 60 DAYS) ---");
const wxSeries = ["KXHIGHNY", "KXHIGHCHI", "KXHIGHMIA"];
const lateWxObs: CalibrationObs[] = [];
const lateWxByCity: Record<string, CalibrationObs[]> = {};
for (const s of wxSeries) {
  const f = join(calDir, `${s}.json`);
  if (!existsSync(f)) continue;
  const ds = JSON.parse(readFileSync(f, "utf8"));
  lateWxByCity[s] = [];
  for (const m of ds.markets) {
    for (const [endTs, bid, ask] of m.candles) {
      const hrsLeft = (m.closeTs - endTs) / 3600;
      // Final 1 to 6 hours before 06:00Z close => 00:00Z to 05:00Z (7pm to midnight EST — AFTER daytime peak!)
      if (hrsLeft < 0.5 || hrsLeft > 6.5) continue;
      if (!(bid > 0 && ask < 1 && ask > bid)) continue;
      // Check near-certain side (ask or 1-bid in [0.93, 0.99])
      for (const [p, won] of [[ask, m.result === "yes"], [1 - bid, m.result === "no"]] as [number, boolean][]) {
        if (p >= 0.93 && p <= 0.995) {
          const obs = { clusterId: m.eventTicker, marketId: m.ticker, price: p, fee: kalshiUnitTakerFee(p, 1), won };
          lateWxObs.push(obs);
          lateWxByCity[s].push(obs);
        }
      }
    }
  }
}
for (const [label, arr] of [["ALL 3 CITIES POOLED", lateWxObs], ...wxSeries.map((s) => [s, lateWxByCity[s] ?? []] as [string, CalibrationObs[]])]) {
  const st = summarizeCalibrationCell(arr);
  if (!st) continue;
  // Average hold from 02:30Z to ~13:15Z NWS CLI settlement = ~10.75 hours = 0.45 days
  const ann = simpleAnnualized(st.meanNet, st.avgPrice + st.avgFee, 10.75 / 24);
  console.log(
    `  ${label.padEnd(20)} | n=${String(st.n).padStart(4)} mkts=${String(st.markets).padStart(3)} ev=${String(st.clusters).padStart(3)} | ` +
    `avgPx=${st.avgPrice.toFixed(4)} win=${(st.winRate * 100).toFixed(2)}% BE=${(st.breakEven * 100).toFixed(2)}% WLB=${(st.wilsonLower * 100).toFixed(2)}% | ` +
    `net=${st.meanNet >= 0 ? "+" : ""}${(st.meanNet * 100).toFixed(2)}c (evSE ${(st.clusterSe * 100).toFixed(2)}c, t=${st.tStat.toFixed(2)}) | ann(~10.75h)=${ann >= 0 ? "+" : ""}${(ann * 100).toFixed(0)}%`,
  );
}

writeFileSync(outFile, JSON.stringify({
  ts: new Date(nowMs).toISOString(),
  kalshiReqs,
  weatherReport,
  pastLive,
  carryLiveResults,
  pmusResults,
}, null, 2));
console.log(`\nSaved live audit to ${outFile} (Kalshi API requests: ${kalshiReqs})`);
