/**
 * Live Test 1b (Rule-verified clean follow-up): Gemini Titan vs Kalshi on exact-deadline
 * Greenland contracts (Before 2027 & Before Jan 20, 2029), Dec 2026 FOMC, mid-window live BTC 15m,
 * daily BTC above strikes, Rotten Tomatoes, and Politics/Sports re-verification.
 *
 * Read-only, unauthenticated GET only, >= 1.1s Gemini / >= 0.55s Kalshi spacing.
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

let lastK = 0;
let lastG = 0;
async function getJ<T>(url: string, venue: "kalshi" | "gemini"): Promise<T> {
  const gap = venue === "gemini" ? 1100 : 550;
  for (let i = 0; i < 4; i++) {
    const last = venue === "gemini" ? lastG : lastK;
    const w = gap - (Date.now() - last);
    if (w > 0) await sleep(w);
    if (venue === "gemini") lastG = Date.now();
    else lastK = Date.now();
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } });
    if (res.status === 429) {
      await sleep(5500 * (i + 1));
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return (await res.json()) as T;
  }
  throw new Error(`Failed ${url}`);
}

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

const gemUni = JSON.parse(await fs.readFile(path.join(DATA_DIR, "gemini-full-universe.json"), "utf8")) as {
  events: Array<{
    ticker: string;
    title: string;
    contracts: Array<{ instrumentSymbol: string; label: string; description: unknown; expiryDate?: string; termsAndConditionsUrl?: string; volume?: string }>;
  }>;
};
const gMap = new Map<string, { label: string; desc: string; expiry: string; termsUrl: string; vol: number }>();
for (const e of gemUni.events) {
  for (const c of e.contracts ?? []) {
    gMap.set(c.instrumentSymbol, {
      label: c.label,
      desc: gemText(c.description),
      expiry: c.expiryDate ?? "",
      termsUrl: c.termsAndConditionsUrl ?? "",
      vol: Number(c.volume || 0),
    });
  }
}

// Discover exact Kalshi tickers for KXGREENLAND-29, KXFEDDECISION-26DEC, open KXBTC15M, and KXBTCD-26DEC0517
const kGreen = await getJ<{ markets: Array<Record<string, unknown>> }>(`${KALSHI_BASE}/markets?event_ticker=KXGREENLAND-29&limit=20`, "kalshi");
console.log("KXGREENLAND-29 markets:", kGreen.markets.map((m) => `${m.ticker} (${m.yes_sub_title} | close=${m.close_time})`));

const kFomc = await getJ<{ markets: Array<Record<string, unknown>> }>(`${KALSHI_BASE}/markets?event_ticker=KXFEDDECISION-26DEC&limit=20`, "kalshi");
console.log("KXFEDDECISION-26DEC markets:", kFomc.markets.map((m) => `${m.ticker} (${m.yes_sub_title})`));

const kBtc15 = await getJ<{ markets: Array<Record<string, unknown>> }>(`${KALSHI_BASE}/markets?series_ticker=KXBTC15M&status=open&limit=5`, "kalshi");
console.log("Open KXBTC15M:", kBtc15.markets.map((m) => `${m.ticker} (close=${m.close_time})`));

const gCryptoLive = await getJ<{ data: Array<{ ticker: string; title: string; contracts: Array<{ instrumentSymbol: string; label: string; description: unknown; expiryDate?: string; volume?: string; termsAndConditionsUrl?: string }> }> }>(
  `${GEMINI_BASE}/v1/prediction-markets/events?status=active&category=Crypto&limit=50`,
  "gemini",
);
const gBtc15s = gCryptoLive.data.filter((e) => /^BTC15M/.test(e.ticker));
console.log("Open Gemini BTC15M:", gBtc15s.map((e) => `${e.ticker} (${e.title}, exp=${e.contracts?.[0]?.expiryDate})`));

const kBtcd = await getJ<{ markets: Array<Record<string, unknown>> }>(`${KALSHI_BASE}/markets?event_ticker=KXBTCD-26DEC0517&limit=100`, "kalshi");
console.log("KXBTCD-26DEC0517 count:", kBtcd.markets.length, "sample:", kBtcd.markets.slice(0, 5).map((m) => m.ticker));

const targets: Array<{ category: string; label: string; gSym: string; kTicker: string; kSeries: string; gOverride?: { desc: string; expiry: string; termsUrl: string; vol: number } }> = [];

// Greenland exact-deadline pairs
const kGr27 = kGreen.markets.find((m) => String(m.ticker).endsWith("-27"));
const kGr29 = kGreen.markets.find((m) => String(m.ticker).endsWith("-29") || String(m.ticker) === "KXGREENLAND-29");
if (kGr27) targets.push({ category: "Politics", label: "US buys Greenland before Jan 1, 2027", gSym: "GEMI-BUYGREEN-B4Y2027", kTicker: String(kGr27.ticker), kSeries: "KXGREENLAND" });
if (kGr29) targets.push({ category: "Politics", label: "US buys Greenland before Jan 20, 2029", gSym: "GEMI-BUYGREEN-B4JAN202026", kTicker: String(kGr29.ticker), kSeries: "KXGREENLAND" });

// FOMC Dec 2026 pairs
for (const [label, gSym, kSuffix] of [
  ["Dec 2026 FOMC: Hike 25 bps", "GEMI-FED261211-HIKE25", "-H25"],
  ["Dec 2026 FOMC: Hike >25 bps", "GEMI-FED261211-HIKEGT25", "-H26"],
  ["Dec 2026 FOMC: Maintain rate", "GEMI-FED261211-MAINTAIN", "-H0"],
  ["Dec 2026 FOMC: Cut 25 bps", "GEMI-FED261211-CUT25", "-C25"],
  ["Dec 2026 FOMC: Cut >25 bps", "GEMI-FED261211-CUTGT25", "-C26"],
]) {
  const km = kFomc.markets.find((m) => String(m.ticker).endsWith(kSuffix));
  if (km && gMap.has(gSym)) targets.push({ category: "Economics", label, gSym, kTicker: String(km.ticker), kSeries: "KXFEDDECISION" });
}

// Live BTC 15m mid-window
for (const km of kBtc15.markets) {
  const closeMs = Date.parse(String(km.close_time));
  if (closeMs - Date.now() < 120_000) continue; // skip expiring in < 2 min
  const gEv = gBtc15s.find((e) => e.contracts?.[0]?.expiryDate && Math.abs(Date.parse(e.contracts[0].expiryDate) - closeMs) <= 65_000);
  if (gEv?.contracts?.[0]) {
    const c = gEv.contracts[0];
    targets.push({
      category: "Crypto-15m",
      label: `Live BTC 15m Up (${km.close_time})`,
      gSym: c.instrumentSymbol,
      kTicker: String(km.ticker),
      kSeries: "KXBTC15M",
      gOverride: { desc: gemText(c.description), expiry: c.expiryDate ?? "", termsUrl: c.termsAndConditionsUrl ?? "", vol: Number(c.volume || 0) },
    });
    break;
  }
}

// BTC Dec 5 5pm EST above strikes (exact same expiry time: Dec 5 2026 5pm EST = 22:00 UTC!)
for (const strike of [47500, 48000, 48500, 48750]) {
  const gSym = `GEMI-BTC2612052200-HI${strike}`;
  const km = kBtcd.markets.find((m) => String(m.ticker).includes(`T${strike - 0.01}`));
  if (km && gMap.has(gSym)) {
    targets.push({ category: "Crypto-Daily", label: `BTC Dec 5 5pm ET >= $${strike.toLocaleString()}`, gSym, kTicker: String(km.ticker), kSeries: "KXBTCD" });
  }
}

// Fetch series fees
const sFees = new Map<string, number>();
for (const ser of new Set(targets.map((t) => t.kSeries))) {
  const r = await getJ<{ series: { fee_multiplier?: number } }>(`${KALSHI_BASE}/series/${ser}`, "kalshi");
  sFees.set(ser, Number(r.series.fee_multiplier ?? 1));
}

const out = [];
for (const t of targets) {
  const kmRes = await getJ<{ market: Record<string, unknown> }>(`${KALSHI_BASE}/markets/${encodeURIComponent(t.kTicker)}`, "kalshi");
  const km = kmRes.market;

  const waitBoth = Math.max(0, 1100 - (Date.now() - lastG), 550 - (Date.now() - lastK));
  if (waitBoth > 0) await sleep(waitBoth);
  lastG = Date.now();
  lastK = Date.now();

  const [kBookRes, gBookRes] = await Promise.all([
    fetch(`${KALSHI_BASE}/markets/${encodeURIComponent(t.kTicker)}/orderbook`, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } }).then(async (r) => ({
      data: (await r.json()) as KalshiOrderbookResponse,
      ts: Date.now(),
    })),
    fetch(`${GEMINI_BASE}/v1/book/${encodeURIComponent(t.gSym)}`, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } }).then(async (r) => ({
      data: (await r.json()) as { bids?: Array<{ price: string; amount: string; timestamp?: string }>; asks?: Array<{ price: string; amount: string; timestamp?: string }> },
      ts: Date.now(),
    })),
  ]);

  const kBook = normalizeKalshiBook(t.kTicker, kBookRes.data, kBookRes.ts);
  const gBids: Level[] = (gBookRes.data.bids ?? []).map((l) => ({ price: Number(l.price), size: Number(l.amount) })).filter((l) => l.price > 0 && l.price < 1 && l.size > 0).sort((a, b) => b.price - a.price);
  const gAsks: Level[] = (gBookRes.data.asks ?? []).map((l) => ({ price: Number(l.price), size: Number(l.amount) })).filter((l) => l.price > 0 && l.price < 1 && l.size > 0).sort((a, b) => a.price - b.price);

  const gInfo = t.gOverride ?? gMap.get(t.gSym)!;
  const expMs = Date.parse(String(km.expected_expiration_time ?? km.close_time ?? gInfo.expiry));
  const days = Number.isFinite(expMs) && expMs > Date.now() ? (expMs - Date.now()) / 86_400_000 : null;
  const mult = sFees.get(t.kSeries) ?? 1;

  const tt = walkCrossVenueArb({
    asksA: kBook.yesAsks,
    bidsA: kBook.yesBids,
    asksB: gAsks,
    bidsB: gBids,
    feeA: (f) => kalshiOrderFee(f, mult, "taker"),
    feeB: (f) => geminiTitanOrderFee(f, "taker"),
    daysToExpiry: days,
  });
  const mk = walkCrossVenueArb({
    asksA: kBook.yesAsks,
    bidsA: kBook.yesBids,
    asksB: gAsks,
    bidsB: gBids,
    feeA: (f) => kalshiOrderFee(f, mult, "taker"),
    feeB: (f) => geminiTitanOrderFee(f, "maker"),
    daysToExpiry: days,
  });

  const kb = kBook.yesBids[0]?.price ?? null;
  const ka = kBook.yesAsks[0]?.price ?? null;
  const gb = gBids[0]?.price ?? null;
  const ga = gAsks[0]?.price ?? null;
  const gross = Math.max(ka !== null && gb !== null ? (gb - ka) * 100 : -100, ga !== null && kb !== null ? (kb - ga) * 100 : -100);

  const row = {
    category: t.category,
    label: t.label,
    kTicker: t.kTicker,
    gSym: t.gSym,
    kFeeMult: mult,
    skewMs: Math.abs(kBookRes.ts - gBookRes.ts),
    daysToExpiry: days,
    kBBO: { bid: kb, bidSz: kBook.yesBids[0]?.size ?? 0, ask: ka, askSz: kBook.yesAsks[0]?.size ?? 0 },
    gBBO: { bid: gb, bidSz: gBids[0]?.size ?? 0, ask: ga, askSz: gAsks[0]?.size ?? 0 },
    grossCents: gross,
    takerTaker: tt.best,
    makerOnGemini: mk.best,
    kRulesPrimary: String(km.rules_primary ?? ""),
    kRulesSecondary: String(km.rules_secondary ?? ""),
    gDesc: gInfo.desc,
    gTermsUrl: gInfo.termsUrl,
  };
  out.push(row);

  console.log(`\n[${t.category}] ${t.label} (${t.kTicker} vs ${t.gSym}, kFeeMult=${mult}, skew=${row.skewMs}ms, days=${days?.toFixed(1) ?? "?"})`);
  console.log(`  K BBO: ${kb ?? "-"}(${row.kBBO.bidSz}) / ${ka ?? "-"}(${row.kBBO.askSz}) | G BBO: ${gb ?? "-"}(${row.gBBO.bidSz}) / ${ga ?? "-"}(${row.gBBO.askSz})`);
  console.log(`  gross=${gross.toFixed(2)}c | TT: $${tt.best.netProfit.toFixed(2)} (${tt.best.contracts}ct, cap=$${tt.best.capital.toFixed(2)}, ann=${tt.best.annualizedPct?.toFixed(1) ?? "-"}%) | MK_G: $${mk.best.netProfit.toFixed(2)}`);
  if (tt.best.netProfit > 0 || gross > 0 || t.category === "Politics" || t.category === "Economics" || t.category === "Crypto-15m") {
    console.log(`  K RULE: ${row.kRulesPrimary}`);
    console.log(`  G RULE: ${row.gDesc.slice(0, 320)}`);
  }
}

await fs.writeFile(path.join(DATA_DIR, "live-test-gemini-clean.json"), JSON.stringify({ ranAt: new Date().toISOString(), count: out.length, results: out }, null, 2));
