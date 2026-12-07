// Read-only inspection of settled events & markets for 5 government-action case categories
// plus KXEOWEEK multi-event test candidates. Pacing: >= 650 ms, 6 s backoff on 429.
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const UA = "research-readonly/1.0";
let lastReq = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function kget(p) {
  const w = 650 - (Date.now() - lastReq);
  if (w > 0) await sleep(w);
  for (let i = 0; i < 5; i++) {
    lastReq = Date.now();
    const res = await fetch(`${BASE}${p}`, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 429) {
      console.warn("429 on", p, "sleeping 6s");
      await sleep(6000);
      continue;
    }
    if (!res.ok) return { _error: res.status, _text: (await res.text()).slice(0, 200) };
    return res.json();
  }
  return { _error: "retries" };
}

const TARGET_SERIES = [
  // Confirmation votes
  "KXFEDCHAIRCONFIRM",
  "KXVOTEPATEL",
  "KXVOTERFK",
  "KXVOTEHEGSETH",
  "KXVOTEMIRAN",
  // Bill passage / shutdown / funding
  "KXDHSFUND",
  "KXGOVSHUT",
  "KXSAVEACT",
  // Executive orders
  "KXEOWEEK",
  // Regulatory / agency / court decisions
  "KXMJSCHEDULE",
  "KXDJTVOSTARIFFS",
  "KXTARIFFDECISIONRELEASE",
  // Contract awards / procurement
  "KXFLUFUNDING",
  "KXMUSKNASA",
  "KXSTARLINKFAA",
  "KXFAAL3HARRIS",
];

async function main() {
  const out = {};
  for (const s of TARGET_SERIES) {
    const ev = await kget(`/events?series_ticker=${s}&status=settled&limit=30`);
    const events = ev.events || [];
    console.log(`\n${s}: ${events.length} settled events`);
    const rows = [];
    for (const e of events.slice(0, 5)) {
      let mRes = await kget(`/markets?event_ticker=${encodeURIComponent(e.event_ticker)}&limit=20`);
      let markets = mRes.markets || [];
      let hist = false;
      if (!markets.length) {
        mRes = await kget(`/historical/markets?event_ticker=${encodeURIComponent(e.event_ticker)}&limit=20`);
        markets = mRes.markets || [];
        hist = true;
      }
      const mSummary = markets
        .map((m) => ({
          ticker: m.ticker,
          title: m.title,
          yesSub: m.yes_sub_title,
          result: m.result,
          vol: Number(m.volume_fp ?? m.volume ?? 0),
          openTime: m.open_time,
          closeTime: m.close_time,
          settlementTs: m.settlement_ts,
          rulesPrimary: (m.rules_primary || "").slice(0, 260),
          historical: hist,
        }))
        .sort((a, b) => b.vol - a.vol);
      rows.push({
        eventTicker: e.event_ticker,
        title: e.title,
        subTitle: e.sub_title,
        markets: mSummary.slice(0, 5),
      });
      const top = mSummary[0];
      if (top) {
        console.log(`  ${e.event_ticker} (${hist ? "HIST" : "LIVE"}) | ${top.ticker} res=${top.result} vol=${Math.round(top.vol)} close=${top.closeTime} | ${top.title.slice(0, 65)}`);
      }
    }
    out[s] = { totalSettledShown: events.length, sample: rows };
  }
  fs.writeFileSync(path.join(OUT_DIR, "kalshi-case-candidates.json"), JSON.stringify(out, null, 2), "utf8");
  console.log("\nSaved kalshi-case-candidates.json");
}

main().catch(console.error);
