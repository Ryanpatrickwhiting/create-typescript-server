// Live depth-aware check of the shutdown dominance trade: buy Kalshi NO (shut at 10am Dec 12) + buy Polymarket YES
// (shutdown starts by Dec 12). Payoff >= $1 in every state except a shutdown Kalshi counts but Polymarket doesn't
// (judged essentially impossible); $2 if Polymarket YES and Kalshi NO. The engine assumes a $1 payoff, so its
// numbers are the guaranteed floor; the $2 state is extra upside.
import { pairById } from "../src/pairs/catalog.js";
import { getBook as kBook } from "../src/venues/kalshi.js";
import { getBook as pBook } from "../src/venues/polymarket.js";
import { evaluateDirection, topOfBookEdges } from "../src/arb/engine.js";
import { feeModelFor } from "../src/arb/scan.js";

const p = pairById("shutdown-2026dec12");
if (!p) throw new Error("pair not found");
const [a, b] = await Promise.all([kBook(p.a.marketId), pBook(p.b.marketId)]);
const [fa, fb] = await Promise.all([feeModelFor(p.a), feeModelFor(p.b)]);
console.log(`Kalshi YES ${a.yesBids[0]?.price}/${a.yesAsks[0]?.price}  Polymarket YES ${b.yesBids[0]?.price}/${b.yesAsks[0]?.price}  at ${new Date().toISOString()}`);
console.log("top-of-book gross edges:", topOfBookEdges(p, a, b));
const f = evaluateDirection("noA_yesB", p, a, b, fa, fb, { maxSkewMs: 15_000 });
if (!f) console.log("no positive guaranteed-floor fill right now");
else
  console.log(
    `floor-arb: ${f.contracts.toFixed(0)} contracts, cost ${f.cost.toFixed(2)} USD, fees ${f.fees.toFixed(2)} USD, guaranteed net >= ${f.netProfit.toFixed(2)} USD (${(f.netReturn * 100).toFixed(2)}%, ${f.daysToSettlement.toFixed(1)}d), plus 1 USD/contract extra if Polymarket YES and Kalshi NO`,
  );
