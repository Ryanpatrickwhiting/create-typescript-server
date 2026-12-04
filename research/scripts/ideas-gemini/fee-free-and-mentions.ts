/**
 * Study 4 (Original Ideas #3 & #6):
 *   Part A (Original Idea #6 — Mentions "Salience Bias"):
 *     Scans Kalshi's Mentions series (earnings calls, Fed pressers, political/executive speeches) for settled
 *     markets over the last 60 days, fetches batch hourly candlesticks (zero ex-post volume filtering!),
 *     and tests whether buying NO on salient buzzwords earns positive EV after fees, clustered by event (speech/call)
 *     and checked chronologically out-of-sample.
 *   Part B (Original Idea #3 — Fee-Free & Reduced-Fee Series Audit):
 *     Checks Kalshi's series catalog (GET /series) for fee_multiplier === 0 and fee_multiplier === 0.5,
 *     cross-references with open markets in kalshi.jsonl (volume, spreads, open interest, structural bounds),
 *     to see whether zero/half-fee series create tradable edges missed by standard 7%-fee screens.
 *
 * Strictly sequential Kalshi requests (<= 2 req/s, User-Agent: research-readonly/1.0).
 *
 * Run from research/:
 *   node --import tsx scripts/ideas-gemini/fee-free-and-mentions.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/mentions-and-fees.json
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { KALSHI_BASE } from "../../src/venues/kalshi.js";
import { kalshiUnitTakerFee, summarizeCalibrationCell, type CalibrationObs } from "../../src/ideas-gemini/stats.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const outFile = opt("out", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/mentions-and-fees.json");
const universeDir = opt("universe", "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe");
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
    if (!r.ok) throw new Error(`HTTP ${r.status} ${path.slice(0, 80)}: ${text.slice(0, 180)}`);
    return JSON.parse(text) as T;
  }
  throw new Error(`Kalshi retry exhausted: ${path}`);
}

interface StoredData {
  fetchedAt: string;
  mentionsSeriesSampled: string[];
  mentionsMarkets: {
    series: string;
    ticker: string;
    eventTicker: string;
    title: string;
    yesSub: string;
    result: "yes" | "no";
    openTs: number;
    closeTs: number;
    volume: number;
    feeMult: number;
    candles: [number, number, number][];
  }[];
  feeSummary: {
    totalSeries: number;
    byFeeType: Record<string, number>;
    byFeeMult: Record<string, number>;
    zeroFeeSeries: string[];
    halfFeeSeries: string[];
  };
}

let data: StoredData;

if (useCache && existsSync(outFile)) {
  data = JSON.parse(readFileSync(outFile, "utf8")) as StoredData;
  process.stderr.write(`[cache] loaded ${outFile}\n`);
} else {
  // 1. Fetch Mentions series list + full /series fee survey (single endpoint!)
  process.stderr.write("[fetch] GET /series (full catalog fee metadata & Mentions list)\n");
  const allSerResp = await kalshiGet<{ series?: Record<string, any>[] }>("/series");
  const allSeries = allSerResp.series ?? [];
  const byFeeType: Record<string, number> = {};
  const byFeeMult: Record<string, number> = {};
  const zeroFeeSeries: string[] = [];
  const halfFeeSeries: string[] = [];
  const mentionSeriesMeta = new Map<string, { ticker: string; feeMult: number; feeType: string; title: string }>();

  for (const s of allSeries) {
    const ft = String(s.fee_type ?? "unknown");
    const fm = Number(s.fee_multiplier ?? 1);
    byFeeType[ft] = (byFeeType[ft] ?? 0) + 1;
    byFeeMult[String(fm)] = (byFeeMult[String(fm)] ?? 0) + 1;
    if (fm === 0) zeroFeeSeries.push(String(s.ticker));
    else if (fm > 0 && fm < 1) halfFeeSeries.push(String(s.ticker));
    if (s.category === "Mentions" || /MENTION|SAY/i.test(String(s.ticker))) {
      mentionSeriesMeta.set(String(s.ticker), { ticker: String(s.ticker), feeMult: fm, feeType: ft, title: String(s.title ?? "") });
    }
  }
  process.stderr.write(`[series] total=${allSeries.length}, zeroFee=${zeroFeeSeries.length}, halfFee=${halfFeeSeries.length}, mentionSeries=${mentionSeriesMeta.size}\n`);

  // 2. Pick top 35 Mentions series that have open markets (by volume in kalshi.jsonl) OR prominent recurring mention series
  const mentionVol = new Map<string, number>();
  const rl = createInterface({ input: createReadStream(join(universeDir, "kalshi.jsonl")), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    if (ev.category === "Mentions" || /MENTION|SAY/i.test(ev.series_ticker || "")) {
      const v = (ev.markets || []).reduce((a: number, m: any) => a + (Number(m.volume_fp) || 0), 0);
      mentionVol.set(ev.series_ticker, (mentionVol.get(ev.series_ticker) ?? 0) + v);
    }
  }
  // Combine top open mention series + major recurring mention tickers (e.g. KXTRUMPSAY, KXFEDMENTION, KXEARNINGSMENTION*)
  const candidateMentionSeries = [
    ...[...mentionVol.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s),
    ...[...mentionSeriesMeta.keys()].filter((s) => /^KX(TRUMPSAY|FEDMENTION|POWELL|EARNINGSMENTION(NVDA|AAPL|TSLA|META|MSFT|AMZN|GOOG|NFLX|PLTR|COIN|JPM|WMT|DIS|AMD|INTC))/.test(s)),
  ];
  const uniqueMentionSeries = [...new Set(candidateMentionSeries)].slice(0, 35);

  const now = Math.floor(Date.now() / 1000);
  const minClose = now - 60 * 86400;
  const settledMentions: StoredData["mentionsMarkets"] = [];
  const sampledWithData: string[] = [];

  for (const s of uniqueMentionSeries) {
    try {
      const r = await kalshiGet<{ markets?: Record<string, any>[] }>(
        `/markets?series_ticker=${encodeURIComponent(s)}&status=settled&min_close_ts=${minClose}&max_close_ts=${now}&limit=500`,
      );
      const ms = (r.markets ?? []).filter((m) => m.result === "yes" || m.result === "no");
      if (!ms.length) continue;
      sampledWithData.push(s);
      const feeMult = mentionSeriesMeta.get(s)?.feeMult ?? 1;
      // Fetch batch hourly candlesticks for all settled binary markets of this series (grouped by event)
      const byEv = new Map<string, Record<string, any>[]>();
      for (const m of ms) {
        const arr = byEv.get(m.event_ticker) ?? [];
        arr.push(m);
        byEv.set(m.event_ticker, arr);
      }
      for (const [, evMkts] of byEv) {
        // Chunk up to 25 tickers per batch (last 72h before close)
        for (let i = 0; i < evMkts.length; i += 25) {
          const grp = evMkts.slice(i, i + 25);
          const endTs = Math.max(...grp.map((m) => Math.floor(Date.parse(m.close_time) / 1000)));
          const startTs = Math.max(
            Math.min(...grp.map((m) => Math.floor(Date.parse(m.open_time) / 1000))),
            endTs - 72 * 3600,
          );
          const tickers = grp.map((m) => m.ticker).join(",");
          const cMap = new Map<string, [number, number, number][]>();
          try {
            const cr = await kalshiGet<{ markets?: { market_ticker: string; candlesticks?: Record<string, any>[] }[] }>(
              `/markets/candlesticks?market_tickers=${encodeURIComponent(tickers)}&start_ts=${startTs}&end_ts=${endTs}&period_interval=60`,
            );
            for (const mk of cr.markets ?? []) {
              const arr: [number, number, number][] = [];
              for (const c of mk.candlesticks ?? []) {
                const bid = Number(c.yes_bid?.close_dollars);
                const ask = Number(c.yes_ask?.close_dollars);
                if (Number.isFinite(bid) && Number.isFinite(ask)) arr.push([Number(c.end_period_ts), bid, ask]);
              }
              cMap.set(mk.market_ticker, arr);
            }
          } catch (e) {
            process.stderr.write(`  [err] ${s} candles: ${(e as Error).message.slice(0, 90)}\n`);
          }
          for (const m of grp) {
            settledMentions.push({
              series: s,
              ticker: String(m.ticker),
              eventTicker: String(m.event_ticker),
              title: String(m.title ?? ""),
              yesSub: String(m.yes_sub_title ?? ""),
              result: m.result as "yes" | "no",
              openTs: Math.floor(Date.parse(m.open_time) / 1000),
              closeTs: Math.floor(Date.parse(m.close_time) / 1000),
              volume: Number(m.volume_fp ?? 0),
              feeMult,
              candles: cMap.get(m.ticker) ?? [],
            });
          }
        }
      }
    } catch (e) {
      process.stderr.write(`  [err] mention series ${s}: ${(e as Error).message.slice(0, 90)}\n`);
    }
  }

  data = {
    fetchedAt: new Date().toISOString(),
    mentionsSeriesSampled: sampledWithData,
    mentionsMarkets: settledMentions,
    feeSummary: {
      totalSeries: allSeries.length,
      byFeeType,
      byFeeMult,
      zeroFeeSeries,
      halfFeeSeries,
    },
  };
  writeFileSync(outFile, JSON.stringify(data));
  process.stderr.write(`[saved] ${outFile}: ${settledMentions.length} mention markets across ${sampledWithData.length} series (reqs=${reqCount})\n`);
}

// ---------- PART A ANALYSIS: MENTIONS SALIENCE BIAS ----------
console.log("\n======================================================================");
console.log("STUDY 4A (ORIGINAL IDEA #6): MENTIONS MARKETS SALIENCE BIAS (KALSHI)");
console.log("======================================================================");
const evSet = new Set(data.mentionsMarkets.map((m) => m.eventTicker));
const withCandles = data.mentionsMarkets.filter((m) => m.candles.length > 0);
const yesWins = data.mentionsMarkets.filter((m) => m.result === "yes").length;
console.log(
  `Series with settled data: ${data.mentionsSeriesSampled.length} | Markets: ${data.mentionsMarkets.length} (${withCandles.length} with candles) | ` +
  `Distinct events (calls/speeches): ${evSet.size} | Overall YES rate: ${((yesWins / Math.max(1, data.mentionsMarkets.length)) * 100).toFixed(1)}%`,
);

// Split events chronologically into early / late halves
const evCloseMap = new Map<string, number>();
for (const m of withCandles) evCloseMap.set(m.eventTicker, Math.max(evCloseMap.get(m.eventTicker) ?? 0, m.closeTs));
const sortedEvs = [...evCloseMap.values()].sort((a, b) => a - b);
const splitTs = sortedEvs[Math.floor(sortedEvs.length / 2)] ?? 0;

// Build observations for YES (buying at ask) and NO (buying at 1 - bid), spread <= 15c, 1-72h before close
const yesObs: (CalibrationObs & { half: "early" | "late" })[] = [];
const noObs: (CalibrationObs & { half: "early" | "late" })[] = [];
for (const m of withCandles) {
  const half: "early" | "late" = (evCloseMap.get(m.eventTicker) ?? m.closeTs) < splitTs ? "early" : "late";
  for (const [endTs, bid, ask] of m.candles) {
    const hrsLeft = (m.closeTs - endTs) / 3600;
    if (hrsLeft < 1 || hrsLeft > 72) continue;
    if (!(bid > 0 && ask < 1 && ask > bid && ask - bid <= 0.15)) continue;
    yesObs.push({ clusterId: m.eventTicker, marketId: m.ticker, price: ask, fee: kalshiUnitTakerFee(ask, m.feeMult), won: m.result === "yes", half });
    noObs.push({ clusterId: m.eventTicker, marketId: m.ticker, price: 1 - bid, fee: kalshiUnitTakerFee(1 - bid, m.feeMult), won: m.result === "no", half });
  }
}

console.log("\nPooled Mentions Calibration (YES taker vs NO taker, event-clustered SE & Wilson 95% LB):");
for (const [label, arr] of [["BUY YES (all bands)", yesObs], ["BUY NO  (all bands)", noObs]] as const) {
  const st = summarizeCalibrationCell(arr);
  const stE = summarizeCalibrationCell(arr.filter((o) => o.half === "early"));
  const stL = summarizeCalibrationCell(arr.filter((o) => o.half === "late"));
  if (!st) continue;
  console.log(
    `  ${label} | n=${String(st.n).padStart(5)} mkts=${String(st.markets).padStart(4)} ev=${String(st.clusters).padStart(3)} | ` +
    `avgPx=${st.avgPrice.toFixed(3)} win=${(st.winRate * 100).toFixed(2)}% BE=${(st.breakEven * 100).toFixed(2)}% WLB=${(st.wilsonLower * 100).toFixed(2)}% | ` +
    `net=${st.meanNet >= 0 ? "+" : ""}${(st.meanNet * 100).toFixed(2)}c (evSE ${(st.clusterSe * 100).toFixed(2)}c, t=${st.tStat.toFixed(2)}) | ` +
    `early=${stE ? (stE.meanNet * 100).toFixed(2) : "-"}c late=${stL ? (stL.meanNet * 100).toFixed(2) : "-"}c`,
  );
}

const MBANDS: [string, number, number][] = [
  ["0.05-0.25", 0.05, 0.25],
  ["0.25-0.50", 0.25, 0.50],
  ["0.50-0.75", 0.50, 0.75],
  ["0.75-0.95", 0.75, 0.95],
  ["0.95-0.99", 0.95, 0.995],
];
console.log("\nMentions BUY NO by NO-price band:");
console.log("NO Band   |    n  | mkts | ev | avgPx |  win%  |  BE%   |  WLB%  | net/ct (evSE)   |   t   | early   | late");
for (const [bn, lo, hi] of MBANDS) {
  const sub = noObs.filter((o) => o.price >= lo && o.price < hi);
  const st = summarizeCalibrationCell(sub);
  if (!st) continue;
  const stE = summarizeCalibrationCell(sub.filter((o) => o.half === "early"));
  const stL = summarizeCalibrationCell(sub.filter((o) => o.half === "late"));
  console.log(
    `${bn.padEnd(9)} | ${String(st.n).padStart(5)} | ${String(st.markets).padStart(4)} | ${String(st.clusters).padStart(2)} | ` +
    `${st.avgPrice.toFixed(3)} | ${(st.winRate * 100).toFixed(2).padStart(6)} | ${(st.breakEven * 100).toFixed(2).padStart(6)} | ${(st.wilsonLower * 100).toFixed(2).padStart(6)} | ` +
    `${(st.meanNet >= 0 ? "+" : "") + (st.meanNet * 100).toFixed(2)}c (${(st.clusterSe * 100).toFixed(2)}c)`.padEnd(15) + ` | ` +
    `${st.tStat.toFixed(2).padStart(5)} | ${stE ? ((stE.meanNet >= 0 ? "+" : "") + (stE.meanNet * 100).toFixed(2) + "c").padStart(7) : "    n/a"} | ` +
    `${stL ? ((stL.meanNet >= 0 ? "+" : "") + (stL.meanNet * 100).toFixed(2) + "c").padStart(7) : "    n/a"}`,
  );
}

// ---------- PART B ANALYSIS: FEE-FREE & REDUCED-FEE SERIES AUDIT ----------
console.log("\n======================================================================");
console.log("STUDY 4B (ORIGINAL IDEA #3): KALSHI FEE-FREE & REDUCED-FEE SERIES AUDIT");
console.log("======================================================================");
console.log(`Total Kalshi series in catalog: ${data.feeSummary.totalSeries}`);
console.log("By fee_type:", data.feeSummary.byFeeType);
console.log("By fee_multiplier:", data.feeSummary.byFeeMult);

const zeroSet = new Set(data.feeSummary.zeroFeeSeries);
const halfSet = new Set(data.feeSummary.halfFeeSeries);
const openZero: any[] = [];
const openHalf: any[] = [];

const rl2 = createInterface({ input: createReadStream(join(universeDir, "kalshi.jsonl")), crlfDelay: Infinity });
for await (const line of rl2) {
  if (!line) continue;
  const ev = JSON.parse(line);
  const st = ev.series_ticker;
  if (!zeroSet.has(st) && !halfSet.has(st)) continue;
  const vol24h = (ev.markets || []).reduce((a: number, m: any) => a + (Number(m.volume_24h_fp) || 0), 0);
  const vol = (ev.markets || []).reduce((a: number, m: any) => a + (Number(m.volume_fp) || 0), 0);
  const oi = (ev.markets || []).reduce((a: number, m: any) => a + (Number(m.open_interest_fp) || 0), 0);
  const spreads = (ev.markets || [])
    .map((m: any) => Number(m.yes_ask_dollars) - Number(m.yes_bid_dollars))
    .filter((x: number) => Number.isFinite(x) && x > 0 && x < 1);
  const medSpread = spreads.length ? spreads.sort((a: number, b: number) => a - b)[Math.floor(spreads.length / 2)] : NaN;
  const rec = { series: st, event: ev.event_ticker, cat: ev.category, title: ev.title, mkts: (ev.markets || []).length, vol24h, vol, oi, medSpread, me: ev.mutually_exclusive, markets: ev.markets };
  if (zeroSet.has(st)) openZero.push(rec);
  else openHalf.push(rec);
}

console.log(`\nOpen events in fee_multiplier=0 series: ${openZero.length} (of ${zeroSet.size} catalog series)`);
console.log(`Open events in fee_multiplier<1 series: ${openHalf.length} (of ${halfSet.size} catalog series)`);

console.log("\nTop 15 open ZERO-FEE events by 24h volume (and check mutually-exclusive YES/NO sums at 0% fee!):");
for (const e of openZero.sort((a, b) => b.vol24h - a.vol24h || b.vol - a.vol).slice(0, 15)) {
  const sumAsk = e.me ? e.markets.reduce((s: number, m: any) => s + (Number(m.yes_ask_dollars) || 1), 0) : NaN;
  const sumBid = e.me ? e.markets.reduce((s: number, m: any) => s + (Number(m.yes_bid_dollars) || 0), 0) : NaN;
  console.log(
    `  ${e.series.padEnd(24)} (${e.cat.slice(0, 10).padEnd(10)}) mkts=${String(e.mkts).padStart(3)} v24h=${Math.round(e.vol24h).toLocaleString().padStart(8)} ` +
    `vol=${Math.round(e.vol).toLocaleString().padStart(10)} medSpr=${Number.isFinite(e.medSpread) ? (e.medSpread * 100).toFixed(1) + "c" : "-"} ` +
    `${e.me ? `sumB/A=${sumBid.toFixed(3)}/${sumAsk.toFixed(3)}` : ""} | ${e.title.slice(0, 42)}`,
  );
}
// Check ALL mutually-exclusive zero-fee events for sumAsk < 1.00 or sumBid > 1.00!
const zeroMeHits = openZero.filter((e) => {
  if (!e.me || e.mkts < 2) return false;
  const sumAsk = e.markets.reduce((s: number, m: any) => s + (Number(m.yes_ask_dollars) || 1), 0);
  const sumBid = e.markets.reduce((s: number, m: any) => s + (Number(m.yes_bid_dollars) || 0), 0);
  return sumAsk < 0.999 || sumBid > 1.001;
});
console.log(`Zero-fee mutually-exclusive events with sumAsk<0.999 or sumBid>1.001: ${zeroMeHits.length}`);
for (const e of zeroMeHits.slice(0, 10)) {
  const sumAsk = e.markets.reduce((s: number, m: any) => s + (Number(m.yes_ask_dollars) || 1), 0);
  const sumBid = e.markets.reduce((s: number, m: any) => s + (Number(m.yes_bid_dollars) || 0), 0);
  console.log(`  HIT: ${e.event} (${e.series}) mkts=${e.mkts} sumBid=${sumBid.toFixed(4)} sumAsk=${sumAsk.toFixed(4)} | ${e.title}`);
}

console.log("\nTop 10 open REDUCED-FEE (0 < mult < 1) events by 24h volume:");
for (const e of openHalf.sort((a, b) => b.vol24h - a.vol24h || b.vol - a.vol).slice(0, 10)) {
  console.log(
    `  ${e.series.padEnd(24)} (${e.cat.slice(0, 10).padEnd(10)}) mkts=${String(e.mkts).padStart(3)} v24h=${Math.round(e.vol24h).toLocaleString().padStart(8)} ` +
    `vol=${Math.round(e.vol).toLocaleString().padStart(10)} medSpr=${Number.isFinite(e.medSpread) ? (e.medSpread * 100).toFixed(1) + "c" : "-"} | ${e.title.slice(0, 45)}`,
  );
}
