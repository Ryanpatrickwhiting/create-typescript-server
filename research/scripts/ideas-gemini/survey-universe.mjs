// Survey the local universe snapshot (Kalshi & Polymarket US) to identify recurring series,
// combination/parlay products, near-certain carry candidates, potentially decided markets,
// wide spreads, and structural categories. Read-only, no network calls.
//
//   node scripts/ideas-gemini/survey-universe.mjs [--dir C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe]
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const dir = arg("dir", "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe");

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

async function surveyKalshi() {
  const file = join(dir, "kalshi.jsonl");
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  const seriesStats = new Map();
  const categories = new Map();
  let totalEvents = 0, totalMarkets = 0;
  let mveEvents = 0, mveMarkets = 0;
  const mveSeries = new Map();
  const nearCertain = []; // ask in [0.93, 0.99] or NO ask in [0.93, 0.99]
  const pastExpected = [];
  const priceLevelStructures = new Map();
  let fractionalCount = 0;
  let fetchedMax = 0;

  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    totalEvents++;
    if (ev.fetchedAt > fetchedMax) fetchedMax = ev.fetchedAt;
    const cat = ev.category || "(none)";
    categories.set(cat, (categories.get(cat) || 0) + 1);

    const st = ev.series_ticker || "(none)";
    if (!seriesStats.has(st)) {
      seriesStats.set(st, {
        series: st,
        category: cat,
        sampleTitle: ev.title,
        events: 0,
        markets: 0,
        vol: 0,
        vol24h: 0,
        oi: 0,
        mve: 0,
        canCloseEarly: 0,
      });
    }
    const ss = seriesStats.get(st);
    ss.events++;

    let evHasMve = false;
    for (const m of ev.markets || []) {
      totalMarkets++;
      ss.markets++;
      const v = num(m.volume_fp) || 0;
      const v24 = num(m.volume_24h_fp) || 0;
      const oi = num(m.open_interest_fp) || 0;
      ss.vol += v;
      ss.vol24h += v24;
      ss.oi += oi;
      if (m.can_close_early) ss.canCloseEarly++;
      if (m.fractional_trading_enabled) fractionalCount++;
      if (m.price_level_structure) {
        priceLevelStructures.set(m.price_level_structure, (priceLevelStructures.get(m.price_level_structure) || 0) + 1);
      }
      if (m.mve_collection_ticker) {
        evHasMve = true;
        mveMarkets++;
        ss.mve++;
        const mc = m.mve_collection_ticker;
        mveSeries.set(mc, (mveSeries.get(mc) || 0) + 1);
      }

      const yBid = num(m.yes_bid_dollars);
      const yAsk = num(m.yes_ask_dollars);
      const yBidSz = num(m.yes_bid_size_fp) || 0;
      const yAskSz = num(m.yes_ask_size_fp) || 0;
      const closeMs = m.close_time ? Date.parse(m.close_time) : NaN;
      const expMs = m.expected_expiration_time ? Date.parse(m.expected_expiration_time) : NaN;
      const refTs = ev.fetchedAt || Date.now();

      // Check near-certain YES or NO with real size & short horizon (<= 30 days)
      const horizonMs = Number.isFinite(expMs) ? expMs - refTs : (Number.isFinite(closeMs) ? closeMs - refTs : NaN);
      const horizonDays = horizonMs / 86400_000;

      if (Number.isFinite(expMs) && expMs < refTs && ((yAsk > 0 && yAsk <= 0.99) || (yBid >= 0.01 && yBid < 1))) {
        pastExpected.push({
          ticker: m.ticker, series: st, title: m.title, yesSub: m.yes_sub_title,
          yBid, yAsk, yBidSz, yAskSz, exp: m.expected_expiration_time, close: m.close_time, vol: v, vol24h: v24
        });
      }

      if (Number.isFinite(horizonDays) && horizonDays > -1 && horizonDays <= 35) {
        // YES ask in [0.92, 0.99]
        if (yAsk >= 0.92 && yAsk <= 0.99 && yAskSz >= 100 && yBid >= 0.85) {
          nearCertain.push({
            side: "YES", ticker: m.ticker, series: st, cat, title: m.title, sub: m.yes_sub_title,
            ask: yAsk, bid: yBid, sz: yAskSz, hDays: horizonDays, vol: v, vol24h: v24, oi, exp: m.expected_expiration_time, close: m.close_time, canCloseEarly: !!m.can_close_early
          });
        }
        // NO ask = 1 - yBid in [0.92, 0.99] => yBid in [0.01, 0.08]
        const nAsk = Number.isFinite(num(m.no_ask_dollars)) ? num(m.no_ask_dollars) : (1 - yBid);
        const nBid = Number.isFinite(num(m.no_bid_dollars)) ? num(m.no_bid_dollars) : (1 - yAsk);
        if (nAsk >= 0.92 && nAsk <= 0.99 && yBidSz >= 100 && nBid >= 0.85) {
          nearCertain.push({
            side: "NO", ticker: m.ticker, series: st, cat, title: m.title, sub: m.yes_sub_title,
            ask: nAsk, bid: nBid, sz: yBidSz, hDays: horizonDays, vol: v, vol24h: v24, oi, exp: m.expected_expiration_time, close: m.close_time, canCloseEarly: !!m.can_close_early
          });
        }
      }
    }
    if (evHasMve) mveEvents++;
  }

  console.log(`=== KALSHI UNIVERSE (fetched ${new Date(fetchedMax).toISOString()}) ===`);
  console.log(`Events: ${totalEvents}, Markets: ${totalMarkets}, Fractional: ${fractionalCount}`);
  console.log(`MVE (combo/parlay) events: ${mveEvents}, markets: ${mveMarkets}, distinct collections: ${mveSeries.size}`);
  console.log("Categories:", [...categories.entries()].sort((a, b) => b[1] - a[1]));
  console.log("Price level structures:", [...priceLevelStructures.entries()].sort((a, b) => b[1] - a[1]));

  const allSeries = [...seriesStats.values()];
  console.log(`\nDistinct series: ${allSeries.length}`);

  console.log("\n--- Top 45 Kalshi series by 24h volume ---");
  for (const s of [...allSeries].sort((a, b) => b.vol24h - a.vol24h).slice(0, 45)) {
    console.log(
      `${s.series.padEnd(28)} | ${s.category.padEnd(16)} | ev=${String(s.events).padStart(4)} mkt=${String(s.markets).padStart(5)} | v24h=${Math.round(s.vol24h).toLocaleString().padStart(12)} | oi=${Math.round(s.oi).toLocaleString().padStart(11)} | mve=${String(s.mve).padStart(4)} | ${s.sampleTitle.slice(0, 50)}`
    );
  }

  console.log("\n--- Top 25 Non-Sports, Non-Crypto Kalshi series by 24h volume ---");
  const nonSportCrypto = allSeries.filter(s => !["Sports", "Crypto"].includes(s.category));
  for (const s of [...nonSportCrypto].sort((a, b) => b.vol24h - a.vol24h).slice(0, 25)) {
    console.log(
      `${s.series.padEnd(28)} | ${s.category.padEnd(16)} | ev=${String(s.events).padStart(4)} mkt=${String(s.markets).padStart(5)} | v24h=${Math.round(s.vol24h).toLocaleString().padStart(12)} | oi=${Math.round(s.oi).toLocaleString().padStart(11)} | ${s.sampleTitle.slice(0, 55)}`
    );
  }

  console.log("\n--- Top 20 MVE (combo/parlay) collections ---");
  for (const [col, cnt] of [...mveSeries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
    console.log(`  ${col.padEnd(40)} : ${cnt} markets`);
  }

  console.log(`\n--- Past expected_expiration_time still open with quotes: ${pastExpected.length} ---`);
  for (const x of pastExpected.sort((a, b) => b.vol - a.vol).slice(0, 20)) {
    console.log(`  ${x.ticker} (${x.series}) bid=${x.yBid} ask=${x.yAsk} sz=${x.yBidSz}/${x.yAskSz} exp=${x.exp} vol=${Math.round(x.vol)} | ${x.title.slice(0, 55)}`);
  }

  console.log(`\n--- Near-certain carry candidates (ask 0.92-0.99, size>=100, horizon<=35d): ${nearCertain.length} ---`);
  const ncByCat = new Map();
  for (const x of nearCertain) ncByCat.set(x.cat, (ncByCat.get(x.cat) || 0) + 1);
  console.log("By category:", [...ncByCat.entries()].sort((a, b) => b[1] - a[1]));
  // Rank by net dollar profit at top-of-book & annualized yield (using standard 0.07*p*(1-p))
  const scored = nearCertain
    .filter(x => x.hDays > 0.01)
    .map(x => {
      const fee = 0.07 * x.ask * (1 - x.ask);
      const netPer = 1 - x.ask - fee;
      const totNet = netPer * x.sz;
      const ann = (netPer / (x.ask + fee)) * (365 / Math.max(x.hDays, 0.25));
      return { ...x, fee, netPer, totNet, ann };
    })
    .filter(x => x.netPer > 0.005);
  console.log(`Positive net-per-contract (>0.5c) at top of book: ${scored.length}`);
  for (const x of scored.sort((a, b) => b.totNet - a.totNet).slice(0, 25)) {
    console.log(
      `  ${x.side.padEnd(3)} ${x.ticker.padEnd(36)} ask=${x.ask.toFixed(2)} bid=${x.bid.toFixed(2)} sz=${Math.round(x.sz).toString().padStart(7)} net=${(x.netPer*100).toFixed(2)}c tot=$${x.totNet.toFixed(1).padStart(7)} h=${x.hDays.toFixed(1).padStart(5)}d ann=${(x.ann*100).toFixed(0).padStart(5)}% | ${x.title.slice(0, 42)}`
    );
  }
}

async function surveyPmus() {
  const file = join(dir, "pmus.jsonl");
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  let totalEvents = 0, totalMarkets = 0;
  const categories = new Map();
  const seriesStats = new Map();
  let sampleEvKeys = null, sampleMktKeys = null;
  let comboCount = 0;

  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    totalEvents++;
    if (!sampleEvKeys) sampleEvKeys = Object.keys(ev);
    const cat = ev.category || (ev.tags && ev.tags[0]?.slug) || "(none)";
    categories.set(cat, (categories.get(cat) || 0) + 1);
    const ser = ev.seriesSlug || ev.ticker || (ev.slug ? ev.slug.split("-").slice(0, 2).join("-") : "(none)");
    if (!seriesStats.has(ser)) {
      seriesStats.set(ser, { ser, cat, events: 0, markets: 0, vol: 0, liq: 0, sampleTitle: ev.title || "" });
    }
    const ss = seriesStats.get(ser);
    ss.events++;
    ss.vol += num(ev.volume) || 0;
    ss.liq += num(ev.liquidity) || 0;
    if (/parlay|combo|multi/i.test(ev.title || "") || /parlay|combo/i.test(ev.slug || "")) comboCount++;

    for (const m of ev.markets || []) {
      totalMarkets++;
      ss.markets++;
      if (!sampleMktKeys) sampleMktKeys = Object.keys(m);
    }
  }

  console.log(`\n=== POLYMARKET US UNIVERSE ===`);
  console.log(`Events: ${totalEvents}, Markets: ${totalMarkets}, Combo-like titles: ${comboCount}`);
  console.log("Event keys:", sampleEvKeys);
  console.log("Market keys:", sampleMktKeys);
  console.log("Categories:", [...categories.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20));
  console.log("\n--- Top 30 PMUS series/prefixes by event volume ---");
  for (const s of [...seriesStats.values()].sort((a, b) => b.vol - a.vol).slice(0, 30)) {
    console.log(
      `${s.ser.padEnd(32)} | ${String(s.cat).padEnd(16)} | ev=${String(s.events).padStart(4)} mkt=${String(s.markets).padStart(5)} | vol=${Math.round(s.vol).toLocaleString().padStart(12)} | liq=${Math.round(s.liq).toLocaleString().padStart(10)} | ${s.sampleTitle.slice(0, 45)}`
    );
  }
}

await surveyKalshi();
await surveyPmus();
