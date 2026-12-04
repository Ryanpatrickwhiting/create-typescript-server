// Public year-end range books and the two surrounding monthly option chains.
import path from "node:path";
import { readFile } from "node:fs/promises";
import { capture, root, deribit, kalshi } from "./capture.mjs";

const [label = "long-1", mode] = process.argv.slice(2);
const dir = path.join(root, label);
const read = async (folder, name) => JSON.parse(await readFile(path.join(root, folder, name + ".json"), "utf8"));
const symbols = ["BTC", "ETH"];
const markets = new Map();
for (const symbol of symbols) markets.set(symbol, (await read("long", "events-KX" + symbol + "Y-27JAN0100")).markets);
const monthly = (await read("discovery", "events-KXBTCMINMON-BTC-26DEC31")).markets;
const yearly = (await read("discovery", "events-KXBTCMINY-27JAN01")).markets;
const observed = [...markets.values()].flat().concat(monthly, yearly).filter(m => m.status === "active");
if (mode === "--fetch") {
  const q = new URLSearchParams();
  for (const m of observed) q.append("tickers", m.ticker);
  await Promise.all([
    capture(dir, "books", kalshi + "/markets/orderbooks?" + q),
    capture(dir, "chain", deribit + "/get_book_summary_by_currency?currency=USDC&kind=option"),
  ]);
}
const books = (await read(label, "books")).orderbooks;
const chain = (await read(label, "chain")).result;
const now = Date.parse((await read(label, "chain.meta")).received);
const target = Date.parse("2027-01-01T05:00:00Z");
const expiries = [["25DEC26", Date.parse("2026-12-25T08:00:00Z")], ["29JAN27", Date.parse("2027-01-29T08:00:00Z")]];
const rate = (await read("discovery", "sofr")).refRates[0].percentRate / 100;
const yearMs = 365 * 86400000;
const weight = (target - expiries[0][1]) / (expiries[1][1] - expiries[0][1]);
function top(ticker) {
  const book = books.find(b => b.ticker === ticker)?.orderbook_fp;
  if (!book) return;
  const yes = book.yes_dollars?.at(-1)?.map(Number);
  const no = book.no_dollars?.at(-1)?.map(Number);
  return { bid: yes?.[0], bidSize: yes?.[1], ask: no && 1 - no[0], askSize: no?.[1] };
}
function tail(symbol, boundary, code, expiry) {
  const strip = chain.filter(o => o.instrument_name.startsWith(symbol + "_USDC-" + code + "-"));
  const spot = strip[0].estimated_delivery_price;
  const cp = boundary < spot ? "P" : "C";
  const available = strip.filter(o => o.instrument_name.endsWith("-" + cp) && o.bid_price > 0 && o.ask_price >= o.bid_price)
    .map(o => ({ k: Number(o.instrument_name.split("-")[2]), mid: (o.bid_price + o.ask_price) / 2 }))
    .sort((a,b) => Math.abs(a.k - boundary) - Math.abs(b.k - boundary));
  const lower = available.find(o => o.k < boundary), upper = available.find(o => o.k > boundary);
  const third = available.find(o => o !== lower && o !== upper);
  if (!lower || !upper || !third) return;
  const nodes = [lower, upper, third].sort((a,b) => a.k - b.k);
  const [a,b,c] = nodes;
  const left = (b.mid - a.mid) / (b.k - a.k);
  const right = (c.mid - b.mid) / (c.k - b.k);
  // Derivative of the interpolating quadratic at the requested boundary.
  const slope = left + (right - left) * (2 * boundary - a.k - b.k) / (c.k - a.k);
  const digital = slope * Math.exp(rate * (expiry - now) / yearMs);
  return cp === "C" ? -digital : 1 - digital;
}
console.log("Received books and options", (await read(label, "books.meta")).received, new Date(now).toISOString());
for (const symbol of symbols) {
  const series = (await read("long", "series-KX" + symbol + "Y")).series;
  const rows = [];
  for (const m of markets.get(symbol).filter(m => m.status === "active" && m.strike_type === "between")) {
    const hi = Math.round((m.cap_strike + 0.01) * 100) / 100;
    const mass = expiries.map(([code, expiry]) => {
      const loTail = tail(symbol, m.floor_strike, code, expiry), hiTail = tail(symbol, hi, code, expiry);
      if (loTail === undefined || hiTail === undefined) return;
      const p = loTail - hiTail;
      return p >= 0 && p <= 1 && hiTail >= 0 && loTail <= 1 ? p : undefined;
    });
    if (mass.some(p => p === undefined)) continue;
    rows.push({ ticker: m.ticker, volume24h: Number(m.volume_24h_fp), ...top(m.ticker),
      dec25: mass[0], jan29: mass[1], interpolated: mass[0] * (1-weight) + mass[1] * weight });
  }
  console.log(symbol, "fees", series.fee_type, series.fee_multiplier, "eligible range estimates", rows.length);
  console.table(rows.sort((a,b) => b.volume24h - a.volume24h));
}
for (const k of [40000,45000]) {
  const a = monthly.find(m => m.cap_strike === k), b = yearly.find(m => m.cap_strike === k);
  console.log("Still-active monthly/yearly barriers", k, a?.ticker, top(a?.ticker), b?.ticker, top(b?.ticker));
}
