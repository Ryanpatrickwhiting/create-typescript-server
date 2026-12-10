// Read-only cross-check of the game-lag score, written without the rules module, plus two post hoc descriptions:
// the taker side of the entry trades, and a placebo that applies the same measurement 48 hours before each close.
// Usage: node gamelag-check.mjs <data dir>
import fs from "node:fs";
import path from "node:path";
const dir = process.argv[2];
const games = JSON.parse(fs.readFileSync(path.join(dir, "games.json"), "utf8")).markets;
const tapes = new Map();
for (const f of fs.readdirSync(path.join(dir, "tapes"))) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, "tapes", f), "utf8"));
  tapes.set(j.ticker.split("-").pop(), j.trades.slice().sort((a, b) => a.ts - b.ts));
}
const fee = (p) => 0.07 * p * (1 - p);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
function measure(shiftMs) {
  const drifts = [], nets = [], entrySide = { with: 0, against: 0 };
  let notEligible = 0, noEntry = 0, noExit = 0;
  for (const g of games) {
    if (g.result !== "yes" && g.result !== "no") continue;
    const dir1 = g.result === "yes" ? 1 : -1;
    const T = Date.parse(g.close) + shiftMs;
    const tr = tapes.get(g.ticker.split("-").pop());
    const before = tr.filter((t) => t.ts < T).at(-1);
    if (!before || before.yes < 0.05 - 1e-9 || before.yes > 0.95 + 1e-9) { notEligible++; continue; }
    const entry = tr.find((t) => t.ts >= T + 60_000 && t.ts <= T + 60_000 + 1_800_000);
    if (!entry || entry.yes < 0.05 - 1e-9 || entry.yes > 0.95 + 1e-9) { noEntry++; continue; }
    const exit = tr.filter((t) => t.ts > entry.ts && t.ts <= T + 86_400_000).at(-1);
    if (!exit) { noExit++; continue; }
    const d = dir1 * (exit.yes - entry.yes);
    drifts.push(d);
    nets.push(d - fee(entry.yes) - fee(exit.yes) - 0.01);
    // a taker buying yes after a win, or buying no after a loss, trades with the result
    if ((entry.taker === "yes") === (dir1 === 1)) entrySide.with++; else entrySide.against++;
  }
  return { scored: drifts.length, notEligible, noEntry, noExit, meanDrift: +mean(drifts).toFixed(4), meanNet: +mean(nets).toFixed(4), entryTakerWithResult: entrySide.with, entryTakerAgainst: entrySide.against };
}
console.log("at the close:        ", JSON.stringify(measure(0)));
console.log("placebo, 48 h before:", JSON.stringify(measure(-48 * 3_600_000)));
console.log("placebo, 72 h before:", JSON.stringify(measure(-72 * 3_600_000)));
