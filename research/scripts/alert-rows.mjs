// Lists scan observations at or above the alert thresholds (net >= $20 and annualized >= 15%), per pair:
// how many snapshots, first and last time, and the best fill. Reads the database read-only.
//   node scripts/alert-rows.mjs <db> [minNet=20] [minAnnualized=0.15]
import { DatabaseSync } from "node:sqlite";
const [dbPath, minNet = "20", minAnn = "0.15"] = process.argv.slice(2);
const db = new DatabaseSync(dbPath, { readOnly: true });
const iso = (t) => new Date(t).toISOString().slice(0, 16).replace("T", " ");
const pairs = db
  .prepare(
    "SELECT pair_id, COUNT(*) n, MIN(ts) a, MAX(ts) b, MAX(net_profit) best FROM arb_observations WHERE net_profit >= ? AND annualized_return >= ? GROUP BY pair_id ORDER BY best DESC",
  )
  .all(Number(minNet), Number(minAnn));
if (!pairs.length) console.log("no observation at or above the thresholds");
for (const p of pairs) {
  const r = db
    .prepare(
      "SELECT ts, direction, contracts, cost, fees, net_profit, net_return, annualized_return, detail FROM arb_observations WHERE pair_id = ? AND net_profit >= ? AND annualized_return >= ? ORDER BY net_profit DESC LIMIT 1",
    )
    .get(p.pair_id, Number(minNet), Number(minAnn));
  console.log(
    `${p.pair_id}: ${p.n} snapshots above thresholds, ${iso(p.a)} to ${iso(p.b)} UTC; best $${r.net_profit.toFixed(2)} at ${iso(r.ts)} on ${Math.round(r.contracts)} contracts, cost $${r.cost.toFixed(0)}, ${(r.net_return * 100).toFixed(2)}%, ${(r.annualized_return * 100).toFixed(1)}% a year, ${r.direction}`,
  );
  if (r.detail) console.log("   ", String(r.detail).slice(0, 300));
}
// Also the largest net fills regardless of annualized return, for context.
console.log("\nlargest net fill per pair (any annualized return), top 12:");
for (const r of db
  .prepare(
    "SELECT pair_id, MAX(net_profit) best, ts, contracts, cost, annualized_return, direction FROM arb_observations GROUP BY pair_id ORDER BY best DESC LIMIT 12",
  )
  .all())
  console.log(
    `  ${r.pair_id.padEnd(36)} $${r.best.toFixed(2).padStart(8)} at ${iso(r.ts)} on ${Math.round(r.contracts)} contracts, cost $${r.cost.toFixed(0)}, ${r.annualized_return == null ? "n/a" : (r.annualized_return * 100).toFixed(1) + "% a year"}, ${r.direction}`,
  );
