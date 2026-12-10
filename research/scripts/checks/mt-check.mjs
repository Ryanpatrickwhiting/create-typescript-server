import { readFileSync } from "node:fs";
const a = JSON.parse(readFileSync("mt-score-codex.json", "utf8"));
const b = JSON.parse(readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/maker-taker/score.json", "utf8"));
console.log("top keys", Object.keys(b));
const fills = b.fills ?? b.ledger ?? [];
console.log("fills", fills.length, "sample keys", Object.keys(fills[0] ?? {}));
const prim = fills.filter((f) => f.scenario === "primary");
const sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
console.log("primary fills", prim.length, "net", sum(prim, (f) => f.net).toFixed(4), "contracts", sum(prim, (f) => f.size).toFixed(2), "pairs", new Set(prim.map((f) => f.pair)).size);
const fa = (a.fills ?? []).filter((f) => f.scenario === "primary");
console.log("codex copy primary net", sum(fa, (f) => f.net).toFixed(4), "identical ledgers", JSON.stringify(a.fills) === JSON.stringify(b.fills));
// recompute each fill's net from its own fields
let bad = 0;
for (const f of prim) {
  const hedgeProceeds = (f.hedgeFills ?? f.hedge?.fills ?? []).reduce((s, l) => s + l.price * l.size, 0);
  if (!hedgeProceeds) continue;
  const net = hedgeProceeds - f.size * f.entryPrice - (f.fees ?? 0);
  if (Math.abs(net - f.net) > 1e-6) bad++;
}
console.log("fills whose net does not equal hedge proceeds - entry - fees:", bad);
console.log(JSON.stringify(prim.sort((x, y) => y.net - x.net)[0], null, 1).slice(0, 1800));
