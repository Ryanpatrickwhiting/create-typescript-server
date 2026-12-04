/**
 * Live Test 2: Synchronized live comparison of PredictIt (CFTC No-Action / Aristotle) vs Kalshi (CFTC DCM)
 * across overlapping 2026-2028 US and international political markets.
 *
 * Uses exact asymmetric PredictIt 10% profit-only fee (0% on loss; 0% withdrawal fee; $3,500 per-contract cap)
 * with exact state-invariant hedge ratio h = 0.90 + 0.10 * piPrice, plus exact Kalshi series fees and live order books.
 * Fetches full rule text from BOTH venues (PredictIt /api/Market/{id} & Kalshi /markets/{ticker}).
 *
 * Read-only, unauthenticated public GET only. Spacing >= 1.1s PredictIt, >= 0.55s Kalshi.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { normalizeKalshiBook, type KalshiOrderbookResponse } from "../../src/venues/kalshi.js";
import { evalPredictItArb } from "../../src/venues-gemini/fees.js";

const DATA_DIR = "C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues";
const UNIVERSE_DIR = "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe";
const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const PI_BASE = "https://www.predictit.org";
const UA = "research-readonly/1.0";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastK = 0;
let lastPI = 0;

async function getJ<T>(url: string, venue: "kalshi" | "pi"): Promise<{ data: T; ts: number }> {
  const gap = venue === "pi" ? 1100 : 550;
  for (let i = 0; i < 4; i++) {
    const last = venue === "pi" ? lastPI : lastK;
    const w = gap - (Date.now() - last);
    if (w > 0) await sleep(w);
    if (venue === "pi") lastPI = Date.now();
    else lastK = Date.now();
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 429) {
      await sleep(5500 * (i + 1));
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return { data: (await res.json()) as T, ts: Date.now() };
  }
  throw new Error(`Retries exhausted ${url}`);
}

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
    yes_bid_dollars?: string;
    yes_ask_dollars?: string;
    rules_primary?: string;
  }>;
});

// Check what Kalshi events match short-dated PredictIt markets (LA-06, LA-05, RCP Dec 9, France 2027, Clarity Act, Chicago Mayor, Greenland 2026, Trump leaves early, 2028 Party, 2028 House/Senate)
const probes: Array<[string, RegExp]> = [
  ["LA-06", /LA06|LA-06|LOUISIANA.*6/i],
  ["LA-05", /LA05|LA-05|LOUISIANA.*5/i],
  ["RCP Trump Approval", /APPROV|RCP/i],
  ["France 2027 Pres", /FRENCH|FRANCE.*PRES|MACRON|LE PEN/i],
  ["2028 Pres Party", /KXPRESPARTY|PARTY.*2028|WIN.*PRESIDENCY/i],
  ["Chicago Mayor", /CHICAGO.*MAYOR|KXMAYORCHI/i],
  ["Israel PM", /ISRAEL.*PRIME|KXISRAEL/i],
  ["Trump leaves early", /TRUMP.*LEAVE|KXTRUMPOUT|TERM.*EARLY/i],
  ["Impeach 2026", /IMPEACH/i],
  ["Pardon Musk/Maduro", /PARDON.*MUSK|PARDON.*MADURO/i],
  ["2028 House/Senate", /KXCONTROLH|KXCONTROLS|HOUSE.*2028|SENATE.*2028/i],
];
console.log("=== KALSHI DISCOVERY FOR PREDICTIT OVERLAPS ===");
for (const [lbl, rx] of probes) {
  const hits = kEvents.filter((e) => rx.test(`${e.series_ticker} ${e.event_ticker} ${e.title}`));
  console.log(`  ${lbl}: ${hits.length} -> ${hits.slice(0, 4).map((h) => `${h.event_ticker}(${h.title.slice(0, 45)})`).join("; ")}`);
}

// Fetch fresh PredictIt full market snapshot
const piAll = await getJ<{
  markets: Array<{
    id: number;
    name: string;
    shortName: string;
    url: string;
    contracts: Array<{
      id: number;
      name: string;
      shortName: string;
      status: string;
      lastTradePrice: number | null;
      bestBuyYesCost: number | null;
      bestBuyNoCost: number | null;
      bestSellYesCost: number | null;
      bestSellNoCost: number | null;
    }>;
  }>;
}>(`${PI_BASE}/api/marketdata/all/`, "pi");
const piById = new Map(piAll.data.markets.map((m) => [m.id, m]));
const kByEvent = new Map(kEvents.map((e) => [e.event_ticker, e]));

interface MatchSpec {
  group: string;
  label: string;
  piMarketId: number;
  piContractMatch: RegExp;
  kTicker: string;
  kSeries: string;
}

const specs: MatchSpec[] = [];
function addIfFound(group: string, label: string, piMarketId: number, piContractMatch: RegExp, kEvTicker: string, kMktMatch: RegExp) {
  const ev = kByEvent.get(kEvTicker);
  const km = ev?.markets.find((m) => kMktMatch.test(`${m.ticker} ${m.yes_sub_title ?? ""} ${m.title ?? ""}`));
  if (km && piById.has(piMarketId)) {
    specs.push({ group, label, piMarketId, piContractMatch, kTicker: km.ticker, kSeries: ev!.series_ticker });
  }
}

// 1. Flagship 2028 Politics (tightest spreads on PredictIt)
addIfFound("2028 Rep Nom", "2028 Rep Nom: JD Vance", 8152, /Vance/i, "KXPRESNOMR-28", /Vance/i);
addIfFound("2028 Rep Nom", "2028 Rep Nom: Marco Rubio", 8152, /Rubio/i, "KXPRESNOMR-28", /Rubio/i);
addIfFound("2028 Rep Nom", "2028 Rep Nom: Ron DeSantis", 8152, /DeSantis/i, "KXPRESNOMR-28", /DeSantis/i);
addIfFound("2028 Dem Nom", "2028 Dem Nom: Jon Ossoff", 8153, /Ossoff/i, "KXPRESNOMD-28", /Ossoff/i);
addIfFound("2028 Dem Nom", "2028 Dem Nom: AOC", 8153, /Ocasio-Cortez/i, "KXPRESNOMD-28", /Ocasio-Cortez/i);
addIfFound("2028 Dem Nom", "2028 Dem Nom: Gavin Newsom", 8153, /Newsom/i, "KXPRESNOMD-28", /Newsom/i);
addIfFound("2028 Dem Nom", "2028 Dem Nom: Kamala Harris", 8153, /Harris/i, "KXPRESNOMD-28", /Kamala Harris/i);
addIfFound("2028 Dem Nom", "2028 Dem Nom: Josh Shapiro", 8153, /Shapiro/i, "KXPRESNOMD-28", /Shapiro/i);
addIfFound("2028 Dem Nom", "2028 Dem Nom: Pete Buttigieg", 8153, /Buttigieg/i, "KXPRESNOMD-28", /Buttigieg/i);
addIfFound("2028 Pres", "2028 Pres Winner: Jon Ossoff", 8171, /Ossoff/i, "KXPRESPERSON-28", /Ossoff/i);
addIfFound("2028 Pres", "2028 Pres Winner: Marco Rubio", 8171, /Rubio/i, "KXPRESPERSON-28", /Rubio/i);
addIfFound("2028 Pres", "2028 Pres Winner: JD Vance", 8171, /Vance/i, "KXPRESPERSON-28", /Vance/i);
addIfFound("2028 Pres", "2028 Pres Winner: Gavin Newsom", 8171, /Newsom/i, "KXPRESPERSON-28", /Newsom/i);

// Dynamic matches for short-dated 2026-2027 & party markets discovered above
const kParty28 = kEvents.find((e) => /2028.*presidential.*party|winning party.*2028|which party.*presiden.*2028/i.test(e.title) || /KXPRESPARTY-28/i.test(e.event_ticker));
if (kParty28) {
  addIfFound("2028 Party", "2028 Pres Party: Democratic", 8181, /Democratic/i, kParty28.event_ticker, /Dem/i);
  addIfFound("2028 Party", "2028 Pres Party: Republican", 8181, /Republican/i, kParty28.event_ticker, /Rep/i);
}
const kGreen26 = kByEvent.get("KXGREENLAND-29");
if (kGreen26) addIfFound("2026 Politics", "US purchases some of Greenland in 2026", 8491, /.*/, "KXGREENLAND-29", /-27$/);

const kFrance = kEvents.find((e) => /french presidential|president of france/i.test(e.title) && /2027|next/i.test(e.title));
if (kFrance) {
  addIfFound("2027 France", "French Pres 2027: Marine Le Pen", 8766, /Le Pen/i, kFrance.event_ticker, /Le Pen/i);
  addIfFound("2027 France", "French Pres 2027: Jordan Bardella", 8766, /Bardella/i, kFrance.event_ticker, /Bardella/i);
  addIfFound("2027 France", "French Pres 2027: Jean-Luc Mélenchon", 8766, /M[eé]lenchon/i, kFrance.event_ticker, /M[eé]lenchon/i);
}

const kChiMayor = kEvents.find((e) => /chicago.*mayor/i.test(e.title));
if (kChiMayor) {
  const piChi = piById.get(9112);
  for (const c of (piChi?.contracts ?? []).slice(0, 3)) {
    const surname = c.name.split(/\s+/).pop()!;
    addIfFound("2027 Chicago", `Chicago Mayor 2027: ${c.name}`, 9112, new RegExp(surname, "i"), kChiMayor.event_ticker, new RegExp(surname, "i"));
  }
}

const kLa6 = kEvents.find((e) => /louisiana.*6|LA-?0?6/i.test(`${e.event_ticker} ${e.title}`));
if (kLa6) {
  addIfFound("2026 LA-06", "2026 LA-06 House: Democratic", 9101, /Democratic/i, kLa6.event_ticker, /Dem/i);
  addIfFound("2026 LA-06", "2026 LA-06 House: Republican", 9101, /Republican/i, kLa6.event_ticker, /Rep/i);
}

const kLa5 = kEvents.find((e) => /louisiana.*5|LA-?0?5/i.test(`${e.event_ticker} ${e.title}`));
if (kLa5) {
  addIfFound("2026 LA-05", "2026 LA-05 House: Democratic", 9110, /Democratic/i, kLa5.event_ticker, /Dem/i);
}

const kIsrael = kEvents.find((e) => /next.*prime minister.*israel|israel.*prime minister/i.test(e.title));
if (kIsrael) {
  addIfFound("2026 Israel", "Next Israeli PM: Eisenkot", 8643, /Eisenkot/i, kIsrael.event_ticker, /Eisenkot/i);
  addIfFound("2026 Israel", "Next Israeli PM: Bennett", 8643, /Bennett/i, kIsrael.event_ticker, /Bennett/i);
  addIfFound("2026 Israel", "Next Israeli PM: Netanyahu", 8643, /Netanyahu/i, kIsrael.event_ticker, /Netanyahu/i);
}

const kRcp = kEvents.find((e) => /realclearpolitics|rcp.*approval|trump.*approval/i.test(e.title));
if (kRcp) console.log("Found Kalshi RCP/Approval event:", kRcp.event_ticker, kRcp.title, kRcp.markets.slice(0, 4).map((m) => m.ticker));

console.log(`\nPrepared ${specs.length} matched PredictIt vs Kalshi contracts.`);

// Fetch PredictIt rule texts once per unique PI marketId, and Kalshi series fees once per unique series
const piRules = new Map<number, string>();
for (const mid of new Set(specs.map((s) => s.piMarketId))) {
  const r = await getJ<{ rule?: string; dateEndString?: string }>(`${PI_BASE}/api/Market/${mid}`, "pi");
  piRules.set(mid, (r.data.rule ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

const kSeriesFees = new Map<string, number>();
for (const ser of new Set(specs.map((s) => s.kSeries))) {
  const r = await getJ<{ series: { fee_multiplier?: number } }>(`${KALSHI_BASE}/series/${ser}`, "kalshi");
  kSeriesFees.set(ser, Number(r.data.series.fee_multiplier ?? 1));
}

// Synchronized live comparison: fetch PredictIt /api/marketdata/markets/{id} and Kalshi /orderbook concurrently!
const results = [];
for (const s of specs) {
  try {
    const kmRes = await getJ<{ market: Record<string, unknown> }>(`${KALSHI_BASE}/markets/${encodeURIComponent(s.kTicker)}`, "kalshi");
    const km = kmRes.data.market;

    const wBoth = Math.max(0, 1100 - (Date.now() - lastPI), 550 - (Date.now() - lastK));
    if (wBoth > 0) await sleep(wBoth);
    lastPI = Date.now();
    lastK = Date.now();

    const [kBookRes, piMktRes] = await Promise.all([
      fetch(`${KALSHI_BASE}/markets/${encodeURIComponent(s.kTicker)}/orderbook`, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } }).then(async (r) => ({
        d: (await r.json()) as KalshiOrderbookResponse,
        ts: Date.now(),
      })),
      fetch(`${PI_BASE}/api/marketdata/markets/${s.piMarketId}`, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } }).then(async (r) => ({
        d: (await r.json()) as {
          id: number;
          name: string;
          contracts: Array<{
            id: number;
            name: string;
            bestBuyYesCost: number | null;
            bestBuyNoCost: number | null;
            bestSellYesCost: number | null;
            bestSellNoCost: number | null;
            lastTradePrice: number | null;
          }>;
        },
        ts: Date.now(),
      })),
    ]);

    const kBook = normalizeKalshiBook(s.kTicker, kBookRes.d, kBookRes.ts);
    const piC = piMktRes.d.contracts.find((c) => s.piContractMatch.test(c.name));
    if (!piC) continue;

    const kBid = kBook.yesBids[0]?.price ?? null;
    const kAsk = kBook.yesAsks[0]?.price ?? null;
    const kBidSz = kBook.yesBids[0]?.size ?? 0;
    const kAskSz = kBook.yesAsks[0]?.size ?? 0;
    const piBuyYes = piC.bestBuyYesCost;
    const piBuyNo = piC.bestBuyNoCost;
    const kMult = kSeriesFees.get(s.kSeries) ?? 1;

    const expIso = String(km.expected_expiration_time ?? km.close_time ?? "");
    const expMs = Date.parse(expIso);
    const days = Number.isFinite(expMs) && expMs > Date.now() ? (expMs - Date.now()) / 86_400_000 : null;

    // Direction 1: Buy YES on PredictIt (piBuyYes) + Buy NO on Kalshi (1 - kBid)
    const d1 =
      piBuyYes !== null && kBid !== null
        ? evalPredictItArb({
            direction: "buyPI_yes_buyOther_no",
            piPrice: piBuyYes,
            otherPrice: Math.round((1 - kBid) * 10000) / 10000,
            otherFeeRate: 0.07 * kMult,
            piCapDollars: 3500,
            daysToExpiry: days,
          })
        : null;

    // Direction 2: Buy NO on PredictIt (piBuyNo) + Buy YES on Kalshi (kAsk)
    const d2 =
      piBuyNo !== null && kAsk !== null
        ? evalPredictItArb({
            direction: "buyPI_no_buyOther_yes",
            piPrice: piBuyNo,
            otherPrice: kAsk,
            otherFeeRate: 0.07 * kMult,
            piCapDollars: 3500,
            daysToExpiry: days,
          })
        : null;

    const best =
      d1 && d2
        ? d1.netProfitPerPiShareOptimal >= d2.netProfitPerPiShareOptimal
          ? d1
          : d2
        : (d1 ?? d2);

    const row = {
      group: s.group,
      label: s.label,
      piMarketId: s.piMarketId,
      piContractId: piC.id,
      piContractName: piC.name,
      kTicker: s.kTicker,
      kFeeMult: kMult,
      capturedAt: new Date(kBookRes.ts).toISOString(),
      skewMs: Math.abs(kBookRes.ts - piMktRes.ts),
      daysToExpiry: days,
      kalshiBBO: { bid: kBid, bidSz: kBidSz, ask: kAsk, askSz: kAskSz },
      predictItQuotes: { buyYes: piBuyYes, buyNo: piBuyNo, sellYes: piC.bestSellYesCost, sellNo: piC.bestSellNoCost, last: piC.lastTradePrice },
      best,
      d1,
      d2,
      piRule: piRules.get(s.piMarketId) ?? "",
      kalshiRulePrimary: String(km.rules_primary ?? ""),
      kalshiRuleSecondary: String(km.rules_secondary ?? ""),
    };
    results.push(row);

    console.log(
      `[${s.group.padEnd(12)}] ${s.label.padEnd(32)} | K ${kBid?.toFixed(2) ?? "-"}/${kAsk?.toFixed(2) ?? "-"} | PI buyY=${piBuyYes?.toFixed(2) ?? "-"} buyN=${piBuyNo?.toFixed(2) ?? "-"} | skew=${row.skewMs}ms | gross=${((best?.grossEdgePerShare ?? -1) * 100).toFixed(1)}c | netOpt=${((best?.netProfitPerPiShareOptimal ?? -1) * 100).toFixed(2)}c/sh | capMax=$${(best?.maxNetDollarsAtCap ?? 0).toFixed(2)} (ann=${best?.annualizedPct?.toFixed(1) ?? "-"}%)`,
    );
  } catch (e) {
    console.log(`[ERR] ${s.label}: ${(e as Error).message}`);
  }
}

await fs.writeFile(
  path.join(DATA_DIR, "live-test-predictit.json"),
  JSON.stringify(
    {
      ranAt: new Date().toISOString(),
      pairCount: results.length,
      netPositiveCount: results.filter((r) => (r.best?.netProfitPerPiShareOptimal ?? 0) > 0).length,
      results,
    },
    null,
    2,
  ),
);
console.log(`\nDone: ${results.length} PredictIt vs Kalshi pairs tested live. Net > 0 (optimal hedge): ${results.filter((r) => (r.best?.netProfitPerPiShareOptimal ?? 0) > 0).length}`);
