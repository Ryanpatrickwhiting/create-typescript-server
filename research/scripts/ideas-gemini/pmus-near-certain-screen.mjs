// Purely local screen of pmus.jsonl for near-certain (0.93-0.99) short-horizon markets
// and potentially decided/past-start markets, plus local scan of Kalshi weather/mentions/sub-cent markets.
// Zero network calls.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const dir = "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe";
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };

async function scanPmus() {
  const rl = createInterface({ input: createReadStream(join(dir, "pmus.jsonl")), crlfDelay: Infinity });
  const nc = [];
  const pastStart = [];
  let total = 0, quoted = 0;

  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    const refTs = ev.fetchedAt || Date.now();
    for (const m of ev.markets || []) {
      total++;
      if (m.closed || m.status === "MARKET_STATUS_RESOLVED") continue;
      const bid = num(m.bestBidQuote?.value);
      const ask = num(m.bestAskQuote?.value);
      if (Number.isFinite(bid) || Number.isFinite(ask)) quoted++;
      const endMs = Date.parse(m.endDate || ev.endDate || "");
      const startMs = Date.parse(m.gameStartTime || ev.startTime || "");
      const hDays = Number.isFinite(endMs) ? (endMs - refTs) / 86400_000 : NaN;

      if (Number.isFinite(startMs) && startMs < refTs - 3 * 3600_000 && Number.isFinite(bid) && Number.isFinite(ask)) {
        if ((ask >= 0.90 && ask <= 0.995) || (bid >= 0.005 && bid <= 0.10)) {
          pastStart.push({ slug: m.slug, cat: ev.category, q: m.question || m.title, bid, ask, start: new Date(startMs).toISOString(), end: m.endDate });
        }
      }

      if (Number.isFinite(hDays) && hDays > 0 && hDays <= 14) {
        if (ask >= 0.93 && ask <= 0.995 && bid >= 0.88) {
          nc.push({ side: "YES", slug: m.slug, cat: ev.category, q: m.question || m.title, ask, bid, hDays, end: m.endDate });
        }
        const nAsk = 1 - bid;
        const nBid = 1 - ask;
        if (nAsk >= 0.93 && nAsk <= 0.995 && nBid >= 0.88) {
          nc.push({ side: "NO", slug: m.slug, cat: ev.category, q: m.question || m.title, ask: nAsk, bid: nBid, hDays, end: m.endDate });
        }
      }
    }
  }
  console.log(`=== PMUS LOCAL SCREEN: total=${total}, open quoted=${quoted} ===`);
  console.log(`Near-certain (0.93-0.995, horizon<=14d): ${nc.length}`);
  for (const x of nc.slice(0, 15)) {
    const fee = 0.0695 * x.ask * (1 - x.ask);
    const net = 1 - x.ask - fee;
    const ann = (net / (x.ask + fee)) * (365 / Math.max(x.hDays, 0.25));
    console.log(`  ${x.side.padEnd(3)} ${x.slug.padEnd(42)} ask=${x.ask.toFixed(3)} bid=${x.bid.toFixed(3)} net=${(net*100).toFixed(2)}c h=${x.hDays.toFixed(1)}d ann=${(ann*100).toFixed(0)}% | ${String(x.q).slice(0, 45)}`);
  }
  console.log(`\nPast startTime (>3h ago) still open with extreme quotes: ${pastStart.length}`);
  for (const x of pastStart.slice(0, 15)) {
    console.log(`  ${x.slug.padEnd(42)} bid=${x.bid.toFixed(3)} ask=${x.ask.toFixed(3)} start=${x.start} | ${String(x.q).slice(0, 50)}`);
  }
}

async function scanKalshiDec03Weather() {
  const rl = createInterface({ input: createReadStream(join(dir, "kalshi.jsonl")), crlfDelay: Infinity });
  const wx = [];
  for await (const line of rl) {
    if (!line) continue;
    const ev = JSON.parse(line);
    if (ev.category !== "Climate and Weather") continue;
    if (!/-26DEC03\b/.test(ev.event_ticker)) continue;
    wx.push(ev);
  }
  console.log(`\n=== KALSHI 26DEC03 WEATHER EVENTS IN SNAPSHOT: ${wx.length} ===`);
  for (const ev of wx.sort((a, b) => b.markets.reduce((s, m) => s + (num(m.volume_24h_fp) || 0), 0) - a.markets.reduce((s, m) => s + (num(m.volume_24h_fp) || 0), 0)).slice(0, 10)) {
    const v = Math.round(ev.markets.reduce((s, m) => s + (num(m.volume_24h_fp) || 0), 0));
    console.log(`  ${ev.event_ticker.padEnd(24)} (${ev.series_ticker}) mkts=${ev.markets.length} v24h=${v.toLocaleString().padStart(8)} | ${ev.title}`);
  }
}

await scanPmus();
await scanKalshiDec03Weather();
