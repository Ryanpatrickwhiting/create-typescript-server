// Compare historical 1m bars with live order-book snapshots taken by the collector over the same minutes.
import { loadBooks, loadBars } from "../src/lib/db.js";
import { PAIRS } from "../src/pairs/catalog.js";
import { getPriceHistory } from "../src/venues/polymarket.js";
import { getCandles } from "../src/venues/kalshi.js";
for (const id of PAIRS.filter((p) => p.a.marketId.startsWith("KXFEDDECISION-26DEC")).map((p) => p.id)) {
  const p = PAIRS.find((x) => x.id === id)!;
  const A = loadBooks("kalshi", p.a.marketId);
  const B = loadBooks("polymarket", p.b.marketId);
  if (!A.length) continue;
  const t0 = A[0].ts - 120_000, t1 = Date.now();
  const kb = await getCandles(p.a.groupId!, p.a.marketId, t0, t1, 1);
  const pb = await getPriceHistory(p.b.marketId, t0, t1, 1);
  const asof = <T extends { ts: number }>(xs: T[], t: number) => { let r: T | undefined; for (const x of xs) { if (x.ts <= t) r = x; else break; } return r; };
  let n = 0, kBidMis = 0, kAskMis = 0, pDev = 0, maxPDev = 0;
  for (const a of A) {
    const b = B.reduce((best, x) => (Math.abs(x.ts - a.ts) < Math.abs(best.ts - a.ts) ? x : best), B[0]);
    const kbar = asof(kb, a.ts), pbar = asof(pb, a.ts);
    if (!kbar || !pbar || !b) continue;
    n++;
    if (Math.abs((kbar.bidClose ?? NaN) - (a.yesBids[0]?.price ?? NaN)) > 1e-9) kBidMis++;
    if (Math.abs((kbar.askClose ?? NaN) - (a.yesAsks[0]?.price ?? NaN)) > 1e-9) kAskMis++;
    const pmid = ((b.yesBids[0]?.price ?? NaN) + (b.yesAsks[0]?.price ?? NaN)) / 2;
    const dev = Math.abs(pbar.close - pmid);
    pDev += dev; maxPDev = Math.max(maxPDev, dev);
  }
  const last = A.at(-1)!, lb = B.at(-1)!;
  console.log(`${p.a.marketId.split("-").pop()}: n=${n} kalshiBarBid≠book ${kBidMis} ask≠book ${kAskMis} | polyHist vs book mid: mean|Δ|=${(pDev / n * 100).toFixed(3)}¢ max=${(maxPDev * 100).toFixed(2)}¢ | latest K ${last.yesBids[0]?.price}/${last.yesAsks[0]?.price}  P ${lb.yesBids[0]?.price}/${lb.yesAsks[0]?.price}`);
}
