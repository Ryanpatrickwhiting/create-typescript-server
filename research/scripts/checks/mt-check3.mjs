import { readFileSync } from "node:fs";
const b = JSON.parse(readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/maker-taker/score.json", "utf8"));
for (const sc of ["primary", "rebate"]) {
  const fs = b.fills.filter((f) => f.scenario === sc);
  let net = 0, ct = 0, capNet = 0, capCt = 0, through = 0, throughCt = 0;
  for (const f of fs) {
    net += f.net; ct += f.size;
    const s = f.rule === "through" ? Math.min(f.size, f.tradeSize) : f.size;
    if (f.rule === "through") { through++; throughCt += f.size; }
    capNet += f.net * (s / f.size); capCt += s;
  }
  console.log(sc, "fills", fs.length, "net", net.toFixed(2), "contracts", ct.toFixed(0), "| through fills", through, "contracts", throughCt.toFixed(0), "| capped at the print's size: net", capNet.toFixed(2), "contracts", capCt.toFixed(0));
  const rules = {}; for (const f of fs) rules[f.rule] = (rules[f.rule] ?? 0) + 1; console.log("  rules", rules);
}
