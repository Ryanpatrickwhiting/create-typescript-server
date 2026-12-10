// Spot check: for each paired game still open on Kalshi, is buying a team through the
// complement ticker's YES ever cheaper than through the recorded ticker's NO (and vice versa)?
// Usage: node testn-complement.mjs <data dir> <rounds> <out file>
import fs from "node:fs";
const dir = process.argv[2];
const rounds = Number(process.argv[3] ?? 2);
const out = process.argv[4];
const pairs = JSON.parse(fs.readFileSync(dir + "/pairs.json", "utf8")).pairs;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0, requests = 0;
async function book(ticker) {
  const wait = last + 1250 - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  requests++;
  const r = await fetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(ticker)}/orderbook`, {
    headers: { "user-agent": "research-readonly/1.0", accept: "application/json" },
  });
  if (r.status === 429) throw new Error("429, stopping");
  if (!r.ok) return null;
  const j = await r.json();
  const side = (name) => {
    let bestP = null, q = 0;
    for (const lv of j?.orderbook_fp?.[name] ?? []) {
      const p = Math.round(Number(lv[0]) * 1000), s = Number(lv[1]);
      if (!(s > 0)) continue;
      if (bestP === null || p > bestP) { bestP = p; q = s; }
    }
    return bestP === null ? null : { p: bestP / 1000, q };
  };
  return { yesBid: side("yes_dollars"), noBid: side("no_dollars") };
}
const rows = [];
for (let r = 0; r < rounds; r++) {
  for (const p of pairs) {
    const a = await book(p.kalshiTicker);
    const b = await book(p.kalshiComplementTicker);
    if (!a || !b) continue;
    // ask for team 0: recorded ticker YES ask = 1 - noBid(a); complement NO ask = 1 - yesBid(b)
    // ask for team 1: recorded ticker NO ask = 1 - yesBid(a); complement YES ask = 1 - noBid(b)
    const t0rec = a.noBid ? 1 - a.noBid.p : null, t0comp = b.yesBid ? 1 - b.yesBid.p : null;
    const t1rec = a.yesBid ? 1 - a.yesBid.p : null, t1comp = b.noBid ? 1 - b.noBid.p : null;
    rows.push({ at: new Date().toISOString(), pair: p.pairId, live: Date.now() >= p.startsTs, t0rec, t0comp, t1rec, t1comp,
      t0compQty: b.yesBid?.q ?? null, t1compQty: b.noBid?.q ?? null });
  }
}
fs.writeFileSync(out, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
let n = 0, cheaper = 0, cheaperBy = [], same = 0, dearer = 0;
for (const x of rows) {
  for (const [rec, comp] of [[x.t0rec, x.t0comp], [x.t1rec, x.t1comp]]) {
    if (rec === null || comp === null) continue;
    n++;
    const d = Math.round((rec - comp) * 1000) / 1000;
    if (d > 1e-9) { cheaper++; cheaperBy.push(d); } else if (d < -1e-9) dearer++; else same++;
  }
}
cheaperBy.sort((a, b) => a - b);
console.log("requests", requests, "rows", rows.length, "side comparisons", n);
console.log("complement cheaper", cheaper, "same", same, "complement dearer", dearer);
console.log("cheaper by (dollars): min", cheaperBy[0], "median", cheaperBy[Math.floor(cheaperBy.length / 2)], "max", cheaperBy[cheaperBy.length - 1]);
const hist = {};
for (const d of cheaperBy) hist[d.toFixed(3)] = (hist[d.toFixed(3)] ?? 0) + 1;
console.log(JSON.stringify(hist));
