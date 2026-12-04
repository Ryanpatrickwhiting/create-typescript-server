/**
 * Live Test 3: ForecastEx (CFTC DCM/DCO, IBKR) vs Kalshi (CFTC DCM) — synchronized nanosecond
 * execution-tape alignment on 2026-12-04 plus live Kalshi book & rule audit.
 *
 * Uses ForecastEx's public intraday pairs CSV (refreshed ~every 10 min) and Kalshi's public
 * trade tape (GET /markets/trades) + live order books + exact series fees.
 *
 * Read-only, unauthenticated public GET only. Spacing >= 550ms Kalshi, >= 1.1s ForecastEx.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { normalizeKalshiBook, type KalshiOrderbookResponse } from "../../src/venues/kalshi.js";
import { forecastExOrderFee, kalshiOrderFee } from "../../src/venues-gemini/fees.js";

const DATA_DIR = "C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues";
const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const FX_PAIRS_URL = "https://www.forecastex.com/api/download?type=pairs&date=20261204";
const UA = "research-readonly/1.0";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastK = 0;
async function getKalshi<T>(url: string): Promise<T> {
  for (let i = 0; i < 4; i++) {
    const w = 550 - (Date.now() - lastK);
    if (w > 0) await sleep(w);
    lastK = Date.now();
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } });
    if (res.status === 429) {
      await sleep(5500 * (i + 1));
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return (await res.json()) as T;
  }
  throw new Error(`Retries exhausted ${url}`);
}

// 1. Download FRESH ForecastEx intraday pairs CSV for 2026-12-04 and measure exact publication lag
const tFetch = Date.now();
const fxRes = await fetch(FX_PAIRS_URL, { signal: AbortSignal.timeout(20000), headers: { "User-Agent": UA } });
if (!fxRes.ok) throw new Error(`ForecastEx CSV HTTP ${fxRes.status}`);
const fxCsv = await fxRes.text();
await fs.writeFile(path.join(DATA_DIR, "forecastex-pairs-20261204-fresh.csv"), fxCsv, "utf8");

interface FxTrade {
  pairId: string;
  ec: string;
  exp: string;
  qty: number;
  yesPrice: number;
  noPrice: number;
  tsMs: number;
  tsRaw: string;
}

const fxLines = fxCsv.trim().split("\n").slice(1);
const fxByEc = new Map<string, FxTrade[]>();
let maxFxTs = 0;
for (const line of fxLines) {
  const [pairId, ec, exp, qtyS, ypS, npS, pt] = line.split(",");
  if (!ec || !pt) continue;
  // Truncate nanoseconds to milliseconds for JS Date.parse
  const isoMs = pt.replace(/(\.\d{3})\d+/, "$1");
  const tsMs = Date.parse(isoMs);
  if (!Number.isFinite(tsMs)) continue;
  if (tsMs > maxFxTs) maxFxTs = tsMs;
  const arr = fxByEc.get(ec) ?? [];
  arr.push({ pairId: pairId!, ec, exp: exp!, qty: Number(qtyS), yesPrice: Number(ypS), noPrice: Number(npS), tsMs, tsRaw: pt });
  fxByEc.set(ec, arr);
}
const pubLagSec = (tFetch - maxFxTs) / 1000;
console.log(`ForecastEx fresh CSV: ${fxLines.length} trades, latest print=${new Date(maxFxTs).toISOString()}, fetched=${new Date(tFetch).toISOString()}, publication lag=${pubLagSec.toFixed(1)}s`);

// Check exact Kalshi ticker for Dec 4 13:00 EST (12:00 CST) BTC 50,400 strike
const kBtcd13 = await getKalshi<{ markets: Array<{ ticker: string; title: string; status: string; result?: string }> }>(
  `${KALSHI_BASE}/markets?event_ticker=KXBTCD-26DEC0413&limit=100`,
);
const kBtc50400 = kBtcd13.markets.find((m) => m.ticker.includes("50399.99") || m.ticker.includes("50400"));
console.log("Kalshi KXBTCD-26DEC0413 match for 50,400:", kBtc50400?.ticker, kBtc50400?.status, kBtc50400?.result);

const pairs: Array<{ label: string; fxEc: string; kTicker: string; kSeries: string }> = [
  { label: "BTC 2026 Low <= $45,000", fxEc: "YXLBT_123126_45000", kTicker: "KXBTCMINY-27JAN01-45000.00", kSeries: "KXBTCMINY" },
  { label: "BTC 2026 Low <= $40,000", fxEc: "YXLBT_123126_40000", kTicker: "KXBTCMINY-27JAN01-40000.00", kSeries: "KXBTCMINY" },
  { label: "BTC 2026 Low <= $50,000", fxEc: "YXLBT_123126_50000", kTicker: "KXBTCMINY-27JAN01-50000.00", kSeries: "KXBTCMINY" },
  { label: "ETH 2026 Low <= $1,250", fxEc: "YXLET_123126_1250", kTicker: "KXETHMINY-27JAN01-1250", kSeries: "KXETHMINY" },
  { label: "Dec 2026 FOMC: Hike 25 bps", fxEc: "FFDEC_120926_E25", kTicker: "KXFEDDECISION-26DEC-H25", kSeries: "KXFEDDECISION" },
  { label: "Dec 2026 FOMC: Hike >25 bps", fxEc: "FFDEC_120926_H50", kTicker: "KXFEDDECISION-26DEC-H26", kSeries: "KXFEDDECISION" },
  { label: "Dec 2026 FOMC: Maintain rate", fxEc: "FFDEC_120926_E0", kTicker: "KXFEDDECISION-26DEC-H0", kSeries: "KXFEDDECISION" },
];
if (kBtc50400) {
  pairs.push({ label: "BTC Dec 4 1pm ET >= $50,400", fxEc: "CFBTC_12042612_50400", kTicker: kBtc50400.ticker, kSeries: "KXBTCD" });
}

// Fetch Kalshi series fee multipliers
const sFees = new Map<string, number>();
for (const ser of new Set(pairs.map((p) => p.kSeries))) {
  const r = await getKalshi<{ series: { fee_multiplier?: number } }>(`${KALSHI_BASE}/series/${ser}`);
  sFees.set(ser, Number(r.series.fee_multiplier ?? 1));
}

interface KTrade {
  tsMs: number;
  yesPrice: number;
  count: number;
  takerSide: string;
}

async function fetchKalshiTrades(ticker: string, minTsSec: number, maxTsSec: number): Promise<KTrade[]> {
  const out: KTrade[] = [];
  let cursor = "";
  for (let page = 0; page < 6; page++) {
    const q = new URLSearchParams({
      ticker,
      min_ts: String(minTsSec),
      max_ts: String(maxTsSec),
      limit: "1000",
    });
    if (cursor) q.set("cursor", cursor);
    const r = await getKalshi<{
      trades?: Array<{ created_time: string; yes_price_dollars?: string; yes_price?: number; count_fp?: string; count?: number; taker_side: string }>;
      cursor?: string;
    }>(`${KALSHI_BASE}/markets/trades?${q}`);
    for (const t of r.trades ?? []) {
      const p = t.yes_price_dollars !== undefined ? Number(t.yes_price_dollars) : Number(t.yes_price ?? 0) / 100;
      const c = t.count_fp !== undefined ? Number(t.count_fp) : Number(t.count ?? 0);
      out.push({ tsMs: Date.parse(t.created_time), yesPrice: p, count: c, takerSide: t.taker_side });
    }
    cursor = r.cursor ?? "";
    if (!cursor || (r.trades?.length ?? 0) < 1000) break;
  }
  out.sort((a, b) => a.tsMs - b.tsMs);
  return out;
}

const results = [];
for (const p of pairs) {
  const fxTrades = (fxByEc.get(p.fxEc) ?? []).sort((a, b) => a.tsMs - b.tsMs);
  const km = (await getKalshi<{ market: Record<string, unknown> }>(`${KALSHI_BASE}/markets/${encodeURIComponent(p.kTicker)}`)).market;
  const kBookRaw = await getKalshi<KalshiOrderbookResponse>(`${KALSHI_BASE}/markets/${encodeURIComponent(p.kTicker)}/orderbook`);
  const kBook = normalizeKalshiBook(p.kTicker, kBookRaw, Date.now());
  const mult = sFees.get(p.kSeries) ?? 1;

  const minSec = fxTrades.length ? Math.floor(fxTrades[0]!.tsMs / 1000) - 120 : Math.floor(Date.now() / 1000) - 86400;
  const maxSec = fxTrades.length ? Math.ceil(fxTrades[fxTrades.length - 1]!.tsMs / 1000) + 120 : Math.floor(Date.now() / 1000);
  const kTrades = await fetchKalshiTrades(p.kTicker, minSec, maxSec);

  // Align each ForecastEx trade against Kalshi trades within +/- 60s and +/- 5s
  const absDiffs60: number[] = [];
  const signedDiffs60: number[] = []; // fxYes - kYes
  let matched60 = 0;
  let matched5 = 0;
  let grossCrossed60 = 0;
  let netCrossed60ZeroSpread = 0; // |fx - k| > $0.01 + kFee (upper bound ignoring half-spread)
  let netCrossed60Strict = 0; // |fx - k| > $0.01 + kFee + $0.01 (1c unknown aggressor allowance)
  let netCrossed5With1cSpread = 0;
  let sumNetDollars60Upper = 0;
  let sumNetDollars60Strict = 0;
  let maxTradeNetUpper = 0;
  let maxTradeNetStrict = 0;
  let bestStrictSample: Record<string, unknown> | null = null;

  for (const ft of fxTrades) {
    // Collect Kalshi trades within +/- 60s and +/- 5s
    const near60 = kTrades.filter((kt) => Math.abs(kt.tsMs - ft.tsMs) <= 60_000);
    const near5 = near60.filter((kt) => Math.abs(kt.tsMs - ft.tsMs) <= 5_000);
    if (near60.length === 0) continue;
    matched60++;
    if (near5.length > 0) matched5++;

    const vwap60 = near60.reduce((s, t) => s + t.yesPrice * t.count, 0) / near60.reduce((s, t) => s + t.count, 0);
    const signed = ft.yesPrice - vwap60;
    signedDiffs60.push(signed);
    absDiffs60.push(Math.abs(signed));

    // Conservative check against BOTH min and max Kalshi trade price in +/- 60s window
    const kMin60 = Math.min(...near60.map((t) => t.yesPrice));
    const kMax60 = Math.max(...near60.map((t) => t.yesPrice));
    const conservativeGap = ft.yesPrice > kMax60 ? ft.yesPrice - kMax60 : ft.yesPrice < kMin60 ? kMin60 - ft.yesPrice : 0;

    if (conservativeGap > 0) grossCrossed60++;
    const kFeePer = mult * 0.07 * vwap60 * (1 - vwap60);
    const fxFeePer = 0.01;
    const netPerUpper = conservativeGap - fxFeePer - kFeePer;
    const netPerStrict = conservativeGap - fxFeePer - kFeePer - 0.01; // 1c unknown aggressor side allowance

    if (netPerUpper > 0) {
      netCrossed60ZeroSpread++;
      const d = netPerUpper * ft.qty;
      sumNetDollars60Upper += d;
      if (d > maxTradeNetUpper) maxTradeNetUpper = d;
    }
    if (netPerStrict > 0) {
      netCrossed60Strict++;
      const d = netPerStrict * ft.qty;
      sumNetDollars60Strict += d;
      if (d > maxTradeNetStrict) {
        maxTradeNetStrict = d;
        bestStrictSample = {
          ts: ft.tsRaw,
          fxYes: ft.yesPrice,
          fxQty: ft.qty,
          kMin60,
          kMax60,
          kVwap60: vwap60,
          kCount60: near60.length,
          conservativeGap,
          kFeePer,
          fxFeePer,
          netPerStrict,
          netDollarsStrict: d,
        };
      }
      if (near5.length > 0) {
        const kMin5 = Math.min(...near5.map((t) => t.yesPrice));
        const kMax5 = Math.max(...near5.map((t) => t.yesPrice));
        const gap5 = ft.yesPrice > kMax5 ? ft.yesPrice - kMax5 : ft.yesPrice < kMin5 ? kMin5 - ft.yesPrice : 0;
        if (gap5 - fxFeePer - kFeePer - 0.01 > 0) netCrossed5With1cSpread++;
      }
    }
  }

  absDiffs60.sort((a, b) => a - b);
  signedDiffs60.sort((a, b) => a - b);
  const q = (arr: number[], p: number) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))]! : null);

  const lastFx = fxTrades[fxTrades.length - 1] ?? null;
  const kBid = kBook.yesBids[0]?.price ?? null;
  const kAsk = kBook.yesAsks[0]?.price ?? null;
  const expMs = Date.parse(String(km.expected_expiration_time ?? km.close_time ?? ""));
  const days = Number.isFinite(expMs) && expMs > Date.now() ? (expMs - Date.now()) / 86_400_000 : null;

  const rec = {
    label: p.label,
    fxEc: p.fxEc,
    kTicker: p.kTicker,
    kStatus: String(km.status ?? ""),
    kResult: String(km.result ?? ""),
    kFeeMult: mult,
    daysToExpiry: days,
    fxTradesCount: fxTrades.length,
    fxTotalQty: fxTrades.reduce((s, t) => s + t.qty, 0),
    kTradesCount: kTrades.length,
    matched60,
    matched5,
    absGapCents: {
      median: q(absDiffs60, 0.5) !== null ? q(absDiffs60, 0.5)! * 100 : null,
      p90: q(absDiffs60, 0.9) !== null ? q(absDiffs60, 0.9)! * 100 : null,
      max: q(absDiffs60, 1) !== null ? q(absDiffs60, 1)! * 100 : null,
    },
    signedGapMedianCents: q(signedDiffs60, 0.5) !== null ? q(signedDiffs60, 0.5)! * 100 : null,
    grossCrossed60,
    netCrossed60ZeroSpread,
    netCrossed60Strict,
    netCrossed5Strict: netCrossed5With1cSpread,
    sumNetDollars60Upper,
    sumNetDollars60Strict,
    maxTradeNetUpper,
    maxTradeNetStrict,
    bestStrictSample,
    lastFxPrint: lastFx ? { yesPrice: lastFx.yesPrice, qty: lastFx.qty, ts: lastFx.tsRaw } : null,
    liveKalshiBBO: { bid: kBid, bidSz: kBook.yesBids[0]?.size ?? 0, ask: kAsk, askSz: kBook.yesAsks[0]?.size ?? 0 },
    kRulesPrimary: String(km.rules_primary ?? ""),
    kRulesSecondary: String(km.rules_secondary ?? "").slice(0, 400),
  };
  results.push(rec);

  console.log(
    `\n[${p.label}] FX=${p.fxEc} (${rec.fxTradesCount} tr, ${rec.fxTotalQty} qty) vs K=${p.kTicker} (${rec.kTradesCount} tr, status=${rec.kStatus}, result=${rec.kResult || "-"})`,
  );
  console.log(
    `  Matched +/-60s: ${matched60}/${rec.fxTradesCount} (+/-5s: ${matched5}) | |gap| med=${rec.absGapCents.median?.toFixed(2) ?? "-"}c p90=${rec.absGapCents.p90?.toFixed(2) ?? "-"}c max=${rec.absGapCents.max?.toFixed(2) ?? "-"}c | signedMed(FX-K)=${rec.signedGapMedianCents?.toFixed(2) ?? "-"}c`,
  );
  console.log(
    `  Crossed +/-60s: gross=${grossCrossed60}, netUpper(0c spread)=${netCrossed60ZeroSpread} (sum=$${sumNetDollars60Upper.toFixed(2)}, max=$${maxTradeNetUpper.toFixed(2)}), netStrict(+1c spread)=${netCrossed60Strict} (sum=$${sumNetDollars60Strict.toFixed(2)}, max=$${maxTradeNetStrict.toFixed(2)}; +/-5s strict=${netCrossed5With1cSpread})`,
  );
  console.log(
    `  Latest FX print: ${lastFx?.yesPrice ?? "-"} x ${lastFx?.qty ?? 0} @ ${lastFx?.tsRaw ?? "-"} | Live Kalshi BBO: ${kBid ?? "-"}/${kAsk ?? "-"}`,
  );
  if (bestStrictSample) console.log("  Best strict sample:", bestStrictSample);
}

await fs.writeFile(
  path.join(DATA_DIR, "live-test-forecastex.json"),
  JSON.stringify({ ranAt: new Date().toISOString(), fxCsvLines: fxLines.length, publicationLagSec: pubLagSec, results }, null, 2),
);
