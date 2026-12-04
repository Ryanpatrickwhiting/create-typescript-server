/**
 * Study 3b (Seed 2 & Seed 3 Deep Dive):
 *   1. Check settled history + candles + settlement lags for Kalshi's highest-depth $0.99 weekly/monthly carry series:
 *      IMF PortWatch shipping (KXHORMUZWEEKLY, KXSUEZWEEKLY, KXPANAMAWEEKLY, KXBABELMANDEBWEEKLY) and
 *      Carbon Arc alternative-data indices (KXUBERAPP, KXLYFTAPP, KXSTREAMARRAY, KXDDSFT).
 *   2. Test Kalshi /historical/markets (pre-2026-10-04) to extend Near-Certain Carry history beyond 60 days
 *      (up to 180-240 days!) on KXHIGHNY, KXHIGHCHI, KXHIGHMIA, KXAAAGASD.
 *
 * Strictly sequential Kalshi requests (<= 2 req/s, User-Agent: research-readonly/1.0).
 *
 * Run from research/:
 *   node --import tsx scripts/ideas-gemini/carry-deep-dive.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/carry-deep.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { KALSHI_BASE } from "../../src/venues/kalshi.js";
import { kalshiUnitTakerFee, simpleAnnualized, summarizeCalibrationCell, type CalibrationObs } from "../../src/ideas-gemini/stats.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const outFile = opt("out", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/carry-deep.json");
const useCache = args.includes("--use-cache");

mkdirSync(dirname(outFile), { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let reqCount = 0;
let lastReq = 0;

async function kalshiGet<T>(path: string): Promise<T> {
  const url = `${KALSHI_BASE}${path}`;
  for (let i = 0; i < 7; i++) {
    const wait = lastReq + 550 - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    reqCount++;
    const r = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "research-readonly/1.0" },
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 429) { await sleep(5500 + i * 2500); continue; }
    if (r.status >= 500) { await sleep(2000 * (i + 1)); continue; }
    const text = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status} ${path.slice(0, 90)}: ${text.slice(0, 180)}`);
    return JSON.parse(text) as T;
  }
  throw new Error(`Retry exhausted: ${path}`);
}

const CARRY_DEEP_SERIES = [
  "KXHORMUZWEEKLY",
  "KXSUEZWEEKLY",
  "KXPANAMAWEEKLY",
  "KXBABELMANDEBWEEKLY",
  "KXUBERAPP",
  "KXLYFTAPP",
  "KXSTREAMARRAY",
  "KXDDSFT",
];

const LONG_HIST_SERIES = ["KXHIGHNY", "KXHIGHCHI", "KXHIGHMIA", "KXAAAGASD"];

interface StoredDeep {
  fetchedAt: string;
  altDataSeries: Record<string, {
    feeType: string;
    feeMultiplier: number;
    markets: { ticker: string; eventTicker: string; result: "yes" | "no"; openTs: number; closeTs: number; settleTs: number | null; volume: number; candles: [number, number, number][] }[];
  }>;
  historicalExtension: Record<string, {
    totalHistListed: number;
    sampledMarkets: { ticker: string; eventTicker: string; result: "yes" | "no"; openTs: number; closeTs: number; settleTs: number | null; volume: number; candles: [number, number, number][] }[];
  }>;
}

let data: StoredDeep;

if (useCache && existsSync(outFile)) {
  data = JSON.parse(readFileSync(outFile, "utf8")) as StoredDeep;
} else {
  const altDataSeries: StoredDeep["altDataSeries"] = {};
  const now = Math.floor(Date.now() / 1000);
  const minClose = now - 60 * 86400;

  // 1. Fetch shipping & Carbon Arc settled markets + hourly candles
  for (const s of CARRY_DEEP_SERIES) {
    const sm = await kalshiGet<{ series?: { fee_type?: string; fee_multiplier?: number } }>(`/series/${s}`);
    const mk = await kalshiGet<{ markets?: Record<string, any>[] }>(
      `/markets?series_ticker=${s}&status=settled&min_close_ts=${minClose}&max_close_ts=${now}&limit=500`,
    );
    const ms = (mk.markets ?? [])
      .filter((m) => m.result === "yes" || m.result === "no")
      .map((m) => ({
        ticker: String(m.ticker),
        eventTicker: String(m.event_ticker),
        result: m.result as "yes" | "no",
        openTs: Math.floor(Date.parse(m.open_time) / 1000),
        closeTs: Math.floor(Date.parse(m.close_time) / 1000),
        settleTs: m.settlement_ts ? Math.floor(Date.parse(m.settlement_ts) / 1000) : null,
        volume: Number(m.volume_fp ?? 0),
        candles: [] as [number, number, number][],
      }))
      .sort((a, b) => a.closeTs - b.closeTs);

    // Group by event and fetch batch hourly candles (last 7 days before close)
    const byEv = new Map<string, typeof ms>();
    for (const m of ms) {
      const a = byEv.get(m.eventTicker) ?? [];
      a.push(m);
      byEv.set(m.eventTicker, a);
    }
    for (const [, evMkts] of byEv) {
      for (let i = 0; i < evMkts.length; i += 25) {
        const grp = evMkts.slice(i, i + 25);
        const endTs = Math.max(...grp.map((m) => m.closeTs));
        const startTs = Math.max(Math.min(...grp.map((m) => m.openTs)), endTs - 7 * 86400);
        const tickers = grp.map((m) => m.ticker).join(",");
        try {
          const cr = await kalshiGet<{ markets?: { market_ticker: string; candlesticks?: Record<string, any>[] }[] }>(
            `/markets/candlesticks?market_tickers=${encodeURIComponent(tickers)}&start_ts=${startTs}&end_ts=${endTs}&period_interval=60`,
          );
          const cmap = new Map<string, [number, number, number][]>();
          for (const mkc of cr.markets ?? []) {
            const arr: [number, number, number][] = [];
            for (const c of mkc.candlesticks ?? []) {
              const b = Number(c.yes_bid?.close_dollars), a = Number(c.yes_ask?.close_dollars);
              if (Number.isFinite(b) && Number.isFinite(a)) arr.push([Number(c.end_period_ts), b, a]);
            }
            cmap.set(mkc.market_ticker, arr);
          }
          for (const m of grp) m.candles = cmap.get(m.ticker) ?? [];
        } catch (e) {
          process.stderr.write(`  [err] ${s}: ${(e as Error).message.slice(0, 90)}\n`);
        }
      }
    }
    altDataSeries[s] = {
      feeType: String(sm.series?.fee_type ?? "quadratic"),
      feeMultiplier: Number(sm.series?.fee_multiplier ?? 1),
      markets: ms,
    };
    process.stderr.write(`[alt] ${s}: ${ms.length} settled mkts (${byEv.size} events), reqs=${reqCount}\n`);
  }

  // 2. Extend weather & gas history BEFORE the Oct 4 cutoff using /historical/markets!
  // Sample 15 complete historical events per series (spanning Jun-Sep 2026) via /historical/markets/{t}/candlesticks
  // Wait: first test whether /historical/markets accepts series_ticker and returns full historical rows.
  const historicalExtension: StoredDeep["historicalExtension"] = {};
  const histCutoff = Date.UTC(2026, 9, 4) / 1000;
  const histMin = histCutoff - 120 * 86400; // Jun 6 to Oct 4, 2026 (120 extra days!)

  for (const s of LONG_HIST_SERIES) {
    const raw: Record<string, any>[] = [];
    let cursor = "";
    try {
      for (let page = 0; page < 4; page++) {
        // /historical/markets supports event_ticker or tickers or cursor; test series_ticker param
        const r = await kalshiGet<{ markets?: Record<string, any>[]; cursor?: string }>(
          `/historical/markets?series_ticker=${encodeURIComponent(s)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        );
        const ms = (r.markets ?? []).filter((m) => String(m.ticker || "").startsWith(s + "-"));
        raw.push(...ms);
        cursor = r.cursor ?? "";
        if (!cursor || !r.markets?.length || raw.length >= 2000) break;
      }
    } catch (e) {
      process.stderr.write(`  [hist-err] ${s}: ${(e as Error).message.slice(0, 100)}\n`);
    }

    const bin = raw
      .filter((m) => (m.result === "yes" || m.result === "no") && Date.parse(m.close_time) / 1000 >= histMin)
      .map((m) => ({
        ticker: String(m.ticker),
        eventTicker: String(m.event_ticker),
        result: m.result as "yes" | "no",
        openTs: Math.floor(Date.parse(m.open_time) / 1000),
        closeTs: Math.floor(Date.parse(m.close_time) / 1000),
        settleTs: m.settlement_ts ? Math.floor(Date.parse(m.settlement_ts) / 1000) : null,
        volume: Number(m.volume_fp ?? m.volume ?? 0),
        candles: [] as [number, number, number][],
      }));

    // Group into complete events and subsample evenly (up to 12 events for weather = 72 mkts; 4 events for gas)
    const byEv = new Map<string, typeof bin>();
    for (const m of bin) {
      const a = byEv.get(m.eventTicker) ?? [];
      a.push(m);
      byEv.set(m.eventTicker, a);
    }
    const evList = [...byEv.values()].sort((a, b) => a[0].closeTs - b[0].closeTs);
    const targetEvs = s === "KXAAAGASD" ? 8 : 15;
    const pickedEvs: typeof evList = [];
    if (evList.length > 0) {
      const nPick = Math.min(targetEvs, evList.length);
      for (let i = 0; i < nPick; i++) pickedEvs.push(evList[Math.floor((i * evList.length) / nPick)]);
    }
    const sampled = pickedEvs.flat();
    process.stderr.write(`[hist] ${s}: totalHist=${raw.length}, in120d=${bin.length} (${evList.length} evs), fetching candles for ${sampled.length} mkts (${pickedEvs.length} evs)\n`);

    // Fetch single-market historical hourly candles (cap at 90 markets per series)
    const toFetch = sampled.slice(0, 90);
    for (const m of toFetch) {
      const startTs = Math.max(m.openTs, m.closeTs - 48 * 3600);
      try {
        const cr = await kalshiGet<{ candlesticks?: Record<string, any>[] }>(
          `/historical/markets/${encodeURIComponent(m.ticker)}/candlesticks?start_ts=${startTs}&end_ts=${m.closeTs}&period_interval=60`,
        );
        for (const c of cr.candlesticks ?? []) {
          const b = Number(c.yes_bid?.close_dollars ?? c.yes_bid?.close);
          const a = Number(c.yes_ask?.close_dollars ?? c.yes_ask?.close);
          if (Number.isFinite(b) && Number.isFinite(a)) m.candles.push([Number(c.end_period_ts), b, a]);
        }
      } catch (e) {
        process.stderr.write(`  [hist-cnd-err] ${m.ticker}: ${(e as Error).message.slice(0, 80)}\n`);
      }
    }
    historicalExtension[s] = { totalHistListed: raw.length, sampledMarkets: toFetch };
  }

  data = { fetchedAt: new Date().toISOString(), altDataSeries, historicalExtension };
  writeFileSync(outFile, JSON.stringify(data));
}

// ---------- ANALYSIS ----------
console.log("\n======================================================================");
console.log("STUDY 3B: ALTERNATIVE-DATA $0.99 CARRY SERIES & LONGER-HISTORY CHECK");
console.log("======================================================================");

console.log("\n--- 1. WEEKLY SHIPPING (IMF PORTWATCH) & MONTHLY CARBON ARC SERIES (0.93-0.99 CARRY) ---");
console.log("Series               | Mkts | Ev | Med set-cls(h) | 0.93-0.99: n   ev  avgPx  win%   BE%    WLB%   net/ct (evSE)   | annYield");
const altAllObs: CalibrationObs[] = [];
const altAllHolds: number[] = [];
for (const [s, obj] of Object.entries(data.altDataSeries)) {
  const evs = new Set(obj.markets.map((m) => m.eventTicker)).size;
  const gaps = obj.markets.filter((m) => m.settleTs && m.settleTs >= m.closeTs).map((m) => (m.settleTs! - m.closeTs) / 3600).sort((a, b) => a - b);
  const medGap = gaps.length ? gaps[Math.floor(gaps.length / 2)].toFixed(2) : "-";
  const obs: CalibrationObs[] = [];
  const holds: number[] = [];
  for (const m of obj.markets) {
    const settleTs = m.settleTs && m.settleTs >= m.closeTs ? m.settleTs : m.closeTs + 3600;
    for (const [endTs, bid, ask] of m.candles) {
      if (!(bid > 0 && ask < 1 && ask > bid && ask - bid <= 0.15)) continue;
      if (m.closeTs - endTs < 1800) continue;
      for (const [p, won] of [[ask, m.result === "yes"], [1 - bid, m.result === "no"]] as [number, boolean][]) {
        if (p >= 0.93 && p <= 0.995) {
          const o = { clusterId: m.eventTicker, marketId: m.ticker, price: p, fee: kalshiUnitTakerFee(p, obj.feeMultiplier), won };
          const h = Math.max(0.5, (settleTs - endTs) / 3600);
          obs.push(o);
          altAllObs.push(o);
          holds.push(h);
          altAllHolds.push(h);
        }
      }
    }
  }
  const st = summarizeCalibrationCell(obs);
  if (!st) {
    console.log(`${s.padEnd(20)} | ${String(obj.markets.length).padStart(4)} | ${String(evs).padStart(2)} | ${String(medGap).padStart(14)} | no 0.93-0.99 two-sided obs`);
    continue;
  }
  const meanH = holds.reduce((a, b) => a + b, 0) / holds.length;
  const ann = simpleAnnualized(st.meanNet, st.avgPrice + st.avgFee, meanH / 24);
  console.log(
    `${s.padEnd(20)} | ${String(obj.markets.length).padStart(4)} | ${String(evs).padStart(2)} | ${String(medGap).padStart(14)} | ` +
    `${String(st.n).padStart(4)} ${String(st.clusters).padStart(2)} ${st.avgPrice.toFixed(3)} ${(st.winRate * 100).toFixed(2).padStart(6)}% ${(st.breakEven * 100).toFixed(2).padStart(6)}% ${(st.wilsonLower * 100).toFixed(2).padStart(6)}% ` +
    `${(st.meanNet >= 0 ? "+" : "") + (st.meanNet * 100).toFixed(2)}c (${(st.clusterSe * 100).toFixed(2)}c)`.padEnd(16) + `| ${(ann >= 0 ? "+" : "") + (ann * 100).toFixed(0)}%`,
  );
}
const stAltAll = summarizeCalibrationCell(altAllObs);
if (stAltAll) {
  const meanH = altAllHolds.reduce((a, b) => a + b, 0) / altAllHolds.length;
  const ann = simpleAnnualized(stAltAll.meanNet, stAltAll.avgPrice + stAltAll.avgFee, meanH / 24);
  console.log(
    `POOLED ALT-DATA      | n=${stAltAll.n}, mkts=${stAltAll.markets}, ev=${stAltAll.clusters} | ` +
    `avgPx=${stAltAll.avgPrice.toFixed(4)} win=${(stAltAll.winRate * 100).toFixed(2)}% BE=${(stAltAll.breakEven * 100).toFixed(2)}% WLB=${(stAltAll.wilsonLower * 100).toFixed(2)}% | ` +
    `net=${stAltAll.meanNet >= 0 ? "+" : ""}${(stAltAll.meanNet * 100).toFixed(2)}c (evSE ${(stAltAll.clusterSe * 100).toFixed(2)}c, t=${stAltAll.tStat.toFixed(2)}) | meanHold=${meanH.toFixed(1)}h ann=${(ann >= 0 ? "+" : "") + (ann * 100).toFixed(0)}%`,
  );
}

console.log("\n--- 2. LONGER-HISTORY OUT-OF-SAMPLE CHECK (PRE-OCT-4 /historical/markets vs OCT-DEC) ---");
const calDir = "C:/Users/Ryanp/Projects/research-ideas-data/gemini/calibration";
const wxPooledRecent: CalibrationObs[] = [];
const wxPooledHist: CalibrationObs[] = [];

for (const s of LONG_HIST_SERIES) {
  const recPath = `${calDir}/${s}.json`;
  const recDs = existsSync(recPath) ? JSON.parse(readFileSync(recPath, "utf8")) : { markets: [] };
  const histObj = data.historicalExtension[s] ?? { totalHistListed: 0, sampledMarkets: [] };

  const toCarryObs = (markets: any[]) => {
    const out: CalibrationObs[] = [];
    for (const m of markets) {
      for (const c of m.candles ?? []) {
        const [endTs, bid, ask] = c;
        if (m.closeTs - endTs < 1800) continue;
        if (!(bid > 0 && ask < 1 && ask > bid && ask - bid <= 0.15)) continue;
        for (const [p, won] of [[ask, m.result === "yes"], [1 - bid, m.result === "no"]] as [number, boolean][]) {
          if (p >= 0.93 && p <= 0.995) out.push({ clusterId: m.eventTicker, marketId: m.ticker, price: p, fee: kalshiUnitTakerFee(p, 1), won });
        }
      }
    }
    return out;
  };

  const rObs = toCarryObs(recDs.markets);
  const hObs = toCarryObs(histObj.sampledMarkets);
  if (s.startsWith("KXHIGH")) {
    wxPooledRecent.push(...rObs);
    wxPooledHist.push(...hObs);
  }
  const sr = summarizeCalibrationCell(rObs);
  const sh = summarizeCalibrationCell(hObs);
  const sAll = summarizeCalibrationCell([...hObs, ...rObs]);
  const fmt = (st: ReturnType<typeof summarizeCalibrationCell>, mkts: any[]) => {
    if (!st) return "no data";
    const hs: number[] = [];
    for (const m of mkts) {
      const sTs = m.settleTs && m.settleTs >= m.closeTs ? m.settleTs : m.closeTs + 3600;
      for (const [endTs, bid, ask] of m.candles ?? []) {
        if (m.closeTs - endTs < 1800 || !(bid > 0 && ask < 1 && ask > bid && ask - bid <= 0.15)) continue;
        for (const p of [ask, 1 - bid]) if (p >= 0.93 && p <= 0.995) hs.push(Math.max(0.5, (sTs - endTs) / 3600));
      }
    }
    const mh = hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : NaN;
    const ann = Number.isFinite(mh) ? simpleAnnualized(st.meanNet, st.avgPrice + st.avgFee, mh / 24) : NaN;
    return `ev=${String(st.clusters).padStart(3)} n=${String(st.n).padStart(4)} avgPx=${st.avgPrice.toFixed(4)} win=${(st.winRate * 100).toFixed(2)}% BE=${(st.breakEven * 100).toFixed(2)}% WLB=${(st.wilsonLower * 100).toFixed(2)}% net=${st.meanNet >= 0 ? "+" : ""}${(st.meanNet * 100).toFixed(2)}c hold=${mh.toFixed(1)}h ann=${(ann >= 0 ? "+" : "") + (ann * 100).toFixed(0)}%`;
  };
  console.log(`  ${s.padEnd(10)} | Hist(Jun-Sep): ${fmt(sh, histObj.sampledMarkets)}`);
  console.log(`  ${"".padEnd(10)} | Recent(Oct-Dec): ${fmt(sr, recDs.markets)}`);
  console.log(`  ${"".padEnd(10)} | Combined:        ${fmt(sAll, [...histObj.sampledMarkets, ...recDs.markets])}`);
}
const stWxAll = summarizeCalibrationCell([...wxPooledHist, ...wxPooledRecent]);
if (stWxAll) {
  console.log(`  WEATHER 3-CITY COMBINED (Jun-Dec): ev=${stWxAll.clusters} n=${stWxAll.n} avgPx=${stWxAll.avgPrice.toFixed(4)} win=${(stWxAll.winRate * 100).toFixed(2)}% BE=${(stWxAll.breakEven * 100).toFixed(2)}% WLB=${(stWxAll.wilsonLower * 100).toFixed(2)}% net=${stWxAll.meanNet >= 0 ? "+" : ""}${(stWxAll.meanNet * 100).toFixed(2)}c (evSE ${(stWxAll.clusterSe * 100).toFixed(2)}c, t=${stWxAll.tStat.toFixed(2)})`);
}
