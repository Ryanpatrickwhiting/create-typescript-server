/**
 * Multi-series calibration (favorite-longshot bias) & near-certain carry study across recurring Kalshi series.
 *
 * Fetches settled markets + hourly (or 1-minute for short series) bid/ask candlesticks via Kalshi's public batch
 * candlesticks endpoint (sequential, <= 2 req/s, User-Agent: research-readonly/1.0), caches results outside the repo
 * in --out, and computes:
 *   1. Calibration across price bands x time-to-close phases x series, net of each series' exact API fee_multiplier
 *   2. Event-clustered standard errors AND event-level Wilson 95% lower bounds
 *   3. Chronological out-of-sample split (early half vs late half by event close time)
 *   4. Multiple-testing audit (total cells tested, Holm-Bonferroni / sign-consistency filter)
 *   5. Dedicated near-certain carry corner (0.93-0.99): realized win rate, net return, annualized yield vs T-bills
 *      (accounting for close_time -> settlement_ts lag!)
 *
 * Run from research/:
 *   node --import tsx scripts/ideas-gemini/calibration-multi.ts \
 *     --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/calibration \
 *     --days 60
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { KALSHI_BASE } from "../../src/venues/kalshi.js";
import {
  kalshiUnitTakerFee,
  simpleAnnualized,
  summarizeCalibrationCell,
  type CalibrationObs,
} from "../../src/ideas-gemini/stats.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const outDir = opt("out", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/calibration");
const days = Number(opt("days", "60"));
const fetchOnly = args.includes("--fetch-only");
const analyzeOnly = args.includes("--analyze-only");

const DEFAULT_SERIES = [
  "KXHIGHNY",
  "KXHIGHCHI",
  "KXHIGHMIA",
  "KXINXU",
  "KXAAAGASD",
  "KXGOLDD",
  "KXNBAGAME",
  "KXNHLGAME",
  "KXNFLGAME",
  "KXNCAAMBGAME",
  "KXITFMATCH",
  "KXRT",
];
const seriesList = opt("series", DEFAULT_SERIES.join(",")).split(",").filter(Boolean);

// Series configuration: ZERO ex-post volume filtering (minVol=0 everywhere to prevent survivorship/upset bias!).
// For large series, we subsample COMPLETE EVENTS uniformly across the date range, keeping 100% of markets in each event.
const SERIES_CFG: Record<string, { period: 1 | 60; lookbackH: number; maxEvents: number; cat: string }> = {
  KXHIGHNY:     { period: 60, lookbackH: 48,  maxEvents: 100, cat: "Weather" },
  KXHIGHCHI:    { period: 60, lookbackH: 48,  maxEvents: 100, cat: "Weather" },
  KXHIGHMIA:    { period: 60, lookbackH: 48,  maxEvents: 100, cat: "Weather" },
  KXINXU:       { period: 60, lookbackH: 30,  maxEvents: 35,  cat: "Index" },
  KXNASDAQ100U: { period: 60, lookbackH: 30,  maxEvents: 25,  cat: "Index" },
  KXAAAGASD:    { period: 60, lookbackH: 24,  maxEvents: 60,  cat: "Econ/Gas" },
  KXGOLDD:      { period: 60, lookbackH: 42,  maxEvents: 35,  cat: "Commodity" },
  KXWTI:        { period: 60, lookbackH: 48,  maxEvents: 35,  cat: "Commodity" },
  KXNBAGAME:    { period: 60, lookbackH: 72,  maxEvents: 450, cat: "Sports-Major" },
  KXNHLGAME:    { period: 60, lookbackH: 72,  maxEvents: 450, cat: "Sports-Major" },
  KXNFLGAME:    { period: 60, lookbackH: 120, maxEvents: 200, cat: "Sports-Major" },
  KXNCAAMBGAME: { period: 60, lookbackH: 48,  maxEvents: 450, cat: "Sports-College" },
  KXITFMATCH:   { period: 60, lookbackH: 24,  maxEvents: 450, cat: "Sports-Tennis" },
  KXRT:         { period: 60, lookbackH: 168, maxEvents: 50,  cat: "Entertainment" },
};

mkdirSync(outDir, { recursive: true });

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
        const ra = Number(r.headers.get("retry-after"));
        const backoff = Number.isFinite(ra) && ra > 0 ? Math.max(5500, ra * 1000) : 5500 + attempt * 2500;
        process.stderr.write(`  [429] backing off ${backoff}ms on ${path.slice(0, 70)}\n`);
        await sleep(backoff);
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

interface StoredSeries {
  series: string;
  category: string;
  feeType: string;
  feeMultiplier: number;
  period: 1 | 60;
  fetchedAt: string;
  minCloseTs: number;
  maxCloseTs: number;
  totalSettledListed: number;
  markets: StoredMarket[];
}

interface StoredMarket {
  ticker: string;
  eventTicker: string;
  result: "yes" | "no";
  openTs: number;
  closeTs: number;
  settleTs: number | null;
  volume: number;
  /** [endTsSec, yesBidClose, yesAskClose, volume] */
  candles: [number, number, number, number][];
}

async function fetchSeries(series: string): Promise<StoredSeries> {
  const cachePath = join(outDir, `${series}.json`);
  if (existsSync(cachePath)) {
    const cached = JSON.parse(readFileSync(cachePath, "utf8")) as StoredSeries;
    process.stderr.write(`[cache] ${series}: ${cached.markets.length} markets (${cached.feeType} x${cached.feeMultiplier})\n`);
    return cached;
  }
  const cfg = SERIES_CFG[series] ?? { period: 60 as const, lookbackH: 48, maxEvents: 100, cat: "Other" };
  const sMeta = await kalshiGet<{ series?: { fee_type?: string; fee_multiplier?: number; category?: string } }>(`/series/${encodeURIComponent(series)}`);
  const feeType = String(sMeta.series?.fee_type ?? "quadratic");
  const feeMultiplier = Number(sMeta.series?.fee_multiplier ?? 1);

  const now = Math.floor(Date.now() / 1000);
  const minClose = now - days * 86400;
  const rawMarkets: Record<string, any>[] = [];
  let cursor = "";
  for (let page = 0; page < 15; page++) {
    const q = `/markets?series_ticker=${encodeURIComponent(series)}&status=settled&min_close_ts=${minClose}&max_close_ts=${now}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const r = await kalshiGet<{ markets?: Record<string, any>[]; cursor?: string }>(q);
    const ms = r.markets ?? [];
    rawMarkets.push(...ms);
    cursor = r.cursor ?? "";
    if (!cursor || !ms.length || rawMarkets.length >= 6000) break;
  }

  // Keep ALL settled binary yes/no markets (ZERO ex-post volume filtering to avoid survivorship/upset bias!)
  const allBinary = rawMarkets
    .filter((m) => m.result === "yes" || m.result === "no")
    .map((m) => ({
      ticker: String(m.ticker),
      eventTicker: String(m.event_ticker),
      result: m.result as "yes" | "no",
      openTs: Math.floor(Date.parse(m.open_time) / 1000),
      closeTs: Math.floor(Date.parse(m.close_time) / 1000),
      settleTs: m.settlement_ts ? Math.floor(Date.parse(m.settlement_ts) / 1000) : null,
      volume: Number(m.volume_fp ?? 0),
    }))
    .filter((m) => Number.isFinite(m.openTs) && Number.isFinite(m.closeTs) && m.closeTs > m.openTs);

  // Group into complete events (never drop individual markets within a selected event!)
  const byEvent = new Map<string, typeof allBinary>();
  for (const m of allBinary) {
    const arr = byEvent.get(m.eventTicker) ?? [];
    arr.push(m);
    byEvent.set(m.eventTicker, arr);
  }
  let events = [...byEvent.values()].sort((a, b) => a[0].closeTs - b[0].closeTs);
  // If more events than maxEvents (or total markets > 1600), subsample COMPLETE EVENTS evenly across time
  const maxEvByMkts = events.length > 0 ? Math.max(10, Math.floor(1600 / (allBinary.length / events.length))) : cfg.maxEvents;
  const evCap = Math.min(cfg.maxEvents, maxEvByMkts);
  if (events.length > evCap) {
    const step = events.length / evCap;
    const picked: typeof events = [];
    for (let i = 0; i < evCap; i++) picked.push(events[Math.floor(i * step)]);
    events = picked;
  }
  const eligible = events.flat().sort((a, b) => a.closeTs - b.closeTs);

  // Group into time-bounded batches so each batch spans <= 7 days (for 60m) and <= 25 tickers
  const spanLimitS = cfg.period === 60 ? 7 * 86400 : 12 * 3600;
  const maxBatchTickers = 25;
  const batches: (typeof eligible)[] = [];
  let cur: typeof eligible = [];
  let curMinStart = Infinity;
  let curMaxEnd = -Infinity;

  for (const m of eligible) {
    const mStart = Math.max(m.openTs, m.closeTs - cfg.lookbackH * 3600);
    const mEnd = m.closeTs;
    const nextMin = Math.min(curMinStart, mStart);
    const nextMax = Math.max(curMaxEnd, mEnd);
    if (cur.length > 0 && (cur.length >= maxBatchTickers || nextMax - nextMin > spanLimitS)) {
      batches.push(cur);
      cur = [];
      curMinStart = Infinity;
      curMaxEnd = -Infinity;
    }
    cur.push(m);
    curMinStart = Math.min(curMinStart, mStart);
    curMaxEnd = Math.max(curMaxEnd, mEnd);
  }
  if (cur.length) batches.push(cur);

  process.stderr.write(`[fetch] ${series}: listed=${rawMarkets.length}, eligible=${eligible.length}, batches=${batches.length} (fee=${feeType} x${feeMultiplier})\n`);

  const candleMap = new Map<string, [number, number, number, number][]>();
  let batchErrs = 0;
  for (let b = 0; b < batches.length; b++) {
    const grp = batches[b];
    const startTs = Math.min(...grp.map((m) => Math.max(m.openTs, m.closeTs - cfg.lookbackH * 3600)));
    const endTs = Math.max(...grp.map((m) => m.closeTs));
    const tickers = grp.map((m) => m.ticker).join(",");
    try {
      const resp = await kalshiGet<{ markets?: { market_ticker: string; candlesticks?: Record<string, any>[] }[] }>(
        `/markets/candlesticks?market_tickers=${encodeURIComponent(tickers)}&start_ts=${startTs}&end_ts=${endTs}&period_interval=${cfg.period}`,
      );
      for (const mk of resp.markets ?? []) {
        const arr: [number, number, number, number][] = [];
        for (const c of mk.candlesticks ?? []) {
          const bid = Number(c.yes_bid?.close_dollars);
          const ask = Number(c.yes_ask?.close_dollars);
          const vol = Number(c.volume_fp ?? 0);
          if (Number.isFinite(bid) && Number.isFinite(ask)) {
            arr.push([Number(c.end_period_ts), bid, ask, Number.isFinite(vol) ? vol : 0]);
          }
        }
        candleMap.set(mk.market_ticker, arr);
      }
    } catch (e) {
      batchErrs++;
      process.stderr.write(`  [err] ${series} batch ${b}: ${(e as Error).message.slice(0, 120)}\n`);
    }
  }

  const stored: StoredSeries = {
    series,
    category: cfg.cat,
    feeType,
    feeMultiplier,
    period: cfg.period,
    fetchedAt: new Date().toISOString(),
    minCloseTs: minClose,
    maxCloseTs: now,
    totalSettledListed: rawMarkets.length,
    markets: eligible.map((m) => ({
      ...m,
      candles: (candleMap.get(m.ticker) ?? []).filter(([ts]) => ts >= m.openTs && ts <= m.closeTs),
    })),
  };
  writeFileSync(cachePath, JSON.stringify(stored));
  process.stderr.write(`[saved] ${series}: ${stored.markets.length} markets, ${stored.markets.filter((m) => m.candles.length > 0).length} with candles, errs=${batchErrs}, totalReqs=${reqCount}\n`);
  return stored;
}

// 1. Load or fetch all requested series
const datasets: StoredSeries[] = [];
for (const s of seriesList) {
  const cachePath = join(outDir, `${s}.json`);
  if (analyzeOnly) {
    if (!existsSync(cachePath)) {
      process.stderr.write(`[skip] ${s} not in cache\n`);
      continue;
    }
    datasets.push(JSON.parse(readFileSync(cachePath, "utf8")) as StoredSeries);
  } else {
    datasets.push(await fetchSeries(s));
  }
}

if (fetchOnly) {
  console.log(`Fetched ${datasets.length} series (${reqCount} API requests).`);
  process.exit(0);
}

// 2. Analyze calibration across price bands x time-to-close phases x series
const BANDS: [string, number, number][] = [
  ["0.01-0.10", 0.01, 0.10],
  ["0.10-0.25", 0.10, 0.25],
  ["0.25-0.45", 0.25, 0.45],
  ["0.45-0.55", 0.45, 0.55],
  ["0.55-0.75", 0.55, 0.75],
  ["0.75-0.90", 0.75, 0.90],
  ["0.90-0.95", 0.90, 0.95],
  ["0.95-0.99", 0.95, 0.995],
];

// Time-to-close phases (hours before close_time)
const PHASES: [string, number, number][] = [
  ["1-2h",   0.5,  2.5],
  ["3-8h",   2.5,  8.5],
  ["9-24h",  8.5, 24.5],
  ["25h+",  24.5, 9999],
];

// Dedicated near-certain carry bands (0.93-0.99)
const CARRY_BANDS: [string, number, number][] = [
  ["0.93-0.95", 0.93, 0.955],
  ["0.955-0.975", 0.955, 0.975],
  ["0.975-0.99", 0.975, 0.995],
];

console.log("\n======================================================================");
console.log("STUDY 1: MULTI-SERIES CALIBRATION & NEAR-CERTAIN CARRY (KALSHI)");
console.log("======================================================================");
console.log(`Series analyzed: ${datasets.length} | Lookback: ${days} days | API requests this run: ${reqCount}\n`);

console.log("Series summary:");
console.log("Series        | Cat            | Fee               | Mkts (w/cnd) | Events | Date range (UTC)            | Med set-cls(h) | YES%");
for (const ds of datasets) {
  const withC = ds.markets.filter((m) => m.candles.length > 0);
  const evs = new Set(withC.map((m) => m.eventTicker)).size;
  const minD = withC.length ? new Date(Math.min(...withC.map((m) => m.closeTs)) * 1000).toISOString().slice(0, 10) : "-";
  const maxD = withC.length ? new Date(Math.max(...withC.map((m) => m.closeTs)) * 1000).toISOString().slice(0, 10) : "-";
  const gaps = withC.filter((m) => m.settleTs && m.settleTs >= m.closeTs).map((m) => (m.settleTs! - m.closeTs) / 3600).sort((a, b) => a - b);
  const medGap = gaps.length ? gaps[Math.floor(gaps.length / 2)].toFixed(2) : "-";
  const yesPct = withC.length ? ((withC.filter((m) => m.result === "yes").length / withC.length) * 100).toFixed(1) : "-";
  console.log(
    `${ds.series.padEnd(13)} | ${ds.category.padEnd(14)} | ${(ds.feeType.replace("quadratic", "quad") + " x" + ds.feeMultiplier).padEnd(17)} | ` +
    `${String(ds.markets.length).padStart(4)} (${String(withC.length).padStart(4)})  | ${String(evs).padStart(6)} | ${minD} to ${maxD}    | ${String(medGap).padStart(14)} | ${yesPct}%`,
  );
}

// Build observations: for each market & hourly candle, taker can buy YES at yesAsk (if 0 < yesBid < yesAsk < 1)
// or buy NO at 1 - yesBid (same two-sided filter, so we never count empty/one-sided phantom quotes!).
// Also require spread <= 0.15 so we don't include dead 0.01/0.99 placeholder quotes.
interface TaggedObs extends CalibrationObs {
  series: string;
  category: string;
  phase: string;
  band: string;
  half: "early" | "late";
  side: "YES" | "NO";
  hrsToSettle: number;
}

const allObs: TaggedObs[] = [];
let skippedOneSided = 0;
let skippedWide = 0;

for (const ds of datasets) {
  const withC = ds.markets.filter((m) => m.candles.length > 0);
  if (!withC.length) continue;
  // Chronological split by event close time
  const eventClose = new Map<string, number>();
  for (const m of withC) eventClose.set(m.eventTicker, Math.max(eventClose.get(m.eventTicker) ?? 0, m.closeTs));
  const sortedEvCloses = [...eventClose.values()].sort((a, b) => a - b);
  const splitTs = sortedEvCloses[Math.floor(sortedEvCloses.length / 2)];

  for (const m of withC) {
    const half: "early" | "late" = (eventClose.get(m.eventTicker) ?? m.closeTs) < splitTs ? "early" : "late";
    const settleTs = m.settleTs && m.settleTs >= m.closeTs ? m.settleTs : m.closeTs + 3600;
    for (const [endTs, bid, ask] of m.candles) {
      const hrsLeft = (m.closeTs - endTs) / 3600;
      if (hrsLeft < 0.5) continue;
      if (!(bid > 0 && ask < 1 && ask > bid)) {
        skippedOneSided++;
        continue;
      }
      if (ask - bid > 0.15) {
        skippedWide++;
        continue;
      }
      const phaseObj = PHASES.find(([, lo, hi]) => hrsLeft >= lo && hrsLeft < hi);
      if (!phaseObj) continue;
      const hrsToSettle = Math.max(0.5, (settleTs - endTs) / 3600);

      for (const [side, p, won] of [
        ["YES", ask, m.result === "yes"],
        ["NO", 1 - bid, m.result === "no"],
      ] as ["YES" | "NO", number, boolean][]) {
        const bandObj = BANDS.find(([, lo, hi]) => p >= lo && p < hi);
        if (!bandObj) continue;
        allObs.push({
          series: ds.series,
          category: ds.category,
          phase: phaseObj[0],
          band: bandObj[0],
          half,
          side,
          hrsToSettle,
          clusterId: m.eventTicker,
          marketId: m.ticker,
          price: p,
          fee: kalshiUnitTakerFee(p, ds.feeMultiplier),
          won,
        });
      }
    }
  }
}

console.log(`\nTotal two-sided (spread<=15c) taker observations: ${allObs.length.toLocaleString()} (skipped one-sided: ${skippedOneSided.toLocaleString()}, wide>15c: ${skippedWide.toLocaleString()})`);

// A. Pooled across ALL 12 series by price band (classic FLB check!)
console.log("\n--- A. POOLED CALIBRATION BY PRICE BAND (all 12 series, all phases) ---");
console.log("Band      |     n   | mkts | events | avgPx | fee   | breakEv |  win% | net/ct (evSE)   |  t    | wilsonLB | early net | late net");
for (const [bName] of BANDS) {
  const sub = allObs.filter((o) => o.band === bName);
  const st = summarizeCalibrationCell(sub);
  const stE = summarizeCalibrationCell(sub.filter((o) => o.half === "early"));
  const stL = summarizeCalibrationCell(sub.filter((o) => o.half === "late"));
  if (!st) continue;
  console.log(
    `${bName.padEnd(9)} | ${String(st.n).padStart(7)} | ${String(st.markets).padStart(4)} | ${String(st.clusters).padStart(6)} | ` +
    `${st.avgPrice.toFixed(3)} | ${(st.avgFee * 100).toFixed(2)}c | ${(st.breakEven * 100).toFixed(2)}% | ${(st.winRate * 100).toFixed(2)}% | ` +
    `${(st.meanNet >= 0 ? "+" : "") + (st.meanNet * 100).toFixed(2)}c (${(st.clusterSe * 100).toFixed(2)}c)`.padEnd(15) + ` | ` +
    `${st.tStat.toFixed(2).padStart(5)} | ${(st.wilsonLower * 100).toFixed(2).padStart(6)}%  | ` +
    `${stE ? ((stE.meanNet >= 0 ? "+" : "") + (stE.meanNet * 100).toFixed(2) + "c").padStart(9) : "      n/a"} | ` +
    `${stL ? ((stL.meanNet >= 0 ? "+" : "") + (stL.meanNet * 100).toFixed(2) + "c").padStart(8) : "     n/a"}`,
  );
}

// B. Per-series x price band x phase grid (full multiple-testing scan!)
// Criteria for a surviving candidate cell:
//   - >= 15 distinct events (clusters) and >= 30 observations
//   - meanNet > 0
//   - event-level Wilson 95% lower bound > breakEven
//   - positive meanNet in BOTH chronological halves (early > 0 AND late > 0)
let cellsTested = 0;
let cellsPos = 0;
let cellsWilsonPass = 0;
const survivors: string[] = [];
const allCellRows: {
  series: string; phase: string; band: string;
  st: NonNullable<ReturnType<typeof summarizeCalibrationCell>>;
  stE: ReturnType<typeof summarizeCalibrationCell>;
  stL: ReturnType<typeof summarizeCalibrationCell>;
  passesAll: boolean;
}[] = [];

for (const ds of datasets) {
  for (const [pName] of PHASES) {
    for (const [bName] of BANDS) {
      const sub = allObs.filter((o) => o.series === ds.series && o.phase === pName && o.band === bName);
      if (sub.length < 30) continue;
      const st = summarizeCalibrationCell(sub);
      if (!st || st.clusters < 15) continue;
      cellsTested++;
      if (st.meanNet > 0) cellsPos++;
      const wilsonPass = st.wilsonLower > st.breakEven;
      if (wilsonPass) cellsWilsonPass++;
      const stE = summarizeCalibrationCell(sub.filter((o) => o.half === "early"));
      const stL = summarizeCalibrationCell(sub.filter((o) => o.half === "late"));
      const bothHalves = Boolean(stE && stL && stE.clusters >= 5 && stL.clusters >= 5 && stE.meanNet > 0 && stL.meanNet > 0);
      const passesAll = st.meanNet > 0 && wilsonPass && bothHalves;
      allCellRows.push({ series: ds.series, phase: pName, band: bName, st, stE, stL, passesAll });
      if (passesAll) {
        survivors.push(
          `${ds.series} | ${pName} | ${bName}: n=${st.n}, mkts=${st.markets}, ev=${st.clusters}, avgPx=${st.avgPrice.toFixed(3)}, ` +
          `win=${(st.winRate * 100).toFixed(2)}% (LB=${(st.wilsonLower * 100).toFixed(2)}% > BE=${(st.breakEven * 100).toFixed(2)}%), ` +
          `net=+${(st.meanNet * 100).toFixed(2)}c (evSE ${(st.clusterSe * 100).toFixed(2)}c, t=${st.tStat.toFixed(2)}), ` +
          `early=+${(stE!.meanNet * 100).toFixed(2)}c (ev=${stE!.clusters}), late=+${(stL!.meanNet * 100).toFixed(2)}c (ev=${stL!.clusters})`,
        );
      }
    }
  }
}

console.log(`\n--- B. SERIES x PHASE x BAND GRID AUDIT ---`);
console.log(`Cells tested (n>=30, events>=15): ${cellsTested}`);
console.log(`Cells with meanNet > 0: ${cellsPos} (${((cellsPos / Math.max(1, cellsTested)) * 100).toFixed(1)}%)`);
console.log(`Cells with event-level Wilson 95% LB > breakEven: ${cellsWilsonPass}`);
console.log(`Cells passing ALL (meanNet>0, Wilson LB > BE, BOTH chronological halves > 0): ${survivors.length}`);
for (const s of survivors) console.log("  SURVIVOR:", s);

console.log("\nTop 20 cells by net/ct (regardless of Wilson/OOS, for transparency):");
console.log("Series       | Phase | Band      |    n  |  ev | avgPx |  win%  |  BE%   |  WLB%  | net/ct  |   t   | early   | late    | pass?");
for (const r of [...allCellRows].sort((a, b) => b.st.meanNet - a.st.meanNet).slice(0, 20)) {
  const eStr = r.stE ? `${r.stE.meanNet >= 0 ? "+" : ""}${(r.stE.meanNet * 100).toFixed(2)}c` : "n/a";
  const lStr = r.stL ? `${r.stL.meanNet >= 0 ? "+" : ""}${(r.stL.meanNet * 100).toFixed(2)}c` : "n/a";
  console.log(
    `${r.series.padEnd(12)} | ${r.phase.padEnd(5)} | ${r.band.padEnd(9)} | ${String(r.st.n).padStart(5)} | ${String(r.st.clusters).padStart(3)} | ` +
    `${r.st.avgPrice.toFixed(3)} | ${(r.st.winRate * 100).toFixed(2).padStart(6)} | ${(r.st.breakEven * 100).toFixed(2).padStart(6)} | ${(r.st.wilsonLower * 100).toFixed(2).padStart(6)} | ` +
    `${(r.st.meanNet >= 0 ? "+" : "") + (r.st.meanNet * 100).toFixed(2) + "c"}`.padStart(7) + ` | ${r.st.tStat.toFixed(2).padStart(5)} | ` +
    `${eStr.padStart(7)} | ${lStr.padStart(7)} | ${r.passesAll ? "YES" : "no"}`,
  );
}

// C. Per-series pooled (all phases) in high-price (0.85-0.99) vs low-price (0.01-0.15) to test FLB cleanly
console.log("\n--- C. PER-SERIES FAVORITE (0.85-0.99) vs LONGSHOT (0.01-0.15) SUMMARY ---");
console.log("Series       | Cat            | FAV(0.85-0.99): ev  win%  BE%  net/ct  WLB%  early/late   | LONG(0.01-0.15): ev  win%  BE%  net/ct");
for (const ds of datasets) {
  const fav = allObs.filter((o) => o.series === ds.series && o.price >= 0.85 && o.price < 0.995);
  const lng = allObs.filter((o) => o.series === ds.series && o.price >= 0.01 && o.price < 0.15);
  const sf = summarizeCalibrationCell(fav);
  const sfE = summarizeCalibrationCell(fav.filter((o) => o.half === "early"));
  const sfL = summarizeCalibrationCell(fav.filter((o) => o.half === "late"));
  const sl = summarizeCalibrationCell(lng);
  const fStr = sf
    ? `ev=${String(sf.clusters).padStart(3)} ${(sf.winRate * 100).toFixed(1)}%/${(sf.breakEven * 100).toFixed(1)}% ${(sf.meanNet >= 0 ? "+" : "") + (sf.meanNet * 100).toFixed(2)}c WLB=${(sf.wilsonLower * 100).toFixed(1)}% (${sfE ? (sfE.meanNet * 100).toFixed(1) : "-"}/${sfL ? (sfL.meanNet * 100).toFixed(1) : "-"})`
    : "no data";
  const lStr = sl
    ? `ev=${String(sl.clusters).padStart(3)} ${(sl.winRate * 100).toFixed(1)}%/${(sl.breakEven * 100).toFixed(1)}% ${(sl.meanNet >= 0 ? "+" : "") + (sl.meanNet * 100).toFixed(2)}c`
    : "no data";
  console.log(`${ds.series.padEnd(12)} | ${ds.category.padEnd(14)} | ${fStr.padEnd(57)} | ${lStr}`);
}

// D. DEDICATED NEAR-CERTAIN CARRY ANALYSIS (Seed 3: 0.93-0.99, including realized annualized yield after settlement lag!)
console.log("\n--- D. NEAR-CERTAIN CARRY (0.93-0.99) BY SERIES (WITH SETTLEMENT-TIME ANNUALIZATION) ---");
console.log("Series       | Band        |   n  | mkts |  ev | avgPx |  win%  |  BE%   |  WLB%  | net/ct  | medHold(h) | annYield | early / late");
for (const ds of datasets) {
  for (const [cbName, lo, hi] of CARRY_BANDS) {
    const sub = allObs.filter((o) => o.series === ds.series && o.price >= lo && o.price < hi);
    if (sub.length < 20) continue;
    const st = summarizeCalibrationCell(sub);
    if (!st || st.clusters < 10) continue;
    const stE = summarizeCalibrationCell(sub.filter((o) => o.half === "early"));
    const stL = summarizeCalibrationCell(sub.filter((o) => o.half === "late"));
    const holds = sub.map((o) => o.hrsToSettle).sort((a, b) => a - b);
    const medH = holds[Math.floor(holds.length / 2)];
    const meanH = holds.reduce((a, b) => a + b, 0) / holds.length;
    const ann = simpleAnnualized(st.meanNet, st.avgPrice + st.avgFee, meanH / 24);
    console.log(
      `${ds.series.padEnd(12)} | ${cbName.padEnd(11)} | ${String(st.n).padStart(4)} | ${String(st.markets).padStart(4)} | ${String(st.clusters).padStart(3)} | ` +
      `${st.avgPrice.toFixed(3)} | ${(st.winRate * 100).toFixed(2).padStart(6)} | ${(st.breakEven * 100).toFixed(2).padStart(6)} | ${(st.wilsonLower * 100).toFixed(2).padStart(6)} | ` +
      `${(st.meanNet >= 0 ? "+" : "") + (st.meanNet * 100).toFixed(2) + "c"}`.padStart(7) + ` | ${medH.toFixed(1).padStart(10)} | ` +
      `${(ann >= 0 ? "+" : "") + (ann * 100).toFixed(1) + "%"}`.padStart(8) + ` | ` +
      `${stE ? (stE.meanNet * 100).toFixed(2) + "c" : "n/a"} / ${stL ? (stL.meanNet * 100).toFixed(2) + "c" : "n/a"}`,
    );
  }
}

// Also pooled carry across ALL 12 series for 0.93-0.99 by sub-band and by YES vs NO
console.log("\n--- D2. POOLED NEAR-CERTAIN CARRY (0.93-0.99) ACROSS ALL 12 SERIES ---");
for (const [cbName, lo, hi] of [["0.93-0.99 (all)", 0.93, 0.995] as [string, number, number], ...CARRY_BANDS]) {
  const sub = allObs.filter((o) => o.price >= lo && o.price < hi);
  const st = summarizeCalibrationCell(sub);
  if (!st) continue;
  const stE = summarizeCalibrationCell(sub.filter((o) => o.half === "early"));
  const stL = summarizeCalibrationCell(sub.filter((o) => o.half === "late"));
  const meanH = sub.reduce((a, o) => a + o.hrsToSettle, 0) / sub.length;
  const ann = simpleAnnualized(st.meanNet, st.avgPrice + st.avgFee, meanH / 24);
  console.log(
    `  ${cbName.padEnd(16)} | n=${String(st.n).padStart(6)} mkts=${String(st.markets).padStart(4)} ev=${String(st.clusters).padStart(4)} | ` +
    `avgPx=${st.avgPrice.toFixed(4)} win=${(st.winRate * 100).toFixed(2)}% BE=${(st.breakEven * 100).toFixed(2)}% WLB=${(st.wilsonLower * 100).toFixed(2)}% | ` +
    `net=${st.meanNet >= 0 ? "+" : ""}${(st.meanNet * 100).toFixed(3)}c (evSE ${(st.clusterSe * 100).toFixed(3)}c, t=${st.tStat.toFixed(2)}) | ` +
    `meanHold=${meanH.toFixed(1)}h ann=${ann >= 0 ? "+" : ""}${(ann * 100).toFixed(1)}% | early=${stE ? (stE.meanNet * 100).toFixed(2) : "-"}c late=${stL ? (stL.meanNet * 100).toFixed(2) : "-"}c`,
  );
}

// E. YES vs NO asymmetry pooled across series (do retail buyers overpay for YES vs NO?)
console.log("\n--- E. YES vs NO ASYMMETRY BY SERIES (ALL BANDS POOLED) ---");
for (const ds of datasets) {
  const y = summarizeCalibrationCell(allObs.filter((o) => o.series === ds.series && o.side === "YES"));
  const n = summarizeCalibrationCell(allObs.filter((o) => o.series === ds.series && o.side === "NO"));
  if (!y || !n) continue;
  console.log(
    `  ${ds.series.padEnd(12)} | YES: n=${String(y.n).padStart(5)} avgPx=${y.avgPrice.toFixed(3)} win=${(y.winRate * 100).toFixed(1)}% net=${(y.meanNet * 100).toFixed(2)}c (SE ${(y.clusterSe * 100).toFixed(2)}c) | ` +
    `NO: n=${String(n.n).padStart(5)} avgPx=${n.avgPrice.toFixed(3)} win=${(n.winRate * 100).toFixed(1)}% net=${(n.meanNet * 100).toFixed(2)}c (SE ${(n.clusterSe * 100).toFixed(2)}c)`,
  );
}
