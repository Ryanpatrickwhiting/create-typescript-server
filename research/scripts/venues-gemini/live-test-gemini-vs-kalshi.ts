/**
 * Live Test 1: Synchronized live order-book comparison of Gemini Titan (CFTC DCM) vs Kalshi (CFTC DCM)
 * across Economics (Dec 2026 FOMC), Politics (2028 Pres/Nominations, Greenland), Crypto (live 15m BTC
 * & Dec 31 BTC strikes), and Sports (NBA/NCAAF/NFL moneylines).
 *
 * Read-only, unauthenticated public GET requests only.
 * Rate limits: >= 1,100 ms per Gemini request, >= 550 ms per Kalshi request, >= 5.5 s backoff on 429.
 * User-Agent: research-readonly/1.0
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { Level } from "../../src/types.js";
import { normalizeKalshiBook, type KalshiOrderbookResponse } from "../../src/venues/kalshi.js";
import { geminiTitanOrderFee, kalshiOrderFee, walkCrossVenueArb } from "../../src/venues-gemini/fees.js";

const DATA_DIR = "C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues";
const UNIVERSE_DIR = "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe";
const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const GEMINI_BASE = "https://api.gemini.com";
const UA = "research-readonly/1.0";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastKalshi = 0;
let lastGemini = 0;

async function fetchJson<T>(url: string, venue: "kalshi" | "gemini"): Promise<{ data: T; ts: number }> {
  const minGap = venue === "gemini" ? 1100 : 550;
  for (let attempt = 0; attempt < 4; attempt++) {
    const now = Date.now();
    const last = venue === "gemini" ? lastGemini : lastKalshi;
    const wait = minGap - (now - last);
    if (wait > 0) await sleep(wait);
    if (venue === "gemini") lastGemini = Date.now();
    else lastKalshi = Date.now();

    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (res.status === 429) {
      await sleep(5500 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const data = (await res.json()) as T;
    return { data, ts: Date.now() };
  }
  throw new Error(`Retries exhausted for ${url}`);
}

function extractGeminiText(desc: unknown): string {
  if (!desc) return "";
  if (typeof desc === "string") return desc;
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (typeof o.value === "string") parts.push(o.value);
    if (Array.isArray(o.content)) for (const c of o.content) walk(c);
  };
  walk(desc);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

interface PairSpec {
  category: string;
  label: string;
  geminiSymbol: string;
  kalshiTicker: string;
  kalshiSeries: string;
  geminiDesc: string;
  geminiTermsUrl: string;
  geminiExpiry: string;
  geminiVol: number;
}

// Load saved Gemini full universe + local Kalshi universe to map exact tickers
const gemUni = JSON.parse(await fs.readFile(path.join(DATA_DIR, "gemini-full-universe.json"), "utf8")) as {
  events: Array<{
    ticker: string;
    title: string;
    category: string;
    contracts: Array<{
      instrumentSymbol: string;
      label: string;
      ticker: string;
      description: unknown;
      termsAndConditionsUrl?: string;
      expiryDate?: string;
      volume?: string;
      prices?: { bestBid?: string; bestAsk?: string };
    }>;
  }>;
};

const kLines = (await fs.readFile(path.join(UNIVERSE_DIR, "kalshi.jsonl"), "utf8")).trim().split("\n");
const kEvents = kLines.map((l) => JSON.parse(l) as {
  event_ticker: string;
  series_ticker: string;
  title: string;
  markets: Array<{
    ticker: string;
    title: string;
    yes_sub_title?: string;
    close_time?: string;
    expected_expiration_time?: string;
    rules_primary?: string;
    rules_secondary?: string;
  }>;
});

const kByEvent = new Map(kEvents.map((e) => [e.event_ticker, e]));
const gemContractBySym = new Map<string, { eventTitle: string; c: typeof gemUni.events[0]["contracts"][0] }>();
for (const e of gemUni.events) {
  for (const c of e.contracts ?? []) {
    gemContractBySym.set(c.instrumentSymbol, { eventTitle: e.title, c });
  }
}

const pairs: PairSpec[] = [];
function addPair(category: string, label: string, geminiSymbol: string, kalshiTicker: string, kalshiSeries: string) {
  const g = gemContractBySym.get(geminiSymbol);
  if (!g) {
    console.log(`[SKIP] Gemini symbol not found: ${geminiSymbol}`);
    return;
  }
  pairs.push({
    category,
    label,
    geminiSymbol,
    kalshiTicker,
    kalshiSeries,
    geminiDesc: extractGeminiText(g.c.description),
    geminiTermsUrl: g.c.termsAndConditionsUrl ?? "",
    geminiExpiry: g.c.expiryDate ?? "",
    geminiVol: Number(g.c.volume || 0),
  });
}

// 1. Economics: Dec 2026 FOMC (discover live Kalshi KXFEDDECISION-26DEC tickers directly)
const fomcLive = await fetchJson<{ markets: Array<{ ticker: string; yes_sub_title: string }> }>(
  `${KALSHI_BASE}/markets?event_ticker=KXFEDDECISION-26DEC&limit=20`,
  "kalshi",
);
const findK = (mkts: Array<{ ticker: string; yes_sub_title?: string; title?: string }>, rx: RegExp) =>
  mkts.find((m) => rx.test(`${m.ticker} ${m.yes_sub_title ?? ""} ${m.title ?? ""}`))?.ticker;

const fomcH25 = findK(fomcLive.data.markets, /-H25$/i);
const fomcH26 = findK(fomcLive.data.markets, /-H26$/i);
const fomcH0 = findK(fomcLive.data.markets, /-H0$/i);
if (fomcH25) addPair("Economics", "Dec 2026 FOMC: Hike 25 bps", "GEMI-FED261211-HIKE25", fomcH25, "KXFEDDECISION");
if (fomcH26) addPair("Economics", "Dec 2026 FOMC: Hike >25 bps", "GEMI-FED261211-HIKEGT25", fomcH26, "KXFEDDECISION");
if (fomcH0) addPair("Economics", "Dec 2026 FOMC: Maintain rate", "GEMI-FED261211-MAINTAIN", fomcH0, "KXFEDDECISION");

// 2. Politics: 2028 Pres / Rep Nom / Dem Nom / Greenland
const polMappings: Array<[string, string, string, string, RegExp]> = [
  ["2028 Rep Nom: JD Vance", "GEMI-REPNOM2028-REPNOM2028JDVANCE", "KXPRESNOMR-28", "KXPRESNOMR", /Vance/i],
  ["2028 Rep Nom: Marco Rubio", "GEMI-REPNOM2028-REPNOM2028MARCORUBIO", "KXPRESNOMR-28", "KXPRESNOMR", /Rubio/i],
  ["2028 Rep Nom: Ron DeSantis", "GEMI-REPNOM2028-REPNOM2028RONDESANTIS", "KXPRESNOMR-28", "KXPRESNOMR", /DeSantis/i],
  ["2028 Rep Nom: Donald Trump", "GEMI-REPNOM2028-REPNOM2028DONALDJTRUMP", "KXPRESNOMR-28", "KXPRESNOMR", /Donald Trump$/i],
  ["2028 Dem Nom: Jon Ossoff", "GEMI-DEMNOM2028-DEMNOM28OSS", "KXPRESNOMD-28", "KXPRESNOMD", /Ossoff/i],
  ["2028 Dem Nom: AOC", "GEMI-DEMNOM2028-DEMNOM28AOC", "KXPRESNOMD-28", "KXPRESNOMD", /Ocasio-Cortez/i],
  ["2028 Dem Nom: Gavin Newsom", "GEMI-DEMNOM2028-DEMNOM28NEWSOM", "KXPRESNOMD-28", "KXPRESNOMD", /Newsom/i],
  ["2028 Dem Nom: Kamala Harris", "GEMI-DEMNOM2028-DEMNOM28HARRIS", "KXPRESNOMD-28", "KXPRESNOMD", /Kamala Harris/i],
  ["2028 Pres Winner: Jon Ossoff", "GEMI-PRES2028-OSSOFF", "KXPRESPERSON-28", "KXPRESPERSON", /Ossoff/i],
  ["2028 Pres Winner: Marco Rubio", "GEMI-PRES2028-RUBIO", "KXPRESPERSON-28", "KXPRESPERSON", /Rubio/i],
  ["2028 Pres Winner: JD Vance", "GEMI-PRES2028-VANCE", "KXPRESPERSON-28", "KXPRESPERSON", /Vance/i],
  ["2028 Pres Winner: Gavin Newsom", "GEMI-PRES2028-NEWSOM", "KXPRESPERSON-28", "KXPRESPERSON", /Newsom/i],
  ["US buys Greenland before Jan 20, 2029", "GEMI-BUYGREEN-B4JAN202026", "KXGREENLAND-29", "KXGREENLAND", /Greenland/i],
];
for (const [label, gSym, kEv, kSer, rx] of polMappings) {
  const ev = kByEvent.get(kEv);
  const kt = ev ? findK(ev.markets, rx) : undefined;
  if (kt) addPair("Politics", label, gSym, kt, kSer);
  else console.log(`[SKIP] Kalshi match missing for ${label} (${kEv})`);
}

// 3. Crypto: Live 15-min BTC Up/Down right now + Dec 31 BTC year-end strikes (KXBTCY, 0% Kalshi fee!)
const liveBtc15mK = await fetchJson<{ markets: Array<{ ticker: string; close_time: string; title: string }> }>(
  `${KALSHI_BASE}/markets?series_ticker=KXBTC15M&status=open&limit=5`,
  "kalshi",
);
const liveBtc15mG = await fetchJson<{ data: Array<{ ticker: string; title: string; contracts: Array<{ instrumentSymbol: string; label: string; description: unknown; expiryDate?: string; volume?: string; termsAndConditionsUrl?: string }> }> }>(
  `${GEMINI_BASE}/v1/prediction-markets/events?status=active&category=Crypto&limit=50`,
  "gemini",
);
for (const km of liveBtc15mK.data.markets ?? []) {
  const closeMs = Date.parse(km.close_time);
  const gEv = (liveBtc15mG.data.data ?? []).find((e) => {
    if (!/^BTC15M/.test(e.ticker)) return false;
    const c0 = e.contracts?.[0];
    return c0?.expiryDate && Math.abs(Date.parse(c0.expiryDate) - closeMs) <= 65_000;
  });
  if (gEv && gEv.contracts?.[0]) {
    const c = gEv.contracts[0];
    pairs.push({
      category: "Crypto-15m",
      label: `Live BTC 15m Up (${km.close_time})`,
      geminiSymbol: c.instrumentSymbol,
      kalshiTicker: km.ticker,
      kalshiSeries: "KXBTC15M",
      geminiDesc: extractGeminiText(c.description),
      geminiTermsUrl: c.termsAndConditionsUrl ?? "",
      geminiExpiry: c.expiryDate ?? km.close_time,
      geminiVol: Number(c.volume || 0),
    });
    break;
  }
}

// BTC Dec 31 strikes (note: verify rules — Gemini BTC2612312200 is 5pm EST Dec 31 vs Kalshi KXBTCY Jan 1 00:00 EST! Flagged in rule audit!)
const kBtcy = kByEvent.get("KXBTCY-27JAN0100");
if (kBtcy) {
  for (const strike of [45000, 50000, 52500, 55000]) {
    const gSym = `GEMI-BTC2612312200-HI${strike}`;
    const km = kBtcy.markets.find((m) => m.ticker.includes(`T${strike - 0.01}`) || m.yes_sub_title?.includes(strike.toLocaleString()));
    if (km && gemContractBySym.has(gSym)) {
      addPair("Crypto-YE", `BTC Dec 31 >= $${strike.toLocaleString()}`, gSym, km.ticker, "KXBTCY");
    }
  }
}

// 4. Sports: High-volume NBA, NCAAF, NFL moneylines (exact team & date match)
const sportsPairs: Array<[string, string, string, string]> = [
  ["NBA 12/04: Philadelphia (at Atlanta)", "GEMI-NBA-2612050000-PHI-ATL-M-PHI", "KXNBAGAME-26DEC04PHIATL-PHI", "KXNBAGAME"],
  ["NBA 12/04: Atlanta (vs Philadelphia)", "GEMI-NBA-2612050000-PHI-ATL-M-ATL", "KXNBAGAME-26DEC04PHIATL-ATL", "KXNBAGAME"],
  ["NBA 12/05: Boston (at Detroit)", "GEMI-NBA-2612060030-BOS-DET-M-BOS", "KXNBAGAME-26DEC05BOSDET-BOS", "KXNBAGAME"],
  ["NCAAF 12/04: Utah (vs Texas Tech)", "GEMI-NCAAF-2612050100-TTU-UTA-M-UTA", "KXNCAAFGAME-26DEC04TTUUTAH-UTAH", "KXNCAAFGAME"],
  ["NCAAF 12/05: Georgia (vs Texas)", "GEMI-NCAAF-2612052100-TEX-UGA-M-UGA", "KXNCAAFGAME-26DEC05TEXUGA-UGA", "KXNCAAFGAME"],
  ["NFL 12/06: Cincinnati (vs Cleveland)", "GEMI-NFL-2612061800-CIN-CLE-M-CIN", "KXNFLGAME-26DEC06CLECIN-CIN", "KXNFLGAME"],
  ["NFL 12/06: San Francisco (vs NYG)", "GEMI-NFL-2612061800-SF-NYG-M-SF", "KXNFLGAME-26DEC06NYGSF-SF", "KXNFLGAME"],
  ["NFL 12/06: Chicago (vs Jacksonville)", "GEMI-NFL-2612061800-JAX-CHI-M-CHI", "KXNFLGAME-26DEC06JAXCHI-CHI", "KXNFLGAME"],
  ["NFL 12/06: Detroit (vs Atlanta)", "GEMI-NFL-2612061800-DET-ATL-M-DET", "KXNFLGAME-26DEC06ATLDET-DET", "KXNFLGAME"],
];
// Verify exact Kalshi ticker from local kalshi.jsonl (handles home/away ordering automatically!)
for (const [label, gSym, fallbackK, kSer] of sportsPairs) {
  const gInfo = gemContractBySym.get(gSym);
  if (!gInfo) continue;
  const parts = gSym.split("-"); // GEMI-NFL-2612061800-CIN-CLE-M-CIN
  const team = parts[parts.length - 1]!;
  const t1 = parts[3]!;
  const t2 = parts[4]!;
  const matchedEvent = kEvents.find(
    (e) =>
      e.series_ticker === kSer &&
      (e.event_ticker.includes(t1) || e.event_ticker.includes(t1.slice(0, 3))) &&
      (e.event_ticker.includes(t2) || e.event_ticker.includes(t2.slice(0, 3))) &&
      /26DEC0[4567]/.test(e.event_ticker),
  );
  const km = matchedEvent?.markets.find((m) => m.ticker.endsWith(`-${team}`) || m.ticker.includes(`-${team.slice(0, 3)}`));
  if (km) {
    addPair("Sports", label, gSym, km.ticker, kSer);
  } else {
    console.log(`[SKIP] Sports Kalshi ticker not in snapshot for ${label} (tried ${fallbackK})`);
  }
}

console.log(`Prepared ${pairs.length} matched Gemini Titan vs Kalshi pairs. Fetching live series metadata + synchronized books...`);

// Fetch Kalshi series fee metadata once per unique series
const seriesFees = new Map<string, { feeType: string; feeMultiplier: number }>();
for (const ser of new Set(pairs.map((p) => p.kalshiSeries))) {
  const r = await fetchJson<{ series: { fee_type?: string; fee_multiplier?: number } }>(`${KALSHI_BASE}/series/${ser}`, "kalshi");
  seriesFees.set(ser, {
    feeType: r.data.series.fee_type ?? "quadratic",
    feeMultiplier: Number(r.data.series.fee_multiplier ?? 1),
  });
}
console.log("Series fees:", Object.fromEntries(seriesFees));

// Synchronized live fetch per pair
interface PairResult {
  category: string;
  label: string;
  geminiSymbol: string;
  kalshiTicker: string;
  kalshiSeries: string;
  kalshiFeeMult: number;
  capturedAt: string;
  skewMs: number;
  daysToExpiry: number | null;
  kalshiBBO: { bid: number | null; bidSize: number; ask: number | null; askSize: number; spread: number | null };
  geminiBBO: { bid: number | null; bidSize: number; ask: number | null; askSize: number; spread: number | null; serverTs: number | null };
  geminiVol: number;
  kalshiVol: number;
  takerTaker: ReturnType<typeof walkCrossVenueArb>["best"];
  makerOnGemini: ReturnType<typeof walkCrossVenueArb>["best"];
  bestGrossEdgeCents: number;
  kalshiRulesPrimary: string;
  kalshiRulesSecondary: string;
  geminiDescription: string;
  geminiTermsUrl: string;
}

const results: PairResult[] = [];
for (const p of pairs) {
  try {
    // 1. Fetch Kalshi market metadata (rules, expiration, volume) first
    const kmRes = await fetchJson<{ market: Record<string, unknown> }>(`${KALSHI_BASE}/markets/${encodeURIComponent(p.kalshiTicker)}`, "kalshi");
    const km = kmRes.data.market;

    // 2. Pace Gemini & Kalshi, then fetch BOTH live orderbooks concurrently!
    const waitG = Math.max(0, 1100 - (Date.now() - lastGemini));
    const waitK = Math.max(0, 550 - (Date.now() - lastKalshi));
    const waitBoth = Math.max(waitG, waitK);
    if (waitBoth > 0) await sleep(waitBoth);

    const tReq = Date.now();
    lastGemini = tReq;
    lastKalshi = tReq;

    const [kBookRes, gBookRes] = await Promise.all([
      fetch(`${KALSHI_BASE}/markets/${encodeURIComponent(p.kalshiTicker)}/orderbook`, {
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": UA },
      }).then(async (r) => {
        if (!r.ok) throw new Error(`Kalshi book HTTP ${r.status}`);
        return { data: (await r.json()) as KalshiOrderbookResponse, ts: Date.now() };
      }),
      fetch(`${GEMINI_BASE}/v1/book/${encodeURIComponent(p.geminiSymbol)}`, {
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": UA },
      }).then(async (r) => {
        if (!r.ok) throw new Error(`Gemini book HTTP ${r.status}`);
        return {
          data: (await r.json()) as {
            bids?: Array<{ price: string; amount: string; timestamp?: string }>;
            asks?: Array<{ price: string; amount: string; timestamp?: string }>;
          },
          ts: Date.now(),
        };
      }),
    ]);

    const kBook = normalizeKalshiBook(p.kalshiTicker, kBookRes.data, kBookRes.ts);
    const gBids: Level[] = (gBookRes.data.bids ?? [])
      .map((l) => ({ price: Number(l.price), size: Number(l.amount) }))
      .filter((l) => l.price > 0 && l.price < 1 && l.size > 0)
      .sort((a, b) => b.price - a.price);
    const gAsks: Level[] = (gBookRes.data.asks ?? [])
      .map((l) => ({ price: Number(l.price), size: Number(l.amount) }))
      .filter((l) => l.price > 0 && l.price < 1 && l.size > 0)
      .sort((a, b) => a.price - b.price);

    const gServerTs = gBookRes.data.bids?.[0]?.timestamp
      ? Number(gBookRes.data.bids[0].timestamp)
      : gBookRes.data.asks?.[0]?.timestamp
        ? Number(gBookRes.data.asks[0].timestamp)
        : null;

    const expIso = String(km.expected_expiration_time ?? km.close_time ?? p.geminiExpiry ?? "");
    const expMs = Date.parse(expIso);
    const daysToExpiry = Number.isFinite(expMs) && expMs > Date.now() ? (expMs - Date.now()) / 86_400_000 : null;

    const kFeeMeta = seriesFees.get(p.kalshiSeries) ?? { feeType: "quadratic", feeMultiplier: 1 };
    const tt = walkCrossVenueArb({
      asksA: kBook.yesAsks,
      bidsA: kBook.yesBids,
      asksB: gAsks,
      bidsB: gBids,
      feeA: (f) => kalshiOrderFee(f, kFeeMeta.feeMultiplier, "taker"),
      feeB: (f) => geminiTitanOrderFee(f, "taker"),
      daysToExpiry,
    });
    const mk = walkCrossVenueArb({
      asksA: kBook.yesAsks,
      bidsA: kBook.yesBids,
      asksB: gAsks,
      bidsB: gBids,
      feeA: (f) => kalshiOrderFee(f, kFeeMeta.feeMultiplier, "taker"),
      feeB: (f) => geminiTitanOrderFee(f, "maker"),
      daysToExpiry,
    });

    const kBid = kBook.yesBids[0]?.price ?? null;
    const kAsk = kBook.yesAsks[0]?.price ?? null;
    const gBid = gBids[0]?.price ?? null;
    const gAsk = gAsks[0]?.price ?? null;
    const gross1 = kAsk !== null && gBid !== null ? (gBid - kAsk) * 100 : -100;
    const gross2 = gAsk !== null && kBid !== null ? (kBid - gAsk) * 100 : -100;
    const bestGrossEdgeCents = Math.max(gross1, gross2);

    const rec: PairResult = {
      category: p.category,
      label: p.label,
      geminiSymbol: p.geminiSymbol,
      kalshiTicker: p.kalshiTicker,
      kalshiSeries: p.kalshiSeries,
      kalshiFeeMult: kFeeMeta.feeMultiplier,
      capturedAt: new Date(kBookRes.ts).toISOString(),
      skewMs: Math.abs(kBookRes.ts - gBookRes.ts),
      daysToExpiry,
      kalshiBBO: {
        bid: kBid,
        bidSize: kBook.yesBids[0]?.size ?? 0,
        ask: kAsk,
        askSize: kBook.yesAsks[0]?.size ?? 0,
        spread: kBid !== null && kAsk !== null ? Math.round((kAsk - kBid) * 10000) / 100 : null,
      },
      geminiBBO: {
        bid: gBid,
        bidSize: gBids[0]?.size ?? 0,
        ask: gAsk,
        askSize: gAsks[0]?.size ?? 0,
        spread: gBid !== null && gAsk !== null ? Math.round((gAsk - gBid) * 10000) / 100 : null,
        serverTs: gServerTs,
      },
      geminiVol: p.geminiVol,
      kalshiVol: Number(km.volume_fp ?? km.volume ?? 0),
      takerTaker: tt.best,
      makerOnGemini: mk.best,
      bestGrossEdgeCents,
      kalshiRulesPrimary: String(km.rules_primary ?? ""),
      kalshiRulesSecondary: String(km.rules_secondary ?? ""),
      geminiDescription: p.geminiDesc,
      geminiTermsUrl: p.geminiTermsUrl,
    };
    results.push(rec);

    const fmtPx = (x: number | null) => (x === null ? "  -  " : x.toFixed(2).padStart(5));
    console.log(
      `[${p.category.padEnd(10)}] ${p.label.padEnd(36)} | K ${fmtPx(kBid)}/${fmtPx(kAsk)} | G ${fmtPx(gBid)}/${fmtPx(gAsk)} | skew=${String(rec.skewMs).padStart(3)}ms | gross=${bestGrossEdgeCents.toFixed(1).padStart(5)}c | netTT=$${tt.best.netProfit.toFixed(2)} (${tt.best.contracts.toFixed(0)}ct) | netMK=$${mk.best.netProfit.toFixed(2)}`,
    );
  } catch (err) {
    console.log(`[ERR] ${p.label}: ${(err as Error).message}`);
  }
}

await fs.writeFile(
  path.join(DATA_DIR, "live-test-gemini.json"),
  JSON.stringify(
    {
      ranAt: new Date().toISOString(),
      pairCount: results.length,
      netPositiveTakerTaker: results.filter((r) => r.takerTaker.netProfit > 0).length,
      netPositiveAbove20And15Pct: results.filter(
        (r) => r.takerTaker.netProfit >= 20 && (r.takerTaker.annualizedPct ?? 0) >= 15,
      ).length,
      results,
    },
    null,
    2,
  ),
);

console.log(`\nDone: ${results.length} pairs tested live. Net > 0 (taker+taker): ${results.filter((r) => r.takerTaker.netProfit > 0).length}, >= $20 & >= 15% ann: ${results.filter((r) => r.takerTaker.netProfit >= 20 && (r.takerTaker.annualizedPct ?? 0) >= 15).length}`);
