// Measure exact minute-by-minute lead/lag between primary public federal sources
// and Kalshi 1-minute candlesticks across 5 real government-action case studies
// plus a multi-event KXEOWEEK Executive Order test.
// Strictly read-only, >= 650 ms between Kalshi requests, 6 s backoff on HTTP 429.
import fs from "node:fs";
import path from "node:path";

const DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const UA = "research-readonly/1.0";
let lastReq = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function kget(p) {
  const w = 650 - (Date.now() - lastReq);
  if (w > 0) await sleep(w);
  for (let i = 0; i < 6; i++) {
    lastReq = Date.now();
    const res = await fetch(`${BASE}${p}`, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 429) {
      console.warn("429 on", p, "sleeping 6000ms");
      await sleep(6000);
      continue;
    }
    if (res.status === 404) return { _notFound: true };
    if (!res.ok) return { _error: res.status, _text: (await res.text()).slice(0, 200) };
    return res.json();
  }
  return { _error: "retries" };
}

const num = (v) => (v == null || v === "" ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined);

function parseCandle(c) {
  const cf = (o, k) => (o ? (num(o[`${k}_dollars`]) ?? num(o[k])) : undefined);
  const bid = cf(c.yes_bid, "close");
  const ask = cf(c.yes_ask, "close");
  const close = cf(c.price, "close");
  const mid = bid != null && ask != null && bid > 0 && ask < 1 ? +((bid + ask) / 2).toFixed(4) : undefined;
  return {
    ts: c.end_period_ts * 1000,
    iso: new Date(c.end_period_ts * 1000).toISOString(),
    price: close ?? mid,
    tradeClose: close,
    bid,
    ask,
    vol: num(c.volume_fp) ?? num(c.volume) ?? 0,
  };
}

async function getCandles1m(seriesTicker, ticker, startIso, endIso, tryHistFirst = false) {
  const s = Math.floor(Date.parse(startIso) / 1000);
  const e = Math.ceil(Date.parse(endIso) / 1000);
  const q = `?start_ts=${s}&end_ts=${e}&period_interval=1`;
  let r;
  if (tryHistFirst) {
    r = await kget(`/historical/markets/${encodeURIComponent(ticker)}/candlesticks${q}`);
    if (!r.candlesticks?.length) {
      r = await kget(`/series/${encodeURIComponent(seriesTicker)}/markets/${encodeURIComponent(ticker)}/candlesticks${q}`);
    }
  } else {
    r = await kget(`/series/${encodeURIComponent(seriesTicker)}/markets/${encodeURIComponent(ticker)}/candlesticks${q}`);
    if (r._notFound || !r.candlesticks?.length) {
      r = await kget(`/historical/markets/${encodeURIComponent(ticker)}/candlesticks${q}`);
    }
  }
  return (r.candlesticks || []).map(parseCandle).filter((b) => b.price != null);
}

function summarizeMove(label, bars, refIso, targetHigh = true) {
  const refMs = Date.parse(refIso);
  console.log(`\n=== ${label} (bars=${bars.length}, ref=${refIso}) ===`);
  if (!bars.length) return { bars: 0 };
  const first = bars[0];
  const last = bars[bars.length - 1];
  console.log(`  First bar: ${first.iso} price=${first.price} (bid=${first.bid} ask=${first.ask}) vol=${first.vol}`);
  console.log(`  Last bar:  ${last.iso} price=${last.price} (bid=${last.bid} ask=${last.ask}) vol=${last.vol}`);
  // Find significant price transitions (> 0.05 move or crossing 0.50 / 0.80 / 0.90 / 0.10 / 0.05)
  let prev = first.price;
  const jumps = [];
  for (const b of bars) {
    if (Math.abs(b.price - prev) >= 0.04 || b.vol >= 5000) {
      const deltaMin = +((b.ts - refMs) / 60000).toFixed(1);
      jumps.push({ iso: b.iso, deltaMinFromRef: deltaMin, prev, price: b.price, bid: b.bid, ask: b.ask, vol: b.vol });
    }
    prev = b.price;
  }
  console.log(`  Key price/volume bars (${jumps.length} total, showing up to 18):`);
  for (const j of jumps.slice(0, 18)) {
    console.log(`    ${j.iso} (${j.deltaMinFromRef >= 0 ? "+" : ""}${j.deltaMinFromRef}m) ${j.prev} -> ${j.price} [${j.bid}/${j.ask}] vol=${j.vol}`);
  }
  // Find first bar after start where price reaches >= 0.90 (if targetHigh) or <= 0.10 (if !targetHigh)
  const hit90 = bars.find((b) => (targetHigh ? b.price >= 0.9 : b.price <= 0.1));
  const hit50 = bars.find((b) => (targetHigh ? b.price >= 0.5 : b.price <= 0.5));
  const atRef = bars.filter((b) => b.ts <= refMs).at(-1);
  const afterRef1m = bars.find((b) => b.ts >= refMs + 60000);
  const summary = {
    label,
    refIso,
    barCount: bars.length,
    atRefBar: atRef || null,
    afterRef1mBar: afterRef1m || null,
    firstCross50: hit50 ? { iso: hit50.iso, price: hit50.price, deltaMin: +((hit50.ts - refMs) / 60000).toFixed(1) } : null,
    firstCross90or10: hit90 ? { iso: hit90.iso, price: hit90.price, deltaMin: +((hit90.ts - refMs) / 60000).toFixed(1) } : null,
    jumps: jumps.slice(0, 25),
  };
  console.log("  Summary:", JSON.stringify({ atRef: atRef?.price, afterRef1m: afterRef1m?.price, hit50: summary.firstCross50, hit90or10: summary.firstCross90or10 }));
  return summary;
}

async function main() {
  const results = {};

  // Check Kevin Warsh market ticker in KXFEDCHAIRCONFIRM first
  const fedConfMkts = await kget("/historical/markets?event_ticker=KXFEDCHAIRCONFIRM&limit=20");
  const warshMkt = (fedConfMkts.markets || []).find((m) => /Warsh/i.test(m.title + " " + m.yes_sub_title));
  console.log("Fed Chair Confirm markets:", (fedConfMkts.markets || []).map((m) => `${m.ticker} (${m.result}, vol=${m.volume_fp ?? m.volume})`).slice(0, 8));

  // Case 1A: Senate Confirmation Vote — Kash Patel (Fetterman vote NO)
  // Senate vote started 18:55Z, Senate XML modify_date 19:53Z
  const bPatel = await getCandles1m("KXVOTEPATEL", "KXVOTEPATEL-26-JF", "2025-02-20T18:30:00Z", "2025-02-20T20:00:00Z", true);
  results.case1a_patel = summarizeMove("Case 1A: Kash Patel Confirm (KXVOTEPATEL-26-JF, res=NO)", bPatel, "2025-02-20T19:53:00Z", false);

  // Case 1B: Senate Confirmation Vote — Kevin Warsh Fed Chair
  // Senate vote_119_2_00120 started 17:59Z (1:59 PM EDT), XML modify_date 18:56Z (2:56 PM EDT)
  if (warshMkt) {
    const bWarsh = await getCandles1m("KXFEDCHAIRCONFIRM", warshMkt.ticker, "2026-05-13T17:30:00Z", "2026-05-13T19:45:00Z", true);
    results.case1b_warsh = summarizeMove(`Case 1B: Kevin Warsh Confirm (${warshMkt.ticker}, res=${warshMkt.result})`, bWarsh, "2026-05-13T18:56:00Z", warshMkt.result === "yes");
  }

  // Case 2: Bill Passage — DHS Funding Bill (KXDHSFUND-26MAY01, res=YES, close=2026-04-30T20:38:57Z)
  const bDhs = await getCandles1m("KXDHSFUND", "KXDHSFUND-26MAY01", "2026-04-29T12:00:00Z", "2026-04-30T21:00:00Z", true);
  results.case2_dhs = summarizeMove("Case 2: DHS Funding Bill (KXDHSFUND-26MAY01, res=YES)", bDhs, "2026-04-30T20:38:57Z", true);

  // Case 3: Regulatory / SCOTUS Decision — V.O.S. Selections Tariffs (KXDJTVOSTARIFFS, res=NO, close=2026-02-20T15:23:27Z)
  // SCOTUS slip opinion release at 10:00 AM EST = 15:00:00Z!
  const bScouts = await getCandles1m("KXDJTVOSTARIFFS", "KXDJTVOSTARIFFS", "2026-02-20T14:40:00Z", "2026-02-20T15:30:00Z", true);
  results.case3_scotus_tariffs = summarizeMove("Case 3: SCOTUS IEEPA Tariffs Ruling (KXDJTVOSTARIFFS, res=NO)", bScouts, "2026-02-20T15:00:00Z", false);

  // Case 4: Federal Contract Cancellation — Moderna Flu Contract (KXFLUFUNDING-25JUN, res=YES, close=2025-05-31T15:06Z)
  const bModerna = await getCandles1m("KXFLUFUNDING", "KXFLUFUNDING-25JUN", "2025-05-28T12:00:00Z", "2025-05-31T15:15:00Z", true);
  results.case4_moderna_contract = summarizeMove("Case 4: HHS Moderna Flu Contract Cancel (KXFLUFUNDING-25JUN, res=YES)", bModerna, "2025-05-28T20:00:00Z", true);

  // Case 5 & Multi-Event Test: Executive Orders (KXEOWEEK) vs White House RSS & Federal Register!
  // 5A: EO 14439 (Nov 20 -> WH RSS 2026-11-21T02:31:05Z -> FedReg pub 2026-11-25) => KXEOWEEK-26NOV21-0 (res=YES)
  const bEoNov21 = await getCandles1m("KXEOWEEK", "KXEOWEEK-26NOV21-0", "2026-11-20T12:00:00Z", "2026-11-22T06:00:00Z", false);
  results.eo_nov21_0 = summarizeMove("EO Test 1: EO 14439 (KXEOWEEK-26NOV21-0, WH RSS 2026-11-21T02:31:05Z)", bEoNov21, "2026-11-21T02:31:05Z", true);

  // Also check KXEOWEEK-26OCT24 markets
  const eoOct24Mkts = await kget("/markets?event_ticker=KXEOWEEK-26OCT24&limit=10");
  console.log("KXEOWEEK-26OCT24 markets:", (eoOct24Mkts.markets || []).map((m) => `${m.ticker} (${m.result}, vol=${m.volume_fp ?? m.volume})`));

  // 5B: EO 14437 (Oct 19 -> WH RSS 2026-10-19T15:25:57Z -> FedReg pub 2026-10-22) => KXEOWEEK-26OCT24-0 (res=YES)
  const bEoOct24_0 = await getCandles1m("KXEOWEEK", "KXEOWEEK-26OCT24-0", "2026-10-19T12:00:00Z", "2026-10-20T12:00:00Z", false);
  results.eo_oct24_0 = summarizeMove("EO Test 2: EO 14437 (KXEOWEEK-26OCT24-0, WH RSS 2026-10-19T15:25:57Z)", bEoOct24_0, "2026-10-19T15:25:57Z", true);

  // 5C: EO 14438 (Oct 22 -> WH RSS 2026-10-22T20:48:38Z -> FedReg pub 2026-10-28) => KXEOWEEK-26OCT24-1 (res=YES)
  const bEoOct24_1 = await getCandles1m("KXEOWEEK", "KXEOWEEK-26OCT24-1", "2026-10-22T12:00:00Z", "2026-10-24T12:00:00Z", false);
  results.eo_oct24_1 = summarizeMove("EO Test 3: EO 14438 (KXEOWEEK-26OCT24-1, WH RSS 2026-10-22T20:48:38Z)", bEoOct24_1, "2026-10-22T20:48:38Z", true);

  // 5D: Check KXEOWEEK-26OCT17-0 (EO 14436 signed Oct 16, FedReg pub Oct 21)
  const eoOct17Mkts = await kget("/markets?event_ticker=KXEOWEEK-26OCT17&limit=10");
  console.log("KXEOWEEK-26OCT17 markets:", (eoOct17Mkts.markets || []).map((m) => `${m.ticker} (${m.result}, vol=${m.volume_fp ?? m.volume})`));
  const bEoOct17_0 = await getCandles1m("KXEOWEEK", "KXEOWEEK-26OCT17-0", "2026-10-16T12:00:00Z", "2026-10-18T12:00:00Z", false);
  results.eo_oct17_0 = summarizeMove("EO Test 4: EO 14436 (KXEOWEEK-26OCT17-0, signed 2026-10-16)", bEoOct17_0, "2026-10-16T20:00:00Z", true);

  // 5E: Check KXEOWEEK-26OCT10-0 (EO 14435 signed Oct 5, FedReg pub Oct 9)
  const bEoOct10_0 = await getCandles1m("KXEOWEEK", "KXEOWEEK-26OCT10-0", "2026-10-05T12:00:00Z", "2026-10-07T12:00:00Z", false);
  results.eo_oct10_0 = summarizeMove("EO Test 5: EO 14435 (KXEOWEEK-26OCT10-0, signed 2026-10-05)", bEoOct10_0, "2026-10-05T20:00:00Z", true);

  fs.writeFileSync(path.join(DIR, "leadtime-study.json"), JSON.stringify(results, null, 2), "utf8");
  console.log("\nSaved leadtime-study.json");
}

main().catch(console.error);
