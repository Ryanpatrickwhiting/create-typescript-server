// Local universe screen for 3-way soccer games (Home / Draw / Away) between Kalshi and Polymarket US.
// structural-scan.mjs explicitly excluded 3-way (draw) events when screening game winners.
// Reads local kalshi.jsonl and pmus.jsonl only (zero network calls). Any hits must be verified on fresh live books.
//
//   node scripts/ideas-gemini/pmus-soccer-screen.mjs [--dir C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe]
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const dir = arg("dir", "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe");
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
const kalshiFee = (p) => 0.07 * p * (1 - p);
const pmusFeeApi = (p) => 0.0695 * p * (1 - p);
const pmusFeeRebate = (p) => 0.0695 * 0.3 * p * (1 - p);

const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/\b(fc|cf|sc|ac|afc|club|de|la|el|the|united|city|real|sporting|atletico|atlético)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const tokens = (s) => new Set(norm(s).split(/\s+/).filter((t) => t.length >= 3));
const jaccard = (a, b) => {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
};

// 1. Load Kalshi 3-way game events (mutually_exclusive, exactly 3 markets, one is Tie/Draw)
const kalshiSoccer = [];
{
  const rl = createInterface({ input: createReadStream(join(dir, "kalshi.jsonl")), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    if (ev.category !== "Sports" || !ev.mutually_exclusive) continue;
    // Full-time regulation 3-way markets only (exclude 1st Half / 2nd Half series like KXEPL1H, KXEPL2H, KXSAUDIPL1H)
    if (/(1H|2H|HALF|Q1|Q2|Q3|Q4|P1|P2|P3)$/i.test(ev.series_ticker || "")) continue;
    const ms = ev.markets || [];
    if (ms.length !== 3) continue;
    if (ms.some((m) => /\b(1st half|2nd half|first half|second half)\b/i.test(m.yes_sub_title || m.title || ""))) continue;
    const hasDraw = ms.some((m) => /\b(tie|draw)\b/i.test(m.yes_sub_title || m.title || "") || m.ticker.endsWith("-TIE"));
    if (!hasDraw) continue;
    const closeMs = Math.min(...ms.map((m) => Date.parse(m.expected_expiration_time || m.close_time || "")).filter(Number.isFinite));
    kalshiSoccer.push({
      event_ticker: ev.event_ticker,
      series: ev.series_ticker,
      title: ev.title,
      closeMs,
      titleTokens: tokens(ev.title),
      markets: ms.map((m) => ({
        ticker: m.ticker,
        sub: m.yes_sub_title || m.title,
        isDraw: /\b(tie|draw)\b/i.test(m.yes_sub_title || "") || m.ticker.endsWith("-TIE"),
        bid: num(m.yes_bid_dollars),
        ask: num(m.yes_ask_dollars),
        bidSz: num(m.yes_bid_size_fp) || 0,
        askSz: num(m.yes_ask_size_fp) || 0,
        vol: num(m.volume_fp) || 0,
      })),
    });
  }
}

// 2. Load Polymarket US 3-way soccer events (sportsMarketType === 'soccer_team_full_time_winner' or drawable_outcome)
const pmusSoccer = [];
{
  const rl = createInterface({ input: createReadStream(join(dir, "pmus.jsonl")), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    const ms = (ev.markets || []).filter(
      (m) => m.sportsMarketType === "soccer_team_full_time_winner" || m.marketType === "drawable_outcome",
    );
    if (ms.length !== 3) continue;
    const endMs = Date.parse(ev.endDate || ev.startTime || "");
    pmusSoccer.push({
      slug: ev.slug,
      title: ev.title,
      endMs,
      startMs: Date.parse(ev.startTime || ""),
      titleTokens: tokens(ev.title),
      markets: ms.map((m) => ({
        slug: m.slug,
        question: m.question || m.title,
        titleShort: m.titleShort || m.subtitle || m.question || "",
        isDraw: /\b(draw|tie)\b/i.test(m.question || m.title || m.slug || ""),
        bid: num(m.bestBidQuote?.value),
        ask: num(m.bestAskQuote?.value),
      })),
    });
  }
}

console.log(`Kalshi 3-way soccer events: ${kalshiSoccer.length}`);
console.log(`Polymarket US 3-way soccer events: ${pmusSoccer.length}`);
if (pmusSoccer.length) {
  console.log("Sample PMUS 3-way event:", JSON.stringify(pmusSoccer[0], null, 2).slice(0, 700));
}

// Match fixtures by title token overlap + close/start date within 48h
let matchedEvents = 0;
let matchedLegs = 0;
const hits = [];

for (const ke of kalshiSoccer) {
  let best = null;
  let bestScore = 0;
  for (const pe of pmusSoccer) {
    if (Number.isFinite(ke.closeMs) && Number.isFinite(pe.startMs) && Math.abs(ke.closeMs - pe.startMs) > 48 * 3600_000) continue;
    const j = jaccard(ke.titleTokens, pe.titleTokens);
    if (j > bestScore) { bestScore = j; best = pe; }
  }
  if (!best || bestScore < 0.45) continue;
  matchedEvents++;

  // Match the 3 legs: Draw <-> Draw, and each team by token similarity
  const kDraw = ke.markets.find((m) => m.isDraw);
  const pDraw = best.markets.find((m) => m.isDraw);
  const pairs = [];
  if (kDraw && pDraw) pairs.push([kDraw, pDraw]);

  const kTeams = ke.markets.filter((m) => !m.isDraw);
  const pTeams = best.markets.filter((m) => !m.isDraw);
  if (kTeams.length === 2 && pTeams.length === 2) {
    // Compare against the team named FIRST in PMUS question ("Will <Team> win against ...") or titleShort / slug suffix
    const pmTeamName = (pm) => {
      const m = /^Will\s+(.+?)\s+win\b/i.exec(pm.question || "");
      return m ? m[1] : (pm.titleShort || pm.question || "");
    };
    const s00 = jaccard(tokens(kTeams[0].sub), tokens(pmTeamName(pTeams[0]))) + jaccard(tokens(kTeams[1].sub), tokens(pmTeamName(pTeams[1])));
    const s01 = jaccard(tokens(kTeams[0].sub), tokens(pmTeamName(pTeams[1]))) + jaccard(tokens(kTeams[1].sub), tokens(pmTeamName(pTeams[0])));
    if (Math.max(s00, s01) > 0.25) {
      if (s00 >= s01) { pairs.push([kTeams[0], pTeams[0]], [kTeams[1], pTeams[1]]); }
      else { pairs.push([kTeams[0], pTeams[1]], [kTeams[1], pTeams[0]]); }
    }
  }

  // Also check 3-way cross-venue YES Dutch book: buy cheapest YES across Kalshi & PMUS for all 3 exhaustive outcomes
  if (pairs.length === 3 && pairs.every(([km, pm]) => km.ask > 0 && km.ask < 1 && pm.ask > 0 && pm.ask < 1)) {
    const sumCheapestAsk = pairs.reduce((s, [km, pm]) => s + Math.min(km.ask, pm.ask), 0);
    if (sumCheapestAsk < 0.995) {
      console.log(`  [3-WAY BASKET] ${ke.title} <-> ${best.title}: sumCheapestAsk=${sumCheapestAsk.toFixed(4)}`);
    }
  }

  for (const [km, pm] of pairs) {
    if (!(km.bid > 0 && km.ask < 1 && pm.bid > 0 && pm.ask < 1)) continue;
    matchedLegs++;
    // Dir 1: Buy Kalshi YES (km.ask) + Buy PMUS NO (1 - pm.bid) -> gross = pm.bid - km.ask
    // Dir 2: Buy Kalshi NO (1 - km.bid) + Buy PMUS YES (pm.ask) -> gross = km.bid - pm.ask
    for (const [dirName, kPx, pPx, gross] of [
      ["K_YES+P_NO", km.ask, 1 - pm.bid, pm.bid - km.ask],
      ["K_NO+P_YES", 1 - km.bid, pm.ask, km.bid - pm.ask],
    ]) {
      const netApi = gross - kalshiFee(kPx) - pmusFeeApi(pPx);
      const netReb = gross - kalshiFee(kPx) - pmusFeeRebate(pPx);
      if (gross > 0.005) {
        hits.push({
          event: `${ke.title} <-> ${best.title}`,
          kTicker: km.ticker,
          kSub: km.sub,
          pSlug: pm.slug,
          pQ: pm.question,
          dir: dirName,
          kBid: km.bid, kAsk: km.ask, kBidSz: km.bidSz, kAskSz: km.askSz,
          pBid: pm.bid, pAsk: pm.ask,
          gross, netApi, netReb,
          startIso: Number.isFinite(best.startMs) ? new Date(best.startMs).toISOString() : "?",
        });
      }
    }
  }
}

console.log(`Matched 3-way soccer events: ${matchedEvents}, quoted leg pairs: ${matchedLegs}`);
console.log(`Gross > 0.5c hits: ${hits.length}, Net(api) > 0: ${hits.filter(h => h.netApi > 0).length}, Net(rebate) > 0: ${hits.filter(h => h.netReb > 0).length}`);
for (const h of hits.sort((a, b) => b.netApi - a.netApi).slice(0, 20)) {
  console.log(
    `  ${h.dir.padEnd(10)} | K=${h.kTicker} (${h.kBid.toFixed(2)}/${h.kAsk.toFixed(2)}) vs P=${h.pSlug} (${h.pBid.toFixed(3)}/${h.pAsk.toFixed(3)}) | ` +
    `gross=${(h.gross*100).toFixed(2)}c netApi=${(h.netApi*100).toFixed(2)}c netReb=${(h.netReb*100).toFixed(2)}c | start=${h.startIso} | ${h.kSub} vs ${h.pQ}`
  );
}
