// Deep local survey of kalshi.jsonl and pmus.jsonl for:
// 1. Recurring high-volume Kalshi series by category (weather, financials, economics, sports, entertainment, commodities, mentions, crypto)
// 2. Polymarket US combos, feeCoefficients, marketTypes, and near-certain / live markets
// 3. Cross-event logical implication pairs on Kalshi (e.g., Winner -> Top 10, 1st TD -> Anytime TD, Game Winner <-> Spread, Oscar Win -> Oscar Nom)
// 4. Special price_level_structure markets on Kalshi
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const dir = "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe";
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };

async function runKalshi() {
  const rl = createInterface({ input: createReadStream(join(dir, "kalshi.jsonl")), crlfDelay: Infinity });
  const byCatSeries = new Map(); // cat -> Map(series -> stats)
  const specialTick = new Map(); // structure -> Map(series -> count)
  const eventsBySeries = new Map();

  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    const cat = ev.category || "(none)";
    const st = ev.series_ticker || "(none)";
    if (!byCatSeries.has(cat)) byCatSeries.set(cat, new Map());
    const sm = byCatSeries.get(cat);
    if (!sm.has(st)) sm.set(st, { series: st, events: 0, markets: 0, vol: 0, vol24h: 0, oi: 0, sampleTitle: ev.title, sampleTicker: ev.markets?.[0]?.ticker || "" });
    const s = sm.get(st);
    s.events++;
    for (const m of ev.markets || []) {
      s.markets++;
      s.vol += num(m.volume_fp) || 0;
      s.vol24h += num(m.volume_24h_fp) || 0;
      s.oi += num(m.open_interest_fp) || 0;
      if (m.price_level_structure && m.price_level_structure !== "linear_cent") {
        if (!specialTick.has(m.price_level_structure)) specialTick.set(m.price_level_structure, new Map());
        const m2 = specialTick.get(m.price_level_structure);
        m2.set(st, (m2.get(st) || 0) + 1);
      }
    }
    if (["KXNFLGAME", "KXNFLSPREAD", "KXNFLTD", "KXNFLFIRSTTD", "KXNBAGAME", "KXNBASPREAD", "KXPGATOUR", "KXPGATOP10", "KXPGATOP5", "KXPGATOP20", "KXOSCARPIC", "KXOSCARNOMPIC"].includes(st)) {
      if (!eventsBySeries.has(st)) eventsBySeries.set(st, []);
      eventsBySeries.get(st).push(ev);
    }
  }

  const targetCats = ["Climate and Weather", "Financials", "Economics", "Commodities", "Entertainment", "Mentions", "Sports", "Crypto", "Politics", "Science and Technology"];
  for (const cat of targetCats) {
    const sm = byCatSeries.get(cat);
    if (!sm) continue;
    console.log(`\n=== Kalshi Category: ${cat} (${sm.size} series) ===`);
    const top = [...sm.values()].sort((a, b) => b.vol24h - a.vol24h || b.vol - a.vol).slice(0, 12);
    for (const s of top) {
      console.log(`  ${s.series.padEnd(26)} ev=${String(s.events).padStart(4)} mkt=${String(s.markets).padStart(4)} v24h=${Math.round(s.vol24h).toLocaleString().padStart(10)} vol=${Math.round(s.vol).toLocaleString().padStart(12)} | ${s.sampleTitle.slice(0, 52)}`);
    }
  }

  console.log("\n=== Special price_level_structure series ===");
  for (const [struct, sm] of specialTick.entries()) {
    const top = [...sm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    console.log(`  ${struct}: ${sm.size} series, top:`, top);
  }

  console.log("\n=== Sample cross-event structural families count ===");
  for (const [st, evs] of eventsBySeries.entries()) {
    console.log(`  ${st}: ${evs.length} events, ${evs.reduce((a, e) => a + (e.markets?.length || 0), 0)} markets`);
  }
}

async function runPmus() {
  const rl = createInterface({ input: createReadStream(join(dir, "pmus.jsonl")), crlfDelay: Infinity });
  let withCombos = 0, comboTotal = 0, comboEnabledMkts = 0;
  const feeCoefs = new Map();
  const marketTypes = new Map();
  const sportsTypes = new Map();
  const sampleCombos = [];
  const nearCertain = [];
  const pastEnd = [];
  let totalMkts = 0;
  let quotedMkts = 0;

  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    if (Array.isArray(ev.combos) && ev.combos.length > 0) {
      withCombos++;
      comboTotal += ev.combos.length;
      if (sampleCombos.length < 5) sampleCombos.push({ event: ev.slug, title: ev.title, combos: ev.combos.slice(0, 3) });
    }
    const refTs = ev.fetchedAt || Date.now();
    for (const m of ev.markets || []) {
      totalMkts++;
      if (m.comboEnabled) comboEnabledMkts++;
      const fc = String(m.feeCoefficient ?? "null");
      feeCoefs.set(fc, (feeCoefs.get(fc) || 0) + 1);
      const mt = String(m.marketType ?? "null");
      marketTypes.set(mt, (marketTypes.get(mt) || 0) + 1);
      if (m.sportsMarketType) sportsTypes.set(m.sportsMarketType, (sportsTypes.get(m.sportsMarketType) || 0) + 1);

      const bid = num(m.bestBidQuote?.px?.value ?? m.bestBidQuote?.price ?? m.bestBidQuote);
      const ask = num(m.bestAskQuote?.px?.value ?? m.bestAskQuote?.price ?? m.bestAskQuote);
      if (Number.isFinite(bid) || Number.isFinite(ask)) quotedMkts++;
      if (m.endDate) {
        const endMs = Date.parse(m.endDate);
        if (Number.isFinite(endMs) && endMs < refTs) {
          pastEnd.push({ slug: m.slug, q: m.question || m.title, end: m.endDate, status: m.status, ep3: m.ep3Status, bid: m.bestBidQuote, ask: m.bestAskQuote });
        }
      }
      if (sampleCombos.length === 0 && m.bestBidQuote && nearCertain.length < 3) {
        nearCertain.push({ slug: m.slug, bid: m.bestBidQuote, ask: m.bestAskQuote, fc: m.feeCoefficient, sides: m.marketSides?.length });
      }
    }
  }
  console.log("\n=== POLYMARKET US DEEP SURVEY ===");
  console.log(`Total markets: ${totalMkts}, with quotes: ${quotedMkts}, comboEnabled: ${comboEnabledMkts}`);
  console.log(`Events with ev.combos: ${withCombos}, total ev.combos entries: ${comboTotal}`);
  console.log("feeCoefficients:", [...feeCoefs.entries()]);
  console.log("marketTypes:", [...marketTypes.entries()]);
  console.log("sportsMarketTypes:", [...sportsTypes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15));
  console.log("Past endDate markets:", pastEnd.length, pastEnd.slice(0, 5));
  console.log("Sample combos:", JSON.stringify(sampleCombos, null, 2).slice(0, 1500));
  if (nearCertain.length) console.log("Sample quote shapes:", JSON.stringify(nearCertain.slice(0, 2)));
}

await runKalshi();
await runPmus();
