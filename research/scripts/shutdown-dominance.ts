// Public order books and taker fees for the declared shutdown implication.
import { pairById } from "../src/pairs/catalog.js";
import { getBook as kBook } from "../src/venues/kalshi.js";
import { getBook as pBook } from "../src/venues/polymarket.js";
import { dominanceStructure } from "../src/arb/dominance.js";
import { feeModelFor, printDominance } from "../src/arb/scan.js";

const pair = pairById("shutdown-2026dec12");
if (!pair) throw new Error("Shutdown pair missing from catalog");
const [a, b, fa, fb] = await Promise.all([
  kBook(pair.a.marketId), pBook(pair.b.marketId), feeModelFor(pair.a), feeModelFor(pair.b),
]);
console.log(`${pair.id} at ${new Date(Math.max(a.ts, b.ts)).toISOString()} (skew ${Math.abs(a.ts - b.ts)} ms)`);
console.log(`Kalshi YES ${a.yesBids[0]?.price ?? "—"}/${a.yesAsks[0]?.price ?? "—"}  Polymarket YES ${b.yesBids[0]?.price ?? "—"}/${b.yesAsks[0]?.price ?? "—"}`);
if (Math.abs(a.ts - b.ts) > 15_000) console.log("skipped (book timestamps span more than 15000 ms)");
else printDominance(dominanceStructure(pair, { book: a, fee: fa }, { book: b, fee: fb }));
