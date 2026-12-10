// Read-only hand check of one Test D signal and one Test S month from raw files, without the rules module.
// Usage: node nowcast-handcheck.mjs <data dir>
import fs from "node:fs";
import path from "node:path";
const dir = process.argv[2];
const score = JSON.parse(fs.readFileSync(path.join(dir, "score.json"), "utf8"));
const sig = score.testD.signals.find((s) => s.month === "2026-10") ?? score.testD.signals.at(-1);
console.log("scored signal:", JSON.stringify(sig));
const arr = JSON.parse(fs.readFileSync(path.join(dir, "nowcast_month.json"), "utf8").replace(/^﻿/, ""));
const [y, m] = sig.month.split("-").map(Number);
const chart = arr.find((c) => c.chart.subcaption === `${y}-${m}`);
const labels = chart.categories[0].category.filter((c) => !c.vline).map((c) => c.label);
const vals = chart.dataset.find((d) => d.seriesname === "CPI Inflation").data.map((d) => d.value);
const mmdd = sig.date.slice(5).replace("-", "/");
const i = labels.indexOf(mmdd);
console.log("nowcast on", labels[i - 1], "=", vals[i - 1], "| on", labels[i], "=", vals[i], "| change", (Number(vals[i]) - Number(vals[i - 1])).toFixed(4));
const markets = JSON.parse(fs.readFileSync(path.join(dir, "markets.json"), "utf8")).markets;
const mon = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][m - 1];
const ev = markets.filter((k) => k.event.endsWith(`-${String(y).slice(2)}${mon}`) && (k.result === "yes" || k.result === "no"));
const strikes = ev.map((k) => ({ ticker: k.ticker, x: k.floor ?? Number((k.sub ?? "").match(/-?\d+(\.\d+)?/)?.[0]), close: k.close, result: k.result })).sort((a, b) => a.x - b.x);
console.log("strikes:", strikes.map((s) => s.x).join(" "), "| close", strikes[0].close);
const near = strikes.reduce((best, s) => (Math.abs(s.x + 0.05 - Number(vals[i])) < Math.abs(best.x + 0.05 - Number(vals[i])) - 1e-12 ? s : best));
console.log("nearest strike by hand:", near.x, near.ticker);
// 10:30 Eastern on the signal date: October is daylight time (UTC-4), November to March standard (UTC-5)
const T = Date.parse(`${sig.date}T14:30:00Z`);
console.log("T assumed (UTC-4):", new Date(T).toISOString());
const trades = JSON.parse(fs.readFileSync(path.join(dir, "tapes", `${near.ticker}.json`), "utf8")).trades;
const before = trades.filter((t) => t.ts < T).at(-1);
const entry = trades.find((t) => t.ts >= T && t.ts <= T + 6 * 3_600_000);
const exit = trades.filter((t) => entry && t.ts > entry.ts && t.ts <= T + 48 * 3_600_000 && t.ts < Date.parse(near.close)).at(-1);
const show = (t) => (t ? `${new Date(t.ts).toISOString()} yes ${t.yes}` : "none");
console.log("last before:", show(before), "| entry:", show(entry), "| exit:", show(exit));
if (entry && exit) {
  const dir1 = Number(vals[i]) > Number(vals[i - 1]) ? 1 : -1;
  const drift = dir1 * (exit.yes - entry.yes);
  const fee = (p) => 0.07 * p * (1 - p);
  console.log("drift by hand", drift.toFixed(4), "net by hand", (drift - fee(entry.yes) - fee(exit.yes) - 0.01).toFixed(4));
}
