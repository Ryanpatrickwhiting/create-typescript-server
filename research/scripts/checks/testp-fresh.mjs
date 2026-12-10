import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const D = "C:/Users/Ryanp/Projects/research-ideas-data/parlay-test/";
const gz = (p) => JSON.parse(gunzipSync(readFileSync(p)).toString("utf8"));
const B = "https://api.elections.kalshi.com/trade-api/v2";
let reqs = 0;
const get = async (u) => { const r = await fetch(B + u, { headers: { "User-Agent": "research-readonly/1.0" } }); reqs++; await new Promise((z) => setTimeout(z, 1200)); if (!r.ok) throw new Error(r.status + " " + u); return r.json(); };
const windows = JSON.parse(readFileSync(D + "windows.json", "utf8"));
const w = windows[131];
const stored = new Map();
for (const f of readdirSync(D + "tape/" + w.start)) for (const t of gz(D + "tape/" + w.start + "/" + f).trades) stored.set(t.trade_id, t);
const fresh = new Map();
let cursor = "";
for (let i = 0; i < 40; i++) {
  const j = await get(`/markets/trades?min_ts=${w.start}&max_ts=${w.end}&limit=1000${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`);
  for (const t of j.trades ?? []) { const ts = Date.parse(t.created_time) / 1000; if (ts >= w.start && ts < w.end && t.ticker.startsWith("KXMVE")) fresh.set(t.trade_id, t); }
  cursor = j.cursor ?? "";
  if (!cursor || !(j.trades ?? []).length) break;
}
let same = 0, diff = 0;
for (const [id, t] of fresh) { const s = stored.get(id); if (s && s.ticker === t.ticker && s.count_fp === t.count_fp && s.yes_price_dollars === t.yes_price_dollars) same++; else diff++; }
console.log("window", w.day, w.start, "stored KXMVE trades", stored.size, "fresh", fresh.size, "identical", same, "different or missing", diff, "requests", reqs);
const markets = [];
for (const f of readdirSync(D + "markets").slice(0, 400)) for (const r of gz(D + "markets/" + f).records) markets.push(r);
const pick = [markets.filter((m) => m.result === "yes").slice(3, 6), markets.filter((m) => Number(m.settlement_value_dollars) > 0 && Number(m.settlement_value_dollars) < 1).slice(0, 2), markets.filter((m) => m.result === "no").slice(500, 503)].flat();
for (const s of pick) {
  const m = (await get(`/markets/${s.ticker}`)).market;
  const ok = m.status === s.status && m.result === s.result && m.settlement_value_dollars === s.settlement_value_dollars && m.expected_expiration_time === s.expected_expiration_time && (m.mve_selected_legs?.length ?? null) === s.leg_count;
  console.log(ok ? "match" : "MISMATCH", s.ticker, "stored", s.status, s.result, s.settlement_value_dollars, s.expected_expiration_time, "legs", s.leg_count, "| fresh", m.status, m.result, m.settlement_value_dollars, m.expected_expiration_time, m.mve_selected_legs?.length);
}
