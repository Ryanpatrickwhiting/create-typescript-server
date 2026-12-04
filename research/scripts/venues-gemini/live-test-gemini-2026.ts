/**
 * Live Test 1c: Synchronized live order-book test of ALL short-dated (17-27 day) identical
 * Gemini Titan vs Kalshi pairs: KXLEADERSOUT-27JAN01 (LEAVE2026), KXRT-AVE (AVENGERSDOOMSDAYRT),
 * KXRT-DUNE (DUNEPART3RT), TESLAOPTIMUS-26DEC31 (OPTIMUSRELEASE), KXACQPYPL-27JAN01 (STRIPEPYPL).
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
    contracts: Array<{
      instrumentSymbol: string;
      label: string;
      expiryDate?: string;
      volume?: string;
      description: unknown;
      termsAndConditionsUrl?: string;
      prices?: { bestBid?: string; bestAsk?: string };
    }>;
  }>;
};

const kLines = (await fs.readFile(path.join(UNIVERSE_DIR, "kalshi.jsonl"), "utf8")).trim().split("\n");
const kEvents = new Map(
  kLines.map((l) => {
    const e = JSON.parse(l) as {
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
        expected_expiration_time?: string;
        rules_primary?: string;
      }>;
    };
    return [e.event_ticker, e] as const;
  }),
);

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

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

interface Pair {
  group: string;
  label: string;
  gSym: string;
  kTicker: string;
  kSeries: string;
  listedGross: number;
  gDesc: string;
  gTermsUrl: string;
}

const pairs: Pair[] = [];

// 1. LEAVE2026 vs KXLEADERSOUT-27JAN01
const gLeave = gemUni.events.find((e) => e.ticker === "LEAVE2026");
const kLeave = kEvents.get("KXLEADERSOUT-27JAN01");
if (gLeave && kLeave) {
  for (const gc of gLeave.contracts) {
    const gb = Number(gc.prices?.bestBid ?? 0);
    const ga = Number(gc.prices?.bestAsk ?? 1);
    if (gb <= 0 && ga >= 1) continue;
    const gNorm = norm(gc.label);
    const gWords = gNorm.split(" ").filter((w) => w.length >= 4);
    const lastW = gWords[gWords.length - 1] ?? gNorm;
    const km = kLeave.markets.find((m) => {
      const kn = norm(`${m.yes_sub_title ?? ""} ${m.title ?? ""}`);
      return kn.includes(gNorm) || (gWords.length >= 2 && kn.includes(lastW) && kn.includes(gWords[0]!));
    });
    if (!km) continue;
    const kb = Number(km.yes_bid_dollars ?? 0);
    const ka = Number(km.yes_ask_dollars ?? 1);
    const gross = Math.max(gb - ka, kb - ga) * 100;
    pairs.push({ group: "LEAVE2026", label: `Leader out 2026: ${gc.label}`, gSym: gc.instrumentSymbol, kTicker: km.ticker, kSeries: kLeave.series_ticker, listedGross: gross, gDesc: gemText(gc.description), gTermsUrl: gc.termsAndConditionsUrl ?? "" });
  }
}

// 2. AVENGERSDOOMSDAYRT vs KXRT-AVE & DUNEPART3RT vs KXRT-DUNE
for (const [gTk, kEv, grp] of [
  ["AVENGERSDOOMSDAYRT", "KXRT-AVE", "RT-Avengers"],
  ["DUNEPART3RT", "KXRT-DUNE", "RT-Dune"],
] as const) {
  const ge = gemUni.events.find((e) => e.ticker === gTk);
  const ke = kEvents.get(kEv);
  if (!ge || !ke) continue;
  for (const gc of ge.contracts) {
    const numM = gc.label.match(/Above\s+(\d+)/i);
    if (!numM) continue;
    const thr = numM[1]!;
    const km = ke.markets.find((m) => m.ticker.endsWith(`-${thr}`) || new RegExp(`above\\s+${thr}\\b`, "i").test(m.yes_sub_title ?? m.title ?? ""));
    if (!km) continue;
    const gb = Number(gc.prices?.bestBid ?? 0);
    const ga = Number(gc.prices?.bestAsk ?? 1);
    if (gb <= 0 && ga >= 1) continue;
    const kb = Number(km.yes_bid_dollars ?? 0);
    const ka = Number(km.yes_ask_dollars ?? 1);
    const gross = Math.max(gb - ka, kb - ga) * 100;
    pairs.push({ group: grp, label: `${grp} > ${thr}`, gSym: gc.instrumentSymbol, kTicker: km.ticker, kSeries: ke.series_ticker, listedGross: gross, gDesc: gemText(gc.description), gTermsUrl: gc.termsAndConditionsUrl ?? "" });
  }
}

// 3. OPTIMUSRELEASE vs TESLAOPTIMUS-26DEC31 & STRIPEPYPL vs KXACQPYPL-27JAN01
for (const [gTk, gLabelMatch, kEv, grp] of [
  ["OPTIMUSRELEASE", /.*/, "TESLAOPTIMUS-26DEC31", "Optimus2026"],
  ["STRIPEPYPL", /2027|2026|Yes/i, "KXACQPYPL-27JAN01", "StripePayPal2026"],
] as const) {
  const ge = gemUni.events.find((e) => e.ticker === gTk);
  const ke = kEvents.get(kEv);
  if (!ge || !ke || !ke.markets[0]) continue;
  const gc = ge.contracts.find((c) => gLabelMatch.test(c.label) && (c.prices?.bestBid || c.prices?.bestAsk)) ?? ge.contracts[0];
  if (!gc) continue;
  const km = ke.markets[0];
  const gb = Number(gc.prices?.bestBid ?? 0);
  const ga = Number(gc.prices?.bestAsk ?? 1);
  const kb = Number(km.yes_bid_dollars ?? 0);
  const ka = Number(km.yes_ask_dollars ?? 1);
  pairs.push({ group: grp, label: `${grp}: ${gc.label}`, gSym: gc.instrumentSymbol, kTicker: km.ticker, kSeries: ke.series_ticker, listedGross: Math.max(gb - ka, kb - ga) * 100, gDesc: gemText(gc.description), gTermsUrl: gc.termsAndConditionsUrl ?? "" });
}

pairs.sort((a, b) => b.listedGross - a.listedGross);
console.log(`Matched ${pairs.length} short-dated 2026 Gemini vs Kalshi pairs. Testing top 15 live (all with listedGross >= -1c)...`);
const toTest = pairs.filter((p) => p.listedGross >= -1).slice(0, 15);
console.log(`Selected ${toTest.length} pairs for synchronized live books.`);

let lastK = 0;
let lastG = 0;
const seriesMult = new Map<string, number>();
for (const ser of new Set(toTest.map((p) => p.kSeries))) {
  const w = 550 - (Date.now() - lastK);
  if (w > 0) await sleep(w);
  lastK = Date.now();
  const r = (await (await fetch(`${KALSHI_BASE}/series/${ser}`, { headers: { "User-Agent": UA } })).json()) as { series?: { fee_multiplier?: number } };
  seriesMult.set(ser, Number(r.series?.fee_multiplier ?? 1));
}

const liveResults = [];
for (const p of toTest) {
  const wK = 550 - (Date.now() - lastK);
  if (wK > 0) await sleep(wK);
  lastK = Date.now();
  const kmRes = (await (await fetch(`${KALSHI_BASE}/markets/${encodeURIComponent(p.kTicker)}`, { headers: { "User-Agent": UA } })).json()) as { market: Record<string, unknown> };
  const km = kmRes.market;

  const wBoth = Math.max(0, 1100 - (Date.now() - lastG), 550 - (Date.now() - lastK));
  if (wBoth > 0) await sleep(wBoth);
  lastG = Date.now();
  lastK = Date.now();

  const [kBookRes, gBookRes] = await Promise.all([
    fetch(`${KALSHI_BASE}/markets/${encodeURIComponent(p.kTicker)}/orderbook`, { headers: { "User-Agent": UA } }).then(async (r) => ({ d: (await r.json()) as KalshiOrderbookResponse, ts: Date.now() })),
    fetch(`${GEMINI_BASE}/v1/book/${encodeURIComponent(p.gSym)}`, { headers: { "User-Agent": UA } }).then(async (r) => ({ d: (await r.json()) as { bids?: Array<{ price: string; amount: string }>; asks?: Array<{ price: string; amount: string }> }, ts: Date.now() })),
  ]);

  const kBook = normalizeKalshiBook(p.kTicker, kBookRes.d, kBookRes.ts);
  const gBids: Level[] = (gBookRes.d.bids ?? []).map((l) => ({ price: Number(l.price), size: Number(l.amount) })).filter((l) => l.price > 0 && l.price < 1 && l.size > 0).sort((a, b) => b.price - a.price);
  const gAsks: Level[] = (gBookRes.d.asks ?? []).map((l) => ({ price: Number(l.price), size: Number(l.amount) })).filter((l) => l.price > 0 && l.price < 1 && l.size > 0).sort((a, b) => a.price - b.price);

  const expMs = Date.parse(String(km.expected_expiration_time ?? km.close_time ?? ""));
  const days = Number.isFinite(expMs) && expMs > Date.now() ? (expMs - Date.now()) / 86_400_000 : null;
  const mult = seriesMult.get(p.kSeries) ?? 1;

  const tt = walkCrossVenueArb({
    asksA: kBook.yesAsks,
    bidsA: kBook.yesBids,
    asksB: gAsks,
    bidsB: gBids,
    feeA: (f) => kalshiOrderFee(f, mult, "taker"),
    feeB: (f) => geminiTitanOrderFee(f, "taker"),
    daysToExpiry: days,
  });

  const kb = kBook.yesBids[0]?.price ?? null;
  const ka = kBook.yesAsks[0]?.price ?? null;
  const gb = gBids[0]?.price ?? null;
  const ga = gAsks[0]?.price ?? null;
  const gross = Math.max(ka !== null && gb !== null ? (gb - ka) * 100 : -100, ga !== null && kb !== null ? (kb - ga) * 100 : -100);

  liveResults.push({
    ...p,
    kFeeMult: mult,
    skewMs: Math.abs(kBookRes.ts - gBookRes.ts),
    daysToExpiry: days,
    kBBO: { bid: kb, bidSz: kBook.yesBids[0]?.size ?? 0, ask: ka, askSz: kBook.yesAsks[0]?.size ?? 0 },
    gBBO: { bid: gb, bidSz: gBids[0]?.size ?? 0, ask: ga, askSz: gAsks[0]?.size ?? 0 },
    liveGrossCents: gross,
    takerTaker: tt.best,
    kRulesPrimary: String(km.rules_primary ?? ""),
    kRulesSecondary: String(km.rules_secondary ?? ""),
  });

  console.log(`[${p.group.padEnd(11)}] ${p.label.padEnd(32)} | K ${kb ?? "-"}/${ka ?? "-"} | G ${gb ?? "-"}/${ga ?? "-"} | gross=${gross.toFixed(1)}c | TT=$${tt.best.netProfit.toFixed(2)} (${tt.best.contracts}ct, cap=$${tt.best.capital.toFixed(1)}, ann=${tt.best.annualizedPct?.toFixed(1) ?? "-"}%)`);
  if (tt.best.netProfit >= 5) {
    console.log(`   K RULE: ${String(km.rules_primary ?? "").slice(0, 220)}`);
    console.log(`   G RULE: ${p.gDesc.slice(0, 220)}`);
  }
}

await fs.writeFile(path.join(DATA_DIR, "live-test-gemini-2026.json"), JSON.stringify({ ranAt: new Date().toISOString(), totalMatched: pairs.length, tested: liveResults.length, liveResults }, null, 2));
