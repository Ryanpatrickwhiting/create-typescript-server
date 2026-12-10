import { readFileSync } from "node:fs";
const s = JSON.parse(readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/maker-scale/score.json", "utf8"));
const walk = (o, p = "") => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === "object" && !Array.isArray(v)) walk(v, p + k + "."); else if (!Array.isArray(v)) console.log(p + k, typeof v === "number" ? +v.toFixed(4) : v); } };
walk(s.verdict, "verdict."); walk(s.sampleCoverage, "cov.");
for (const k of ["discovery", "confirmation"]) for (const [a, b] of Object.entries(s[k])) if (!Array.isArray(b) && b && typeof b === "object") walk(b, k + "." + a + ".");
const cells = (s.discovery.selectedCells ?? s.confirmation.selectedCells).map((c) => ({ id: c.series + " " + c.band, d: c.discovery, c: c.confirmation }));
cells.sort((a, b) => (b.c?.tStat ?? -99) - (a.c?.tStat ?? -99));
for (const x of cells) console.log(x.id.padEnd(28), "disc", x.d.events, x.d.meanCents.toFixed(2), x.d.tStat.toFixed(1), "| conf ev", x.c?.events, "ct", Math.round(x.c?.contracts ?? 0), "$", Math.round(x.c?.makerPnlUsd ?? 0), "mean", x.c?.meanCents?.toFixed(2), "t", x.c?.tStat?.toFixed(2));
