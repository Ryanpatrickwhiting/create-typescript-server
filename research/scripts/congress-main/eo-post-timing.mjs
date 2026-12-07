// Read-only, descriptive: how fast does Kalshi's weekly executive-order market react to the White House's own post?
//
//   node scripts/congress-main/eo-post-timing.mjs [--out ../../research-ideas-data/congress-main]
//
// Sources (all public, no key):
//   - White House RSS feed of executive orders (post time of each order, to the second)
//   - Federal Register API (order number and signing date, which is what the contract settles on)
//   - Kalshi public market list and anonymous trade tape for series KXEOWEEK (live and historical endpoints)
// For each order, the market it decides is "above k-1 orders this week" where the order is the k-th posted in its
// Sunday-to-Saturday week. The script reports the last trade before the post, and the contracts that still traded
// below 95 cents at or after several delays from the post. It places no orders and reads no credentials.
import fs from "node:fs";
import path from "node:path";

const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const OUT = path.resolve(arg("--out", "../../research-ideas-data/congress-main"));
fs.mkdirSync(OUT, { recursive: true });
const UA = { "User-Agent": "research-readonly/1.0" };
const KALSHI = "https://api.elections.kalshi.com/trade-api/v2";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, pace = 0) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.status === 429) { await sleep(6000); continue; }
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    if (pace) await sleep(pace);
    return r.json();
  }
  throw new Error(`rate limited: ${url}`);
}
async function cached(file, make) {
  const p = path.join(OUT, file);
  if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
  const v = await make();
  fs.writeFileSync(p, JSON.stringify(v));
  return v;
}
const norm = (s) => s.replace(/&#8217;|&rsquo;|’/g, "'").replace(/&amp;/g, "&").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// 1. White House posts.
const feedItems = await cached("wh-eo-feed.json", async () => {
  const r = await fetch("https://www.whitehouse.gov/presidential-actions/executive-orders/feed/", { headers: UA });
  if (!r.ok) throw new Error(`White House feed ${r.status}`);
  const xml = await r.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const g = (tag) => (m[1].match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`)) || [])[1];
    return { title: g("title"), posted: new Date(g("pubDate")).toISOString(), link: g("link") };
  });
});

// 2. Federal Register: number and signing date.
const fr = await cached("fr-eo.json", async () => {
  const u = new URL("https://www.federalregister.gov/api/v1/documents.json");
  u.searchParams.set("per_page", "100");
  u.searchParams.set("order", "newest");
  u.searchParams.append("conditions[presidential_document_type][]", "executive_order");
  u.searchParams.append("conditions[type][]", "PRESDOCU");
  for (const f of ["executive_order_number", "signing_date", "publication_date", "title", "document_number"]) u.searchParams.append("fields[]", f);
  return (await getJson(u.toString())).results;
});

// 3. Join. An order with no Federal Register match yet (too recent) is kept with the post's Eastern date.
const etDate = (iso) => new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 10); // EST; EDT differs by 1h, irrelevant to the date except 23:00-24:00
const orders = feedItems.map((it) => {
  const f = fr.find((d) => norm(d.title) === norm(it.title)) ?? fr.find((d) => norm(d.title).slice(0, 30) === norm(it.title).slice(0, 30));
  return { ...it, number: f?.executive_order_number ?? null, signed: f?.signing_date ?? null, published: f?.publication_date ?? null };
}).sort((a, b) => a.posted.localeCompare(b.posted));

// Week ending Saturday (the event ticker carries that Saturday).
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function eventOf(dateStr) {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + (6 - d.getUTCDay()));
  return `KXEOWEEK-${String(d.getUTCFullYear()).slice(2)}${MON[d.getUTCMonth()]}${String(d.getUTCDate()).padStart(2, "0")}`;
}
const byEvent = new Map();
for (const o of orders) {
  const ev = eventOf(o.signed ?? etDate(o.posted));
  if (!byEvent.has(ev)) byEvent.set(ev, []);
  byEvent.get(ev).push(o);
}

// 4. Kalshi markets and tapes for those events.
async function marketsOf(ev) {
  const live = await getJson(`${KALSHI}/markets?event_ticker=${ev}&limit=100`, 650);
  if (live.markets?.length) return { src: "live", markets: live.markets };
  const hist = await getJson(`${KALSHI}/historical/markets?event_ticker=${ev}&limit=100`, 650);
  return { src: "historical", markets: hist.markets ?? [] };
}
// A market that settled near Kalshi's historical cutoff has its tape split across the two endpoints, so read both.
async function tapeOf(ticker) {
  const byId = new Map();
  for (const base of [`${KALSHI}/markets/trades`, `${KALSHI}/historical/trades`]) {
    let cursor = "";
    do {
      const j = await getJson(`${base}?ticker=${ticker}&limit=1000${cursor ? `&cursor=${cursor}` : ""}`, 650);
      for (const t of j.trades ?? []) byId.set(t.trade_id ?? `${t.created_time}|${t.count_fp ?? t.count}|${t.yes_price_dollars ?? t.yes_price}`, t);
      cursor = j.cursor ?? "";
    } while (cursor);
  }
  return [...byId.values()].map((t) => ({ ts: t.created_time, yes: Number(t.yes_price_dollars ?? t.yes_price / 100), n: Number(t.count_fp ?? t.count), side: t.taker_side }))
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

const fee = (p) => 0.07 * p * (1 - p);
const DELAYS = [0, 2, 5, 15, 60, 300];
const rows = [];
for (const [ev, list] of byEvent) {
  const mk = await cached(`markets-${ev}.json`, () => marketsOf(ev));
  if (!mk.markets.length) { console.log(`${ev}: no markets found (${list.length} orders)`); continue; }
  for (let k = 0; k < list.length; k++) {
    const o = list[k];
    // Until late November 2026 the strikes read "above k-1"; from the December 5 week they read "at least k".
    const m = mk.markets.find((x) => Number(x.floor_strike) === (x.strike_type === "greater_or_equal" ? k + 1 : k)) ??
      (k === 0 && mk.markets.length === 1 ? mk.markets[0] : null);
    if (!m) { console.log(`${ev}: no market for order ${k + 1}`); continue; }
    const tape = await cached(`tape2-${m.ticker}.json`, () => tapeOf(m.ticker));
    const t0 = Date.parse(o.posted);
    const before = tape.filter((t) => Date.parse(t.ts) < t0);
    const after = tape.filter((t) => Date.parse(t.ts) >= t0);
    const avail = DELAYS.map((d) => {
      let n = 0, cost = 0, pnl = 0;
      for (const t of after) if (Date.parse(t.ts) >= t0 + d * 1000 && t.yes < 0.95) { n += t.n; cost += t.n * t.yes; pnl += t.n * (1 - t.yes - fee(t.yes)); }
      return { delay: d, contracts: Math.round(n), cost: Math.round(cost), profit: Math.round(pnl) };
    });
    const first = after[0];
    const pre6 = before.filter((t) => Date.parse(t.ts) >= t0 - 6 * 3600_000);
    rows.push({
      order: o.number, title: o.title.slice(0, 48), posted: o.posted, signed: o.signed, market: m.ticker, result: m.result,
      lastBefore: before.at(-1)?.yes ?? null, lastBeforeAgeMin: before.length ? Math.round((t0 - Date.parse(before.at(-1).ts)) / 60000) : null,
      pre6First: pre6[0]?.yes ?? null, pre6Contracts: Math.round(pre6.reduce((s, t) => s + t.n, 0)),
      firstAfterSec: first ? +((Date.parse(first.ts) - t0) / 1000).toFixed(1) : null, firstAfterPrice: first?.yes ?? null,
      avail,
    });
  }
}
fs.writeFileSync(path.join(OUT, "eo-post-timing.json"), JSON.stringify(rows, null, 1));

console.log("order | posted (UTC) | market | result | last trade before (age) | 6h-before first price, contracts | first trade after | contracts<95c and settle profit at delay 0s / 5s / 60s / 300s");
for (const r of rows) {
  const a = (d) => { const x = r.avail.find((v) => v.delay === d); return `${x.contracts}/$${x.profit}`; };
  console.log([
    r.order ?? "?", r.posted.slice(0, 19), r.market, r.result || "open",
    `${r.lastBefore ?? "-"} (${r.lastBeforeAgeMin ?? "-"}m)`, `${r.pre6First ?? "-"}, ${r.pre6Contracts}`,
    `${r.firstAfterSec ?? "-"}s @${r.firstAfterPrice ?? "-"}`, [0, 5, 60, 300].map(a).join("  "),
  ].join(" | "));
}
const surprise = rows.filter((r) => r.result === "yes" && r.lastBefore !== null && r.lastBefore < 0.8);
const tot = (d) => surprise.reduce((s, r) => s + r.avail.find((v) => v.delay === d).profit, 0);
console.log(`\norders that decided a market: ${rows.length}; market was below 80c just before the post in ${surprise.length}`);
console.log("settle profit in trades below 95c after the post, those orders, by delay:", DELAYS.map((d) => `${d}s $${tot(d)}`).join(", "));
