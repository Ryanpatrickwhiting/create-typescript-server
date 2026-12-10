// Independent re-score of the Test N pilot from the raw sweeps (main agent's check).
// Usage: node testn-check.mjs <data dir>
import zlib from "node:zlib";
import fs from "node:fs";

const dir = process.argv[2];
const pairsFile = JSON.parse(fs.readFileSync(dir + "/pairs.json", "utf8"));
const pairs = new Map(pairsFile.pairs.map((p) => [p.pairId, p]));
const lines = zlib.gunzipSync(fs.readFileSync(dir + "/sweeps.jsonl.gz")).toString("utf8").split("\n").filter(Boolean);

// bids: Map price(in tenths of a cent, integer) -> contracts
function novigBids(raw, outcomeId) {
  const m = new Map();
  for (const o of raw?.orders?.[outcomeId] ?? []) {
    const p = Math.round(Number(o.price) * 1000);
    const q = Number(o.qty) / 100;
    if (!(p > 0 && p < 1000) || !(q > 0)) continue;
    m.set(p, (m.get(p) ?? 0) + q);
  }
  return m;
}
function kalshiBids(raw, side) {
  const m = new Map();
  for (const lv of raw?.orderbook_fp?.[side] ?? []) {
    const p = Math.round(Number(lv[0]) * 1000);
    const q = Number(lv[1]);
    if (!(p > 0 && p < 1000) || !(q > 0)) continue;
    m.set(p, (m.get(p) ?? 0) + q);
  }
  return m;
}
// asks for an outcome = bids on the other outcome at (1 - price), cheapest first
function asksFrom(bidsOther) {
  return [...bidsOther.entries()].map(([p, q]) => ({ p: (1000 - p) / 1000, q })).sort((a, b) => a.p - b.p);
}
const best = (m) => (m.size ? Math.max(...m.keys()) / 1000 : null);

// walk both ladders in whole contracts; Kalshi fee rounded up to the cent on the whole order
function walk(nAsks, kAsks, coeff) {
  const n = nAsks.map((x) => ({ p: x.p, q: Math.floor(x.q) })).filter((x) => x.q >= 1);
  const k = kAsks.map((x) => ({ p: x.p, q: Math.floor(x.q) })).filter((x) => x.q >= 1);
  let i = 0, j = 0, size = 0, gross = 0, nFee = 0, kFeeRaw = 0;
  let bestProfit = 0, bestSize = 0;
  while (i < n.length && j < k.length) {
    const pn = n[i].p, pk = k[j].p;
    const marginal = pn + pk + coeff * pn * (1 - pn) + 0.07 * pk * (1 - pk);
    if (marginal >= 1) break;
    const q = Math.min(n[i].q, k[j].q);
    size += q; gross += q * (pn + pk); nFee += q * coeff * pn * (1 - pn); kFeeRaw += q * 0.07 * pk * (1 - pk);
    const kFee = Math.ceil(Math.round(kFeeRaw * 100 * 1e6) / 1e6) / 100;
    const profit = size - gross - nFee - kFee;
    if (profit > bestProfit) { bestProfit = profit; bestSize = size; }
    n[i].q -= q; k[j].q -= q;
    if (n[i].q === 0) i++;
    if (k[j].q === 0) j++;
  }
  return { profit: bestProfit, size: bestSize };
}

let entries = 0, valid = 0, notOk = 0, oneSided = 0;
let novigBidSumOver1 = 0, novigBidSumCount = 0, kalshiBidSumOver1 = 0;
const midDiffs = new Map(); // pairId -> list of (novig mid T0 - kalshi mid T0)
const stats = {
  pre: { n: 0, grossCross: 0, minGross: 9, minNet: 9, locks: 0, minNetAt: null },
  live: { n: 0, grossCross: 0, minGross: 9, minNet: 9, locks: 0, minNetAt: null },
};
let locksIfAlways003 = 0, bestProfitIfAlways003 = 0, locks003List = [];
const sweepsWithGross = new Set();
let firstTs = null, lastTs = null;
const lockRows = [];

for (const line of lines) {
  const s = JSON.parse(line);
  for (const e of s.entries) {
    entries++;
    if (!e.ok || !e.novigRaw || !e.kalshiRaw) { notOk++; continue; }
    const pr = pairs.get(e.pairId);
    if (!pr) throw new Error("unknown pair " + e.pairId);
    valid++;
    const ts = e.novigReceivedAtMs;
    firstTs = firstTs === null ? ts : Math.min(firstTs, ts);
    lastTs = lastTs === null ? ts : Math.max(lastTs, ts);
    const nb0 = novigBids(e.novigRaw, pr.novigOutcome0Id);
    const nb1 = novigBids(e.novigRaw, pr.novigOutcome1Id);
    const kbY = kalshiBids(e.kalshiRaw, "yes_dollars"); // bids for team 0
    const kbN = kalshiBids(e.kalshiRaw, "no_dollars"); // bids for team 1
    const b0 = best(nb0), b1 = best(nb1), by = best(kbY), bn = best(kbN);
    if (b0 !== null && b1 !== null) { novigBidSumCount++; if (b0 + b1 > 1 + 1e-9) novigBidSumOver1++; }
    if (by !== null && bn !== null && by + bn > 1 + 1e-9) kalshiBidSumOver1++;
    if (b0 !== null && b1 !== null && by !== null && bn !== null) {
      const nMid = (b0 + (1 - b1)) / 2, kMid = (by + (1 - bn)) / 2;
      if (!midDiffs.has(e.pairId)) midDiffs.set(e.pairId, []);
      midDiffs.get(e.pairId).push(nMid - kMid);
    }
    const phase = ts < pr.startsTs ? "pre" : "live";
    const coeff = phase === "pre" ? 0.03 : 0.06;
    // Direction A: team 0 on Novig (against Novig team-1 bids) + team 1 on Kalshi (NO, against YES bids)
    // Direction B: team 0 on Kalshi (YES, against NO bids) + team 1 on Novig (against Novig team-0 bids)
    const dirs = [
      { name: "A", n: asksFrom(nb1), k: asksFrom(kbY) },
      { name: "B", n: asksFrom(nb0), k: asksFrom(kbN) },
    ];
    let any = false;
    for (const d of dirs) {
      if (!d.n.length || !d.k.length) continue;
      any = true;
      const pn = d.n[0].p, pk = d.k[0].p;
      const gross = pn + pk;
      const net = gross + coeff * pn * (1 - pn) + 0.07 * pk * (1 - pk);
      const st = stats[phase];
      if (gross < 1 - 1e-9) { st.grossCross++; sweepsWithGross.add(s.sweepIndex); }
      if (gross < st.minGross) st.minGross = gross;
      if (net < st.minNet) { st.minNet = net; st.minNetAt = `${e.pairId} sweep ${s.sweepIndex} dir ${d.name} novig ${pn} kalshi ${pk}`; }
      const w = walk(d.n, d.k, coeff);
      if (w.profit > 0) { st.locks++; lockRows.push({ pair: e.pairId, sweep: s.sweepIndex, dir: d.name, phase, ...w }); }
      const w3 = walk(d.n, d.k, 0.03);
      if (w3.profit > 0) { locksIfAlways003++; bestProfitIfAlways003 = Math.max(bestProfitIfAlways003, w3.profit); locks003List.push(`${e.pairId} s${s.sweepIndex} ${phase} $${w3.profit.toFixed(2)} x${w3.size}`); }
    }
    if (any) stats[phase].n++; else oneSided++;
  }
}

console.log("sweeps", lines.length, "entries", entries, "valid", valid, "not ok", notOk, "no two-sided direction", oneSided);
console.log("first reading", new Date(firstTs).toISOString(), "last", new Date(lastTs).toISOString());
console.log("Novig: best bid team0 + best bid team1 > 1 in", novigBidSumOver1, "of", novigBidSumCount, "(expected 0 if the lists are bids)");
console.log("Kalshi: best yes bid + best no bid > 1 in", kalshiBidSumOver1);
for (const ph of ["pre", "live"]) {
  const st = stats[ph];
  console.log(ph, "snapshots", st.n, "direction-level gross crosses", st.grossCross, "min gross", st.minGross.toFixed(4), "min net", st.minNet.toFixed(6), "locks", st.locks, "|", st.minNetAt);
}
console.log("sweeps with a gross cross", sweepsWithGross.size);
console.log("locks (time-based fee)", lockRows.length, JSON.stringify(lockRows));
console.log("locks if Novig charged 0.03 always (not the rule)", locksIfAlways003, "best $", bestProfitIfAlways003.toFixed(2), locks003List.join("; "));
// orientation check: Novig mid for team 0 against Kalshi mid for team 0
let worst = [];
for (const [id, arr] of midDiffs) {
  const sorted = [...arr].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  const maxAbs = Math.max(...arr.map(Math.abs));
  worst.push({ id, med, maxAbs, n: arr.length });
}
worst.sort((a, b) => Math.abs(b.med) - Math.abs(a.med));
console.log("pairs with mids", worst.length, "largest |median mid gap|:", worst.slice(0, 5).map((w) => `${w.id} ${w.med.toFixed(4)} (max ${w.maxAbs.toFixed(3)}, n ${w.n})`).join("; "));
// names
for (const p of pairsFile.pairs) {
  console.log(`${p.pairId} | novig0=${p.novigOutcome0Name} novig1=${p.novigOutcome1Name} | kalshi ${p.kalshiTicker} (${p.kalshiTeam0SubTitle}) | ${p.ruleComparison?.kalshiRulesPrimary0?.slice(0, 60)}`);
}
