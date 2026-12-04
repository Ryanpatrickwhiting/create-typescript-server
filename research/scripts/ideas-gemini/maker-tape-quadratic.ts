/**
 * Study 5 (Original Idea #7): Aggregate Passive (Zero-Maker-Fee) Side Realized P&L across Non-Crypto Kalshi Series
 *
 * Uses Kalshi's public trade tape (GET /markets/trades?ticker=T, which reports taker_side, yes_price_dollars, count_fp)
 * on complete, chronologically most-recent settled events across 5 diverse `fee_type = "quadratic"` (0% maker fee) series:
 *   1. KXHIGHNY   (Daily NYC weather high — 5 complete days, 30 markets)
 *   2. KXAAAGASD  (Daily US gas price — 3 complete days, ~45 markets)
 *   3. KXITFMATCH (ITF tennis matches — 15 complete matches, 30 markets; zero maker fee!)
 *   4. KXRT       (Rotten Tomatoes — 2 complete movies, ~25 markets)
 *   5. Mentions   (3 complete settled earnings/speech mention events from mentions-and-fees.json)
 *
 * Decomposes every traded contract into:
 *   - Taker gross P&L (settlement minus taker entry price)
 *   - Exchange taker fee (0.07 * p * (1 - p), fee_multiplier = 1)
 *   - Taker net P&L (gross - fee)
 *   - Passive maker net P&L (= -taker gross, since maker fee = 0 on `quadratic` series!)
 * Also breaks down passive maker P&L by taker-price band to see whether passive makers harvest the
 * longshot bias (selling 0.01-0.25) or earn spread across the board.
 *
 * Strictly sequential Kalshi requests (<= 2 req/s, User-Agent: research-readonly/1.0).
 *
 * Run from research/:
 *   node --import tsx scripts/ideas-gemini/maker-tape-quadratic.ts --out C:/Users/Ryanp/Projects/research-ideas-data/gemini/maker-tape.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { KALSHI_BASE } from "../../src/venues/kalshi.js";
import { kalshiUnitTakerFee } from "../../src/ideas-gemini/stats.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const outFile = opt("out", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/maker-tape.json");
const calDir = opt("cal-dir", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/calibration");
const mentionsFile = opt("mentions", "C:/Users/Ryanp/Projects/research-ideas-data/gemini/mentions-and-fees.json");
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

interface TradeSummary {
  series: string;
  eventTicker: string;
  ticker: string;
  result: "yes" | "no";
  tradesCount: number;
  truncated: boolean;
  contracts: number;
  takerGrossUsd: number;
  takerFeeUsd: number;
  makerNetUsd: number; // = -takerGrossUsd (0% maker fee on quadratic series)
  /** Per taker-price band: [contracts, makerNetUsd, takerFeeUsd] */
  byBand: Record<string, [number, number, number]>;
}

const TBANDS: [string, number, number][] = [
  ["0.01-0.15", 0.0001, 0.15],
  ["0.15-0.35", 0.15,   0.35],
  ["0.35-0.65", 0.35,   0.65],
  ["0.65-0.85", 0.65,   0.85],
  ["0.85-0.99", 0.85,   0.9999],
];

interface StoredMakerTape {
  fetchedAt: string;
  markets: TradeSummary[];
}

let data: StoredMakerTape;

if (useCache && existsSync(outFile)) {
  data = JSON.parse(readFileSync(outFile, "utf8")) as StoredMakerTape;
} else {
  // Select the most recent COMPLETE settled events from each cached quadratic (zero-maker-fee) series
  const targets: { series: string; eventTicker: string; ticker: string; result: "yes" | "no" }[] = [];

  const pickRecentEvents = (series: string, maxEvs: number, maxMkts: number) => {
    const f = join(calDir, `${series}.json`);
    if (!existsSync(f)) return;
    const ds = JSON.parse(readFileSync(f, "utf8"));
    const byEv = new Map<string, any[]>();
    for (const m of ds.markets) {
      const a = byEv.get(m.eventTicker) ?? [];
      a.push(m);
      byEv.set(m.eventTicker, a);
    }
    const evs = [...byEv.entries()].sort((a, b) => b[1][0].closeTs - a[1][0].closeTs);
    let added = 0;
    let evCnt = 0;
    for (const [evTicker, ms] of evs) {
      if (evCnt >= maxEvs || added + ms.length > maxMkts) break;
      for (const m of ms) targets.push({ series, eventTicker: evTicker, ticker: m.ticker, result: m.result });
      added += ms.length;
      evCnt++;
    }
  };

  pickRecentEvents("KXHIGHNY", 5, 30);
  pickRecentEvents("KXAAAGASD", 2, 36);
  pickRecentEvents("KXITFMATCH", 15, 30);
  pickRecentEvents("KXRT", 2, 35);

  if (existsSync(mentionsFile)) {
    const md = JSON.parse(readFileSync(mentionsFile, "utf8"));
    const byEv = new Map<string, any[]>();
    for (const m of md.mentionsMarkets ?? []) {
      const a = byEv.get(m.eventTicker) ?? [];
      a.push(m);
      byEv.set(m.eventTicker, a);
    }
    const evs = [...byEv.entries()].sort((a, b) => b[1][0].closeTs - a[1][0].closeTs).slice(0, 2);
    for (const [evTicker, ms] of evs) {
      for (const m of ms) targets.push({ series: "MENTIONS", eventTicker: evTicker, ticker: m.ticker, result: m.result });
    }
  }

  process.stderr.write(`[maker-tape] fetching trades for ${targets.length} markets across 5 zero-maker-fee series\n`);
  const results: TradeSummary[] = [];

  for (const t of targets) {
    let cursor = "";
    let tradesCount = 0;
    let truncated = false;
    let contracts = 0;
    let takerGrossUsd = 0;
    let takerFeeUsd = 0;
    const byBand: Record<string, [number, number, number]> = {};
    for (const [bn] of TBANDS) byBand[bn] = [0, 0, 0];

    // Fetch up to 4 pages (4,000 trades) per market to keep total requests polite (~160 reqs total)
    for (let page = 0; page < 4; page++) {
      try {
        const r = await kalshiGet<{ trades?: Record<string, any>[]; cursor?: string }>(
          `/markets/trades?ticker=${encodeURIComponent(t.ticker)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        );
        const trs = r.trades ?? [];
        for (const tr of trs) {
          const yp = Number(tr.yes_price_dollars);
          const cnt = Number(tr.count_fp ?? tr.count ?? 0);
          const tSide = String(tr.taker_side || "").toLowerCase();
          if (!(Number.isFinite(yp) && Number.isFinite(cnt) && cnt > 0 && (tSide === "yes" || tSide === "no"))) continue;
          tradesCount++;
          const takerPx = tSide === "yes" ? yp : 1 - yp;
          const takerWon = (tSide === "yes" && t.result === "yes") || (tSide === "no" && t.result === "no");
          const gross = cnt * ((takerWon ? 1 : 0) - takerPx);
          const fee = cnt * kalshiUnitTakerFee(takerPx, 1);
          contracts += cnt;
          takerGrossUsd += gross;
          takerFeeUsd += fee;

          const bObj = TBANDS.find(([, lo, hi]) => takerPx >= lo && takerPx < hi);
          if (bObj) {
            byBand[bObj[0]][0] += cnt;
            byBand[bObj[0]][1] += -gross; // maker net = -taker gross
            byBand[bObj[0]][2] += fee;
          }
        }
        cursor = r.cursor ?? "";
        if (!cursor || trs.length < 1000) break;
        if (page === 3 && cursor) truncated = true;
      } catch (e) {
        process.stderr.write(`  [err] ${t.ticker}: ${(e as Error).message.slice(0, 90)}\n`);
        break;
      }
    }

    results.push({
      series: t.series,
      eventTicker: t.eventTicker,
      ticker: t.ticker,
      result: t.result,
      tradesCount,
      truncated,
      contracts,
      takerGrossUsd,
      takerFeeUsd,
      makerNetUsd: -takerGrossUsd,
      byBand,
    });
  }

  data = { fetchedAt: new Date().toISOString(), markets: results };
  writeFileSync(outFile, JSON.stringify(data, null, 2));
  process.stderr.write(`[saved] ${outFile} (${reqCount} API requests)\n`);
}

// ---------- ANALYSIS ----------
console.log("\n======================================================================");
console.log("STUDY 5 (ORIGINAL IDEA #7): ZERO-MAKER-FEE PASSIVE SIDE REALIZED P&L");
console.log("======================================================================");
const bySeries = new Map<string, TradeSummary[]>();
for (const m of data.markets) {
  const a = bySeries.get(m.series) ?? [];
  a.push(m);
  bySeries.set(m.series, a);
}

console.log("\nSeries     | Ev | Mkts | Trunc | Trades |  Contracts | TakerFee($) | MakerNet($) | Maker c/ct | Maker $/Ev | TakerNet c/ct");
let totCt = 0, totFee = 0, totMaker = 0, totEv = 0;
const pooledBands: Record<string, [number, number, number]> = {};
for (const [bn] of TBANDS) pooledBands[bn] = [0, 0, 0];

for (const [ser, ms] of bySeries.entries()) {
  const evs = new Set(ms.map((m) => m.eventTicker)).size;
  const trunc = ms.filter((m) => m.truncated).length;
  const tr = ms.reduce((s, m) => s + m.tradesCount, 0);
  const ct = ms.reduce((s, m) => s + m.contracts, 0);
  const fee = ms.reduce((s, m) => s + m.takerFeeUsd, 0);
  const maker = ms.reduce((s, m) => s + m.makerNetUsd, 0);
  const takerNet = -maker - fee;
  totCt += ct; totFee += fee; totMaker += maker; totEv += evs;
  for (const m of ms) {
    for (const [bn] of TBANDS) {
      pooledBands[bn][0] += m.byBand[bn]?.[0] ?? 0;
      pooledBands[bn][1] += m.byBand[bn]?.[1] ?? 0;
      pooledBands[bn][2] += m.byBand[bn]?.[2] ?? 0;
    }
  }
  console.log(
    `${ser.padEnd(10)} | ${String(evs).padStart(2)} | ${String(ms.length).padStart(4)} | ${String(trunc).padStart(5)} | ` +
    `${String(tr).padStart(6)} | ${Math.round(ct).toLocaleString().padStart(10)} | ${fee.toFixed(0).padStart(11)} | ` +
    `${(maker >= 0 ? "+" : "") + maker.toFixed(0)}`.padStart(11) + ` | ` +
    `${ct > 0 ? ((maker / ct) * 100 >= 0 ? "+" : "") + ((maker / ct) * 100).toFixed(2) + "c" : "-"}`.padStart(10) + ` | ` +
    `${evs > 0 ? "$" + (maker / evs).toFixed(0) : "-"}`.padStart(10) + ` | ` +
    `${ct > 0 ? ((takerNet / ct) * 100).toFixed(2) + "c" : "-"}`.padStart(13),
  );
}
console.log(
  `${"ALL POOLED".padEnd(10)} | ${String(totEv).padStart(2)} | ${String(data.markets.length).padStart(4)} |       |        | ` +
  `${Math.round(totCt).toLocaleString().padStart(10)} | ${totFee.toFixed(0).padStart(11)} | ` +
  `${(totMaker >= 0 ? "+" : "") + totMaker.toFixed(0)}`.padStart(11) + ` | ` +
  `${totCt > 0 ? ((totMaker / totCt) * 100 >= 0 ? "+" : "") + ((totMaker / totCt) * 100).toFixed(2) + "c" : "-"}`.padStart(10) + ` | ` +
  `${totEv > 0 ? "$" + (totMaker / totEv).toFixed(0) : "-"}`.padStart(10) + ` | ` +
  `${totCt > 0 ? (((-totMaker - totFee) / totCt) * 100).toFixed(2) + "c" : "-"}`.padStart(13),
);

console.log("\nPassive Maker Realized P&L by TAKER Entry-Price Band (all 5 series pooled):");
console.log("Taker Price Band |  Contracts | MakerNet($) | Maker c/ct | TakerFee c/ct | TakerNet c/ct");
for (const [bn] of TBANDS) {
  const [ct, maker, fee] = pooledBands[bn];
  const mC = ct > 0 ? (maker / ct) * 100 : 0;
  const fC = ct > 0 ? (fee / ct) * 100 : 0;
  const tC = -mC - fC;
  console.log(
    `${bn.padEnd(16)} | ${Math.round(ct).toLocaleString().padStart(10)} | ${((maker >= 0 ? "+" : "") + maker.toFixed(0)).padStart(11)} | ` +
    `${((mC >= 0 ? "+" : "") + mC.toFixed(2) + "c").padStart(10)} | ${(fC.toFixed(2) + "c").padStart(13)} | ${(tC.toFixed(2) + "c").padStart(13)}`,
  );
}

// Per-event win rate for passive maker (how many events did aggregate makers end up profitable?)
const byEvAll = new Map<string, { series: string; maker: number; ct: number }>();
for (const m of data.markets) {
  const cur = byEvAll.get(m.eventTicker) ?? { series: m.series, maker: 0, ct: 0 };
  cur.maker += m.makerNetUsd;
  cur.ct += m.contracts;
  byEvAll.set(m.eventTicker, cur);
}
const activeEvs = [...byEvAll.values()].filter((e) => e.ct > 0);
const makerWinEvs = activeEvs.filter((e) => e.maker > 0).length;
console.log(`\nEvent-level consistency: Aggregate passive makers finished positive in ${makerWinEvs} / ${activeEvs.length} events (${((makerWinEvs / Math.max(1, activeEvs.length)) * 100).toFixed(1)}%).`);
