/**
 * Live Test 2b: Clean short-dated PredictIt vs Kalshi matches (fixing the mismatched
 * Chicago/LA-06 tickers from 2a): KXCHICAGOMAYOR1R-27 vs PI [9114], KXFRENCHPRES-27 vs PI [8766],
 * KXGREENLAND-29-27 vs PI [8491], KXPRESPARTY-2028 vs PI [8181].
 */
import fs from "node:fs/promises";
import path from "node:path";
import { normalizeKalshiBook, type KalshiOrderbookResponse } from "../../src/venues/kalshi.js";
import { evalPredictItArb } from "../../src/venues-gemini/fees.js";

const DATA_DIR = "C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues";
const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const PI_BASE = "https://www.predictit.org";
const UA = "research-readonly/1.0";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastK = 0;
let lastPI = 0;
async function getJ<T>(url: string, v: "k" | "p"): Promise<T> {
  const gap = v === "p" ? 1100 : 550;
  const last = v === "p" ? lastPI : lastK;
  const w = gap - (Date.now() - last);
  if (w > 0) await sleep(w);
  if (v === "p") lastPI = Date.now();
  else lastK = Date.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return (await res.json()) as T;
}

const specs = [
  { group: "2026 Greenland", label: "US purchases some of Greenland in 2026", piId: 8491, piRx: /.*/, kTicker: "KXGREENLAND-29-27", kSeries: "KXGREENLAND" },
  { group: "2027 Chicago 1R", label: "Chicago Mayor 2027 1R: Alexi Giannoulias", piId: 9114, piRx: /Giannoulias/i, kTicker: "KXCHICAGOMAYOR1R-27-AGIA", kSeries: "KXCHICAGOMAYOR1R" },
  { group: "2027 Chicago 1R", label: "Chicago Mayor 2027 1R: Susana Mendoza", piId: 9114, piRx: /Mendoza/i, kTicker: "KXCHICAGOMAYOR1R-27-SMEN", kSeries: "KXCHICAGOMAYOR1R" },
  { group: "2027 Chicago 1R", label: "Chicago Mayor 2027 1R: Brandon Johnson", piId: 9114, piRx: /Johnson/i, kTicker: "KXCHICAGOMAYOR1R-27-BJOH", kSeries: "KXCHICAGOMAYOR1R" },
  { group: "2027 France", label: "French Pres 2027: Marine Le Pen", piId: 8766, piRx: /Le Pen/i, kTicker: "KXFRENCHPRES-27-MLEP", kSeries: "KXFRENCHPRES" },
  { group: "2027 France", label: "French Pres 2027: Jordan Bardella", piId: 8766, piRx: /Bardella/i, kTicker: "KXFRENCHPRES-27-JBAR", kSeries: "KXFRENCHPRES" },
  { group: "2027 France", label: "French Pres 2027: Édouard Philippe", piId: 8766, piRx: /Philippe/i, kTicker: "KXFRENCHPRES-27-EPHI", kSeries: "KXFRENCHPRES" },
  { group: "2028 Party", label: "2028 Pres Party: Democratic", piId: 8181, piRx: /Democratic/i, kTicker: "KXPRESPARTY-2028-D", kSeries: "KXPRESPARTY" },
  { group: "2028 Party", label: "2028 Pres Party: Republican", piId: 8181, piRx: /Republican/i, kTicker: "KXPRESPARTY-2028-R", kSeries: "KXPRESPARTY" },
];

const piRules = new Map<number, string>();
for (const id of new Set(specs.map((s) => s.piId))) {
  const r = await getJ<{ rule?: string }>(`${PI_BASE}/api/Market/${id}`, "p");
  piRules.set(id, (r.rule ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}
const kFees = new Map<string, number>();
for (const ser of new Set(specs.map((s) => s.kSeries))) {
  const r = await getJ<{ series: { fee_multiplier?: number } }>(`${KALSHI_BASE}/series/${ser}`, "k");
  kFees.set(ser, Number(r.series.fee_multiplier ?? 1));
}

const out = [];
for (const s of specs) {
  const km = (await getJ<{ market: Record<string, unknown> }>(`${KALSHI_BASE}/markets/${s.kTicker}`, "k")).market;
  const wBoth = Math.max(0, 1100 - (Date.now() - lastPI), 550 - (Date.now() - lastK));
  if (wBoth > 0) await sleep(wBoth);
  lastPI = Date.now();
  lastK = Date.now();

  const [kBookRes, piRes] = await Promise.all([
    fetch(`${KALSHI_BASE}/markets/${s.kTicker}/orderbook`, { headers: { "User-Agent": UA } }).then(async (r) => ({ d: (await r.json()) as KalshiOrderbookResponse, ts: Date.now() })),
    fetch(`${PI_BASE}/api/marketdata/markets/${s.piId}`, { headers: { "User-Agent": UA } }).then(async (r) => ({
      d: (await r.json()) as { contracts: Array<{ id: number; name: string; bestBuyYesCost: number | null; bestBuyNoCost: number | null; bestSellYesCost: number | null; bestSellNoCost: number | null; lastTradePrice: number | null }> },
      ts: Date.now(),
    })),
  ]);

  const kBook = normalizeKalshiBook(s.kTicker, kBookRes.d, kBookRes.ts);
  const piC = piRes.d.contracts.find((c) => s.piRx.test(c.name));
  if (!piC) {
    console.log(`[SKIP] No PI contract matching ${s.piRx} in ${s.piId}`);
    continue;
  }
  const kb = kBook.yesBids[0]?.price ?? null;
  const ka = kBook.yesAsks[0]?.price ?? null;
  const mult = kFees.get(s.kSeries) ?? 1;
  const expMs = Date.parse(String(km.expected_expiration_time ?? km.close_time ?? ""));
  const days = Number.isFinite(expMs) && expMs > Date.now() ? (expMs - Date.now()) / 86_400_000 : null;

  const d1 = piC.bestBuyYesCost !== null && kb !== null ? evalPredictItArb({ direction: "buyPI_yes_buyOther_no", piPrice: piC.bestBuyYesCost, otherPrice: Math.round((1 - kb) * 10000) / 10000, otherFeeRate: 0.07 * mult, daysToExpiry: days }) : null;
  const d2 = piC.bestBuyNoCost !== null && ka !== null ? evalPredictItArb({ direction: "buyPI_no_buyOther_yes", piPrice: piC.bestBuyNoCost, otherPrice: ka, otherFeeRate: 0.07 * mult, daysToExpiry: days }) : null;
  const best = d1 && d2 ? (d1.netProfitPerPiShareOptimal >= d2.netProfitPerPiShareOptimal ? d1 : d2) : (d1 ?? d2);

  out.push({
    ...s,
    kFeeMult: mult,
    skewMs: Math.abs(kBookRes.ts - piRes.ts),
    daysToExpiry: days,
    kalshiBBO: { bid: kb, bidSz: kBook.yesBids[0]?.size ?? 0, ask: ka, askSz: kBook.yesAsks[0]?.size ?? 0 },
    predictItQuotes: piC,
    best,
    piRule: piRules.get(s.piId) ?? "",
    kalshiRulePrimary: String(km.rules_primary ?? ""),
  });

  console.log(`[${s.group.padEnd(15)}] ${s.label.padEnd(40)} | K ${kb?.toFixed(3) ?? "-"}/${ka?.toFixed(3) ?? "-"} | PI buyY=${piC.bestBuyYesCost ?? "-"} buyN=${piC.bestBuyNoCost ?? "-"} | days=${days?.toFixed(0) ?? "?"} | gross=${((best?.grossEdgePerShare ?? -1) * 100).toFixed(1)}c | netOpt=${((best?.netProfitPerPiShareOptimal ?? -1) * 100).toFixed(2)}c/sh | capMax=$${(best?.maxNetDollarsAtCap ?? 0).toFixed(2)} (ann=${best?.annualizedPct?.toFixed(1) ?? "-"}%)`);
}

await fs.writeFile(path.join(DATA_DIR, "live-test-predictit-clean.json"), JSON.stringify({ ranAt: new Date().toISOString(), count: out.length, results: out }, null, 2));
