// Deep local audit of cached mve-combos.json (zero network calls):
// 1. Resting YES bid vs independence product of live legs (can you profitably sell into resting parlay bids?)
// 2. Settled MVE date range, collection breakdown, leg-count distribution, prevBid/prevAsk vs last price, and
//    date/cluster concentration (checking if 2,400 settled parlays are mostly from one single day/slate!).
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/gemini/mve-combos.json", "utf8"));

console.log("=== 1. OPEN MVE BID vs INDEPENDENCE PRODUCT (101 bid-quoted combos) ===");
const bidRatios = [];
for (const m of data.openQuoted) {
  const cb = data.books[m.ticker];
  if (!cb || !cb.yesBids.length) continue;
  const comboBid = cb.yesBids[0].price;
  const comboBidSz = cb.yesBids[0].size;
  const legs = m.mve_selected_legs || [];
  let prodMid = 1, prodBid = 1, prodAsk = 1, ok = true;
  const events = new Set();
  for (const leg of legs) {
    const lb = data.books[leg.market_ticker];
    if (!lb) { ok = false; break; }
    events.add(leg.event_ticker);
    const yb = lb.yesBids[0]?.price ?? 0;
    const ya = lb.yesAsks[0]?.price ?? 1;
    const eb = leg.side === "yes" ? yb : 1 - ya;
    const ea = leg.side === "yes" ? ya : 1 - yb;
    const em = (eb + ea) / 2;
    prodMid *= em;
    prodBid *= eb;
    prodAsk *= ea;
  }
  if (!ok) continue;
  const sameGame = events.size < legs.length;
  bidRatios.push({
    ticker: m.ticker, legs: legs.length, distinctEvents: events.size, sameGame,
    comboBid, comboBidSz, prodMid, prodAsk, ratio: prodMid > 0 ? comboBid / prodMid : NaN,
    evIfIndepNo: (1 - prodMid) - (1 - comboBid) - 0.07 * comboBid * (1 - comboBid), // = comboBid - prodMid - fee
    title: String(m.title || "").slice(0, 70),
  });
}

const indepOnly = bidRatios.filter(r => !r.sameGame && r.prodMid >= 0.005);
const allValid = bidRatios.filter(r => r.prodMid >= 0.005);
const q = (arr, p) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : NaN;
const sortedAll = allValid.map(r => r.ratio).sort((a, b) => a - b);
const sortedInd = indepOnly.map(r => r.ratio).sort((a, b) => a - b);
console.log(`All bid-quoted (prodMid>=0.5c, n=${sortedAll.length}): p25=${q(sortedAll, 0.25).toFixed(2)}x, median=${q(sortedAll, 0.5).toFixed(2)}x, p75=${q(sortedAll, 0.75).toFixed(2)}x, max=${q(sortedAll, 1).toFixed(2)}x`);
console.log(`Cross-game only (no same-game corr, n=${sortedInd.length}): p25=${q(sortedInd, 0.25).toFixed(2)}x, median=${q(sortedInd, 0.5).toFixed(2)}x, p75=${q(sortedInd, 0.75).toFixed(2)}x, max=${q(sortedInd, 1).toFixed(2)}x`);
console.log(`Cross-game combos where comboBid > prodMid + fee: ${indepOnly.filter(r => r.evIfIndepNo > 0).length} / ${indepOnly.length}`);
console.log("\nTop 10 cross-game bid-quoted combos by (comboBid - prodMid - fee):");
for (const r of indepOnly.sort((a, b) => b.evIfIndepNo - a.evIfIndepNo).slice(0, 10)) {
  console.log(`  ${r.ticker} (${r.legs}L/${r.distinctEvents}ev) bid=${r.comboBid.toFixed(4)} x${r.comboBidSz} | prodMid=${r.prodMid.toFixed(4)} (${r.ratio.toFixed(2)}x) | estNoEV=${(r.evIfIndepNo*100).toFixed(2)}c | ${r.title}`);
}

console.log("\n=== 2. SETTLED MVE PARLAYS AUDIT (n=" + data.settled.length + ") ===");
const byDate = new Map();
const byCol = new Map();
const byHour = new Map();
let withPrevBid = 0, withPrevAsk = 0, lastEqPrevAsk = 0, lastEqPrevBid = 0, prevBidZero = 0;
for (const m of data.settled) {
  const d = String(m.close || "").slice(0, 10);
  const h = String(m.close || "").slice(0, 13);
  byDate.set(d, (byDate.get(d) || 0) + 1);
  byHour.set(h, (byHour.get(h) || 0) + 1);
  byCol.set(m.mve_collection_ticker, (byCol.get(m.mve_collection_ticker) || 0) + 1);
  if (m.prevBid > 0) withPrevBid++; else prevBidZero++;
  if (m.prevAsk > 0 && m.prevAsk < 1) withPrevAsk++;
  if (Math.abs(m.last - m.prevAsk) < 1e-6) lastEqPrevAsk++;
  if (Math.abs(m.last - m.prevBid) < 1e-6) lastEqPrevBid++;
}
console.log("By close date:", [...byDate.entries()].sort());
console.log("Top 10 close hours:", [...byHour.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10));
console.log("By collection:", [...byCol.entries()]);
console.log(`prevBid>0: ${withPrevBid}, prevBid==0: ${prevBidZero}, prevAsk in (0,1): ${withPrevAsk}`);
console.log(`last == prevAsk: ${lastEqPrevAsk}, last == prevBid: ${lastEqPrevBid}`);

// Check crypto-target parlays vs sports parlays in settled sample
const cryptoTarget = data.settled.filter(m => /Target [Pp]rice/i.test(m.title));
const sportsParlay = data.settled.filter(m => !/Target [Pp]rice/i.test(m.title));
for (const [label, arr] of [["Crypto-target MVEs", cryptoTarget], ["Non-crypto (sports) MVEs", sportsParlay]]) {
  if (!arr.length) continue;
  const w = arr.filter(m => m.result === "yes").length;
  const avgL = arr.reduce((s, m) => s + (Number.isFinite(m.last) ? m.last : 0), 0) / arr.length;
  console.log(`  ${label}: n=${arr.length}, YES win=${(w/arr.length*100).toFixed(2)}% vs avgLast=${(avgL*100).toFixed(2)}%`);
}
