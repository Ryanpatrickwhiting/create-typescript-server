import path from "node:path";
import { readFile } from "node:fs/promises";
import { capture, kalshi, root } from "./capture.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";
import { findArb, topOfBookEdges } from "../../src/arb/engine.ts";

const [label, mode] = process.argv.slice(2);
const dir = path.join(root, label);
const sides = { HIKEGT25: "H26", HIKE25: "H25", MAINTAIN: "H0", CUT25: "C25", CUTGT25: "C26" };
const series = JSON.parse(await readFile(path.join(root, "discovery/series-KXFEDDECISION.json"))).series;
const kFees = kalshiFeeModel({ feeType: series.fee_type, feeMultiplier: series.fee_multiplier });
// Both schedules round up to a cent in this conservative per-order calculation.
const gFees = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
for (const [g, k] of Object.entries(sides)) {
  const kt = "KXFEDDECISION-26DEC-" + k;
  const gt = "GEMI-FED261211-" + g;
  if (mode === "--fetch") await Promise.all([
    capture(dir, kt, kalshi + "/markets/" + kt + "/orderbook?depth=10"),
    capture(dir, gt, "https://api.gemini.com/v1/book/" + gt + "?limit_bids=10&limit_asks=10"),
  ]);
  const read = async name => JSON.parse(await readFile(path.join(dir, name + ".json")));
  const [[gb, gm], [kb, km]] = await Promise.all([gt, kt].map(t => Promise.all([read(t), read(t + ".meta")])));
  const gLevel = a => a.map(l => ({ price: Number(l.price), size: Number(l.amount) }));
  const kBook = { ts: Date.parse(km.received), yesBids: (kb.orderbook_fp.yes_dollars ?? []).map(([p, n]) => ({ price: Number(p), size: Number(n) })),
    yesAsks: (kb.orderbook_fp.no_dollars ?? []).map(([p, n]) => ({ price: 1 - Number(p), size: Number(n) })) };
  const gBook = { ts: Date.parse(gm.received), yesBids: gLevel(gb.bids), yesAsks: gLevel(gb.asks) };
  const pair = { a: {}, b: {}, settlesAt: Date.parse("2026-12-11T05:00:00Z") };
  const result = findArb(pair, kBook, gBook, kFees, gFees, { maxSkewMs: 1000 });
  if (g === "HIKE25") {
    const bidK = Math.max(...kBook.yesBids.map(l => l.price)), askK = Math.min(...kBook.yesAsks.map(l => l.price));
    const bidG = Math.max(...gBook.yesBids.map(l => l.price)), askG = Math.min(...gBook.yesAsks.map(l => l.price));
    for (const [kPrice, gPrice] of [[askK, 1-bidG], [1-bidK, askG]]) {
      const quantity = 100, kalshiFee = kFees.fee(kPrice, quantity, "taker"), geminiFee = gFees.fee(gPrice, quantity, "taker");
      console.log("H25 per 100 pairs at top", { kPrice, gPrice, kalshiFee, geminiFee,
        net: quantity * (1 - kPrice - gPrice) - kalshiFee - geminiFee });
    }
  }
  console.log(kt, gm.received, gm.age, gb.bids?.[0], gb.asks?.[0], kb.orderbook_fp.yes_dollars?.at(-1),
    kb.orderbook_fp.no_dollars?.at(-1), topOfBookEdges(pair, kBook, gBook), result);
}
