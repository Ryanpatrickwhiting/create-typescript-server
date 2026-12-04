/**
 * Scan all 2026-expiring non-sports Gemini Titan events against Kalshi's open catalog,
 * and fetch live synchronized order books for the top matched pairs with positive gross edge.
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

const gemUni = JSON.parse(await fs.readFile(path.join(DATA_DIR, "gemini-full-universe.json"), "utf8")) as {
  events: Array<{
    ticker: string;
    title: string;
    category: string;
    contracts: Array<{
      instrumentSymbol: string;
      label: string;
      expiryDate?: string;
      volume?: string;
      description: unknown;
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
    yes_bid_dollars?: string;
    yes_ask_dollars?: string;
    close_time?: string;
    rules_primary?: string;
  }>;
});

function gemText(desc: unknown): string {
  if (!desc) return "";
  if (typeof desc === "string") return desc;
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    if (typeof o.value === "string") out.push(o.value);
    if (Array.isArray(o.content)) for (const c of o.content) walk(c);
  };
  walk(desc);
  return out.join(" ").replace(/\s+/g, " ").trim();
}

// Print candidate Kalshi events for Gemini's 2026 Politics/Business/Economics/Culture events
const searchTerms: Array<[string, RegExp]> = [
  ["CABINET-26", /KXLEAVEADMIN|KXCABINET|LEAVECAB|ADMIN.*26|CABINET/i],
  ["LEAVE2026", /KXLEADERSOUT|KXWORLDLEADER|LEAVEOFFICE|KXNETANYAHU|KXSTARMER|KXMACRON|KXSANCHEZ/i],
  ["CRYPTOSTRUCT26", /CRYPTO|CLARITY|MARKETSTRUCTURE/i],
  ["GDP2026", /KXGDPYEAR|KXGDP-26/i],
  ["HORMUZNORMAL", /HORMUZ/i],
  ["OPTIMUSRELEASE", /OPTIMUS/i],
  ["STRIPEIPO", /STRIPE/i],
  ["AVENGERSDOOMSDAYRT", /KXRT.*AVENG|AVENGERS/i],
  ["DUNEPART3RT", /KXRT.*DUNE|DUNE/i],
];

for (const [gTk, rx] of searchTerms) {
  const ge = gemUni.events.find((e) => e.ticker === gTk);
  const khits = kEvents.filter((e) => rx.test(`${e.series_ticker} ${e.event_ticker} ${e.title}`));
  console.log(`\nGEM [${gTk}] "${ge?.title}" (quoted=${ge?.contracts.filter((c) => c.prices?.bestBid || c.prices?.bestAsk).length}) -> Kalshi hits (${khits.length}):`);
  for (const h of khits.slice(0, 6)) {
    console.log(`   K ${h.event_ticker} (${h.series_ticker}, ${h.markets.length} mkts): ${h.title}`);
  }
}

// Check Cabinet-26 & Leave2026 & GDP2026 & CryptoStruct26 quoted contracts on Gemini vs matching Kalshi markets
const kAllMarkets = kEvents.flatMap((e) =>
  e.markets.map((m) => ({
    series: e.series_ticker,
    event: e.event_ticker,
    eventTitle: e.title,
    ...m,
  })),
);

const candidates: Array<{ label: string; gSym: string; kTicker: string; kSeries: string; gBid: number; gAsk: number; kBid: number; kAsk: number; gross: number; gDesc: string; kRule: string }> = [];

// Match CABINET-26 & LEAVE2026 people against Kalshi markets containing same surname & 2026/2027
for (const gTk of ["CABINET-26", "LEAVE2026", "FRA2027", "UKGEN2029", "ILPM26", "AVENGERSDOOMSDAYRT", "DUNEPART3RT"]) {
  const ge = gemUni.events.find((e) => e.ticker === gTk);
  if (!ge) continue;
  for (const c of ge.contracts) {
    const gb = Number(c.prices?.bestBid ?? 0);
    const ga = Number(c.prices?.bestAsk ?? 1);
    if (gb <= 0 && ga >= 1) continue;
    const words = c.label.split(/\s+/).filter((w) => w.length >= 4);
    const surname = words[words.length - 1] ?? c.label;
    const gDesc = gemText(c.description);
    for (const km of kAllMarkets) {
      const kStr = `${km.eventTitle} ${km.title} ${km.yes_sub_title ?? ""}`;
      if (gTk === "CABINET-26" && !/leave|out|admin|cabinet/i.test(kStr)) continue;
      if (gTk === "LEAVE2026" && !/leave|out|office|president|prime minister|leader/i.test(kStr)) continue;
      if (gTk === "FRA2027" && !/france|french/i.test(kStr)) continue;
      if (gTk === "UKGEN2029" && !/uk|united kingdom|british/i.test(kStr)) continue;
      if (gTk === "ILPM26" && !/israel/i.test(kStr)) continue;
      if ((gTk === "AVENGERSDOOMSDAYRT" || gTk === "DUNEPART3RT") && !/rotten|tomatoes/i.test(kStr)) continue;
      if (!new RegExp(surname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(kStr)) continue;
      const kb = Number(km.yes_bid_dollars ?? 0);
      const ka = Number(km.yes_ask_dollars ?? 1);
      const gross = Math.max(gb - ka, kb - ga) * 100;
      if (gross >= 1.5) {
        candidates.push({
          label: `${gTk}: ${c.label} vs ${km.event}`,
          gSym: c.instrumentSymbol,
          kTicker: km.ticker,
          kSeries: km.series,
          gBid: gb,
          gAsk: ga,
          kBid: kb,
          kAsk: ka,
          gross,
          gDesc: gDesc.slice(0, 220),
          kRule: (km.rules_primary ?? "").slice(0, 220),
        });
      }
    }
  }
}

candidates.sort((a, b) => b.gross - a.gross);
console.log(`\n=== LISTED-QUOTE GROSS >= 1.5c CANDIDATES (${candidates.length}) ===`);
for (const x of candidates.slice(0, 25)) {
  console.log(`  gross=${x.gross.toFixed(1)}c | G ${x.gBid}/${x.gAsk} | K ${x.kBid}/${x.kAsk} | ${x.label} (${x.gSym} vs ${x.kTicker})`);
  console.log(`     K: ${x.kRule}`);
  console.log(`     G: ${x.gDesc}`);
}
