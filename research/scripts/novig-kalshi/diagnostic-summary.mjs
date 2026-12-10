// Summarise the both-ticker diagnostic (main agent).
// Usage: node scripts/novig-kalshi/diagnostic-summary.mjs <data dir>
import fs from "node:fs";
const dir = process.argv[2] + "/diagnostic";
const rd = (f) => fs.readFileSync(dir + "/" + f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const snaps = rd("snapshots.jsonl");
const cands = rd("candidates.jsonl");
const games = new Set(snaps.map((s) => s.pair));
const pre = snaps.filter((s) => !s.live).length;
console.log("snapshots", snaps.length, "games", games.size, "before start", pre, "after start", snaps.length - pre);
console.log("first", snaps[0].at, "last", snaps[snaps.length - 1].at);
let bothLock = 0, oneLock = 0, minNetBoth = 9, minNetOne = 9;
const net = (t, coeff) => t.novig + t.kalshi + coeff * t.novig * (1 - t.novig) + 0.07 * t.kalshi * (1 - t.kalshi);
let improved = 0, dirs = 0;
for (const s of snaps) {
  let b = false, o = false;
  for (const d of ["A", "B"]) {
    const x = s[d];
    if (x.both.profit > 0) b = true;
    if (x.one.profit > 0) o = true;
    if (x.both.top && x.one.top) {
      dirs++;
      const nb = net(x.both.top, s.coeff), no = net(x.one.top, s.coeff);
      minNetBoth = Math.min(minNetBoth, nb); minNetOne = Math.min(minNetOne, no);
      if (x.both.top.kalshi < x.one.top.kalshi - 1e-9) improved++;
    }
  }
  if (b) bothLock++;
  if (o) oneLock++;
}
console.log("snapshots with a lock at the first reading: both tickers", bothLock, "one ticker", oneLock);
console.log("directions where the second ticker gave a cheaper best Kalshi price:", improved, "of", dirs);
console.log("smallest cost after fees at the best prices: both tickers", minNetBoth.toFixed(4), "one ticker", minNetOne.toFixed(4));
const bestK = (book, side) => {
  let b = null;
  for (const lv of book?.orderbook_fp?.[side] ?? []) { const p = Number(lv[0]); if (Number(lv[1]) > 0 && (b === null || p > b)) b = p; }
  return b;
};
const bestN = (raw) => Object.fromEntries(Object.entries(raw?.orders ?? {}).map(([id, arr]) => [id.slice(-4), Math.max(...arr.map((o) => Number(o.price)), 0)]));
for (const c of cands) {
  console.log(`\n${c.read1At} ${c.pair} dir ${c.dir} ${c.live ? "live" : "before start"}: read 1 $${c.read1.both.profit.toFixed(2)} on ${c.read1.both.size} (one ticker $${c.read1.one.profit.toFixed(2)}), top novig ${c.read1.both.top?.novig} kalshi ${c.read1.both.top?.kalshi}`);
  console.log(`  -> ${c.outcome}; delay ${c.delayMs} ms; seq ${c.seq1} -> ${c.seq2}; read 2 top novig ${c.read2?.both.top?.novig} kalshi ${c.read2?.both.top?.kalshi}`);
  if (c.raw1 && c.raw2) {
    console.log("  novig best bids  read1", JSON.stringify(bestN(c.raw1.novig)), "read2", JSON.stringify(bestN(c.raw2.novig)));
    console.log("  kalshi t0 yes/no bid read1", bestK(c.raw1.k0, "yes_dollars"), bestK(c.raw1.k0, "no_dollars"), "read2", bestK(c.raw2.k0, "yes_dollars"), bestK(c.raw2.k0, "no_dollars"));
    console.log("  kalshi t1 yes/no bid read1", bestK(c.raw1.k1, "yes_dollars"), bestK(c.raw1.k1, "no_dollars"), "read2", bestK(c.raw2.k1, "yes_dollars"), bestK(c.raw2.k1, "no_dollars"));
  }
}
