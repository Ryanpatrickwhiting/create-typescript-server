// Independent recomputation of Test F from the per-market minute data, written before seeing any result.
// Usage: node testf-check.mjs <candles.jsonl> [--pre] [--band lo hi cap] [--instant]
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
const file = args[0];
const bandIdx = args.indexOf("--band");
const LO = bandIdx >= 0 ? Number(args[bandIdx + 1]) : 0.85;
const HI = bandIdx >= 0 ? Number(args[bandIdx + 2]) : 0.94;
const CAP = bandIdx >= 0 ? Number(args[bandIdx + 3]) : 0.96;
const INSTANT = args.includes("--instant");
const PRE = args.includes("--pre");
const eps = 1e-9;
const rows = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const arrKey = Object.keys(rows[0]).find((k) => Array.isArray(rows[0][k]) && Array.isArray(rows[0][k][0]));
console.log("markets", rows.length, "| keys", Object.keys(rows[0]).join(","), "| candle array:", arrKey, "| first candle", JSON.stringify(rows[0][arrKey][0]));
const fee = (p) => Math.ceil(7 * p * (1 - p) * 100 - eps) / 100 / 100; // dollars per contract, on a 100-lot
const entries = [];
let noCandles = 0;
for (const r of rows) {
  const cs = r[arrKey];
  if (!cs?.length) { noCandles++; continue; }
  const by = new Map(cs.map((c) => [c[0], c]));
  const first = cs[0][0];
  const lastUsable = Math.floor(Date.parse(r.closeTime) / 1000 / 60) * 60; // last minute ending at or before the close
  const start = typeof r.scheduledStartUtc === "number" ? (r.scheduledStartUtc > 1e11 ? r.scheduledStartUtc / 1000 : r.scheduledStartUtc) : Math.floor(Date.parse(r.scheduledStartUtc) / 1000);
  if (!Number.isFinite(start)) throw new Error("bad start " + r.ticker);
  let bid = null, ask = null;
  let done = false;
  for (let t = first; t <= lastUsable && !done; t += 60) {
    const c = by.get(t);
    if (c) { bid = c[1]; ask = c[2]; }
    if (bid === null || ask === null) continue;
    const live = t - 60 >= start; // the whole minute is at or after the scheduled start
    if (PRE ? live : !live) continue;
    if (!(ask >= LO - eps && ask <= HI + eps && bid > 0 && bid >= ask - 0.05 - eps)) continue;
    let price;
    if (INSTANT) price = ask;
    else {
      const n = t + 60;
      if (n > lastUsable) break; // no minute t+1 before the close
      const cn = by.get(n);
      price = cn ? cn[3] : ask; // highest ask of the next minute; a missing minute carries the ask
      if (!(price <= CAP + eps)) continue; // no trade; wait for the next signal
    }
    const win = r.result === "yes" ? 1 : 0;
    entries.push({ series: r.series, match: r.match, ticker: r.ticker, t, price, win, x: win - price - fee(price) });
    done = true;
  }
}
const stat = (es) => {
  const n = es.length;
  if (!n) return "none";
  const mean = es.reduce((a, e) => a + e.x, 0) / n;
  const g = new Map();
  for (const e of es) g.set(e.match, (g.get(e.match) ?? 0) + (e.x - mean));
  const G = g.size;
  const se = Math.sqrt((G / (G - 1)) * [...g.values()].reduce((a, v) => a + v * v, 0)) / n;
  return `entries ${n} matches ${G} win ${(100 * es.filter((e) => e.win).length / n).toFixed(1)}% mean entry ${(100 * es.reduce((a, e) => a + e.price, 0) / n).toFixed(2)}c mean result ${(100 * mean).toFixed(3)}c t ${(mean / se).toFixed(2)}`;
};
console.log(`band ${LO}-${HI} cap ${CAP} ${INSTANT ? "instant" : "slow"} ${PRE ? "pre-start" : "live"} | no-candle markets ${noCandles}`);
console.log("all   :", stat(entries));
for (const s of [...new Set(entries.map((e) => e.series))]) console.log(s.padEnd(6), ":", stat(entries.filter((e) => e.series === s)));
console.log("first 3:", entries.slice(0, 3).map((e) => `${e.ticker} ${new Date(e.t * 1000).toISOString()} @${e.price} win ${e.win}`).join(" | "));
