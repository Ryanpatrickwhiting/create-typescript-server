// Deep-dive zoom on our 5 lead-time case studies + pre-registered KXEOWEEK quantitative test
// (White House web/RSS timestamp & Federal Register vs Kalshi 1-min candles & trade tape).
// Read-only, >= 650 ms between Kalshi requests, 6 s on HTTP 429.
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

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { "User-Agent": UA, ...(opts.headers || {}) } });
  if (!res.ok) return { _error: res.status };
  return res.json();
}

async function fetchWhPublishedTime(slugSearch) {
  // Use White House WordPress REST API (unauthenticated public JSON!) to get exact GMT publish timestamp!
  const url = `https://www.whitehouse.gov/wp-json/wp/v2/presidential-actions?search=${encodeURIComponent(slugSearch)}&per_page=3`;
  const data = await fetchJson(url, { headers: { Accept: "application/json" } });
  if (Array.isArray(data) && data.length) {
    return data.map((d) => ({
      id: d.id,
      date_gmt: d.date_gmt + "Z",
      modified_gmt: d.modified_gmt + "Z",
      title: d.title?.rendered,
      link: d.link,
    }));
  }
  return data;
}

const num = (v) => (v == null || v === "" ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined);

async function getTrades(ticker, startIso, endIso, historical = false) {
  const s = Math.floor(Date.parse(startIso) / 1000);
  const e = Math.ceil(Date.parse(endIso) / 1000);
  const pathUrl = historical ? "/historical/trades" : "/markets/trades";
  const r = await kget(`${pathUrl}?ticker=${encodeURIComponent(ticker)}&min_ts=${s}&max_ts=${e}&limit=200`);
  return (r.trades || []).map((t) => ({
    ts: t.created_time,
    side: t.taker_side,
    yesPrice: num(t.yes_price_dollars) ?? (t.yes_price != null ? t.yes_price / 100 : undefined),
    count: num(t.count_fp) ?? num(t.count),
  })).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}

async function main() {
  const out = {};

  // 1. Fetch exact White House WP REST API publish timestamps for Oct-Nov 2026 EOs (EO 14432..14439)!
  console.log("=== 1. WHITE HOUSE WP-JSON EXACT TIMESTAMPS FOR EOs 14432-14439 ===");
  const eoQueries = [
    ["EO14439", "Protecting the Executive's Privileges"],
    ["EO14438", "Decreasing Housing Costs"],
    ["EO14437", "Advancing Women's Health"],
    ["EO14436", "Sanctioning Russia and Iran"],
    ["EO14435", "Emergency Tax Relief on Diesel"],
    ["EO14434", "Inaugurating the Era of Super Intelligence"],
    ["EO14433", "Eliminating Disease-Carrying Pests"],
    ["EO14432", "Streamlining Access to Government Services"],
  ];
  out.whEoTimestamps = {};
  for (const [id, q] of eoQueries) {
    const res = await fetchWhPublishedTime(q);
    out.whEoTimestamps[id] = res;
    const hit = Array.isArray(res) ? res[0] : null;
    console.log(`  ${id}: ${hit ? `${hit.date_gmt} | ${hit.title} | ${hit.link}` : JSON.stringify(res)}`);
  }

  // 2. Trade tape zoom for KXEOWEEK-26NOV21-0 (EO 14439, WH pub 2026-11-21T02:31:05Z)
  console.log("\n=== 2. TRADE TAPE ZOOM: KXEOWEEK-26NOV21-0 (02:20Z - 02:45Z) ===");
  out.trades_eo_nov21 = await getTrades("KXEOWEEK-26NOV21-0", "2026-11-21T02:20:00Z", "2026-11-21T02:45:00Z", false);
  for (const t of out.trades_eo_nov21.slice(0, 25)) console.log(`  ${t.ts} yes=${t.yesPrice} cnt=${t.count} taker=${t.side}`);

  // 3. Trade tape zoom for KXEOWEEK-26OCT17-0 (EO 14436) around 2026-10-17T00:25Z - 00:50Z
  console.log("\n=== 3. TRADE TAPE ZOOM: KXEOWEEK-26OCT17-0 (00:25Z - 00:50Z) ===");
  out.trades_eo_oct17 = await getTrades("KXEOWEEK-26OCT17-0", "2026-10-17T00:25:00Z", "2026-10-17T00:50:00Z", false);
  for (const t of out.trades_eo_oct17.slice(0, 25)) console.log(`  ${t.ts} yes=${t.yesPrice} cnt=${t.count} taker=${t.side}`);

  // 4. Trade tape zoom for KXEOWEEK-26OCT24-0 (EO 14437, WH pub 2026-10-19T15:25:57Z)
  console.log("\n=== 4. TRADE TAPE ZOOM: KXEOWEEK-26OCT24-0 (15:15Z - 15:45Z) ===");
  out.trades_eo_oct24_0 = await getTrades("KXEOWEEK-26OCT24-0", "2026-10-19T15:15:00Z", "2026-10-19T15:45:00Z", false);
  for (const t of out.trades_eo_oct24_0.slice(0, 25)) console.log(`  ${t.ts} yes=${t.yesPrice} cnt=${t.count} taker=${t.side}`);

  // 5. Trade tape zoom for KXEOWEEK-26OCT24-1 (EO 14438, WH pub 2026-10-22T20:48:38Z)
  console.log("\n=== 5. TRADE TAPE ZOOM: KXEOWEEK-26OCT24-1 (19:15Z - 21:00Z) ===");
  out.trades_eo_oct24_1 = await getTrades("KXEOWEEK-26OCT24-1", "2026-10-22T19:15:00Z", "2026-10-22T21:00:00Z", false);
  for (const t of out.trades_eo_oct24_1.slice(0, 25)) console.log(`  ${t.ts} yes=${t.yesPrice} cnt=${t.count} taker=${t.side}`);

  // 6. Trade tape zoom for KXEOWEEK-26OCT10-0 (EO 14435)
  const eo14435Time = out.whEoTimestamps.EO14435?.[0]?.date_gmt;
  if (eo14435Time) {
    const start14435 = new Date(Date.parse(eo14435Time) - 30 * 60000).toISOString();
    const end14435 = new Date(Date.parse(eo14435Time) + 60 * 60000).toISOString();
    console.log(`\n=== 6. TRADE TAPE ZOOM: KXEOWEEK-26OCT10-0 (${start14435} - ${end14435}) ===`);
    out.trades_eo_oct10 = await getTrades("KXEOWEEK-26OCT10-0", start14435, end14435, false);
    for (const t of out.trades_eo_oct10.slice(0, 25)) console.log(`  ${t.ts} yes=${t.yesPrice} cnt=${t.count} taker=${t.side}`);
  }

  // 7. Check KXEOWEEK-26OCT03 (EOs 14432/14433/14434 signed Sep 29)
  const oct03Mkts = await kget("/historical/markets?event_ticker=KXEOWEEK-26OCT03&limit=10");
  const oct03Live = oct03Mkts.markets?.length ? oct03Mkts : await kget("/markets?event_ticker=KXEOWEEK-26OCT03&limit=10");
  console.log("\nKXEOWEEK-26OCT03 markets:", (oct03Live.markets || []).map((m) => `${m.ticker} (${m.result}, vol=${m.volume_fp ?? m.volume})`));
  const eo14432Time = out.whEoTimestamps.EO14432?.[0]?.date_gmt;
  if (eo14432Time) {
    const s = Math.floor((Date.parse(eo14432Time) - 60 * 60000) / 1000);
    const e = Math.ceil((Date.parse(eo14432Time) + 120 * 60000) / 1000);
    for (const strike of ["KXEOWEEK-26OCT03-0", "KXEOWEEK-26OCT03-1", "KXEOWEEK-26OCT03-2"]) {
      const c = await kget(`/historical/markets/${strike}/candlesticks?start_ts=${s}&end_ts=${e}&period_interval=1`);
      const bars = (c.candlesticks || []).map((x) => ({
        iso: new Date(x.end_period_ts * 1000).toISOString(),
        close: num(x.price?.close_dollars) ?? num(x.price?.close),
        bid: num(x.yes_bid?.close_dollars) ?? num(x.yes_bid?.close),
        ask: num(x.yes_ask?.close_dollars) ?? num(x.yes_ask?.close),
        vol: num(x.volume_fp) ?? num(x.volume) ?? 0,
      }));
      out[`candles_${strike}`] = bars;
      console.log(`  ${strike} around ${eo14432Time}: ${bars.length} bars, first=${JSON.stringify(bars[0])}, last=${JSON.stringify(bars.at(-1))}`);
    }
  }

  // 8. SCOTUS V.O.S. Selections (KXDJTVOSTARIFFS) minute-by-minute 14:55Z - 15:10Z
  console.log("\n=== 8. SCOTUS V.O.S. SELECTIONS (KXDJTVOSTARIFFS) 14:55Z - 15:10Z ===");
  const sc = await kget(`/historical/markets/KXDJTVOSTARIFFS/candlesticks?start_ts=${Math.floor(Date.parse("2026-02-20T14:55:00Z") / 1000)}&end_ts=${Math.ceil(Date.parse("2026-02-20T15:10:00Z") / 1000)}&period_interval=1`);
  out.scotus_1m = (sc.candlesticks || []).map((x) => ({
    iso: new Date(x.end_period_ts * 1000).toISOString(),
    close: num(x.price?.close_dollars) ?? num(x.price?.close),
    bid: num(x.yes_bid?.close_dollars) ?? num(x.yes_bid?.close),
    ask: num(x.yes_ask?.close_dollars) ?? num(x.yes_ask?.close),
    vol: num(x.volume_fp) ?? num(x.volume) ?? 0,
  }));
  for (const b of out.scotus_1m) console.log(`  ${b.iso} close=${b.close} [${b.bid}/${b.ask}] vol=${b.vol}`);

  // 9. DHS Funding Bill (KXDHSFUND-26MAY01) Apr 30 14:00Z - 20:45Z key transitions
  console.log("\n=== 9. DHS FUNDING BILL (KXDHSFUND-26MAY01) Apr 30 14:00Z - 20:45Z ===");
  const dhs = await kget(`/historical/markets/KXDHSFUND-26MAY01/candlesticks?start_ts=${Math.floor(Date.parse("2026-04-30T14:00:00Z") / 1000)}&end_ts=${Math.ceil(Date.parse("2026-04-30T20:45:00Z") / 1000)}&period_interval=1`);
  const dhsBars = (dhs.candlesticks || []).map((x) => ({
    iso: new Date(x.end_period_ts * 1000).toISOString(),
    close: num(x.price?.close_dollars) ?? num(x.price?.close),
    bid: num(x.yes_bid?.close_dollars) ?? num(x.yes_bid?.close),
    ask: num(x.yes_ask?.close_dollars) ?? num(x.yes_ask?.close),
    vol: num(x.volume_fp) ?? num(x.volume) ?? 0,
  }));
  out.dhs_apr30_1m = dhsBars;
  let lastP = null;
  for (const b of dhsBars) {
    const p = b.close ?? ((b.bid + b.ask) / 2);
    if (lastP === null || Math.abs(p - lastP) >= 0.04 || b.vol >= 15000) {
      console.log(`  ${b.iso} close=${b.close} [${b.bid}/${b.ask}] vol=${b.vol}`);
      lastP = p;
    }
  }

  // 10. Pete Hegseth 50-50 confirmation vote (KXVOTEHEGSETH-26) — check markets and close-call senator (Murkowski/Collins/McConnell)
  console.log("\n=== 10. PETE HEGSETH CONFIRMATION (50-50 VP TIEBREAKER Jan 24-25, 2025) ===");
  const hegMkts = await kget("/historical/markets?event_ticker=KXVOTEHEGSETH-26&limit=20");
  console.log("Hegseth markets:", (hegMkts.markets || []).map((m) => `${m.ticker} (${m.result}, vol=${m.volume_fp ?? m.volume}) ${m.yes_sub_title}`).slice(0, 10));
  // Pick a market with volume and interesting odds (e.g. McConnell or Collins or Tillis or Murkowski)
  const hegPick = (hegMkts.markets || []).find((m) => /McConnell|Tillis|Murkowski|Collins/i.test(m.title + " " + m.yes_sub_title)) || hegMkts.markets?.[0];
  if (hegPick) {
    const hc = await kget(`/historical/markets/${hegPick.ticker}/candlesticks?start_ts=${Math.floor(Date.parse("2025-01-25T01:30:00Z") / 1000)}&end_ts=${Math.ceil(Date.parse("2025-01-25T03:30:00Z") / 1000)}&period_interval=1`);
    const hBars = (hc.candlesticks || []).map((x) => ({
      iso: new Date(x.end_period_ts * 1000).toISOString(),
      close: num(x.price?.close_dollars) ?? num(x.price?.close),
      bid: num(x.yes_bid?.close_dollars) ?? num(x.yes_bid?.close),
      ask: num(x.yes_ask?.close_dollars) ?? num(x.yes_ask?.close),
      vol: num(x.volume_fp) ?? num(x.volume) ?? 0,
    }));
    out.hegseth_1m = { ticker: hegPick.ticker, title: hegPick.title, result: hegPick.result, bars: hBars };
    console.log(`  ${hegPick.ticker} (${hegPick.title}, res=${hegPick.result}): ${hBars.length} bars`);
    for (const b of hBars.filter((x, i) => i < 5 || i > hBars.length - 6 || x.vol >= 5000)) {
      console.log(`    ${b.iso} close=${b.close} [${b.bid}/${b.ask}] vol=${b.vol}`);
    }
  }

  // 11. USAspending lookup for Moderna HHS avian flu contract modification
  console.log("\n=== 11. USASPENDING MODERNA HHS CONTRACT LOOKUP ===");
  const usaMod = await fetchJson("https://api.usaspending.gov/api/v2/search/spending_by_award/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: ["Award ID", "Recipient Name", "Start Date", "End Date", "Award Amount", "Awarding Agency", "Description", "Last Modified Date"],
      filters: {
        recipient_search_text: ["MODERNA"],
        agencies: [{ type: "awarding", tier: "toptier", name: "Department of Health and Human Services" }],
        award_type_codes: ["A", "B", "C", "D"],
      },
      limit: 5,
      page: 1,
      sort: "Award Amount",
      order: "desc",
    }),
  });
  out.usaspending_moderna = usaMod;
  console.log(JSON.stringify(usaMod.results || usaMod, null, 2));

  fs.writeFileSync(path.join(DIR, "leadtime-zoom-results.json"), JSON.stringify(out, null, 2), "utf8");
  console.log("\nSaved leadtime-zoom-results.json");
}

main().catch(console.error);
