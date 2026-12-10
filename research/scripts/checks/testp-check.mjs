// Independent recomputation of Test P from Codex's saved tape pages and market records.
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const D = "C:/Users/Ryanp/Projects/research-ideas-data/parlay-test/";
const gz = (p) => JSON.parse(gunzipSync(readFileSync(p)).toString("utf8"));
const windows = JSON.parse(readFileSync(D + "windows.json", "utf8"));
// window sanity: 57 days x 4 blocks, each 20 s, inside its six-hour block
const days = new Set(windows.map((w) => w.day));
let badWin = 0;
for (const w of windows) {
  const d0 = Date.parse(w.day + "T00:00:00Z") / 1000;
  if (w.end - w.start !== 20 || w.start < d0 + w.block * 21600 || w.end > d0 + (w.block + 1) * 21600 || (w.start - d0) % 20 !== 0) badWin++;
}
console.log("windows", windows.length, "days", days.size, [...days].sort()[0], [...days].sort().at(-1), "bad windows", badWin);
const markets = new Map();
for (const f of readdirSync(D + "markets")) for (const r of gz(D + "markets/" + f).records) markets.set(r.ticker, r);
const trades = new Map();
let incomplete = 0, outside = 0, nonMve = 0;
for (const w of windows) {
  const dir = D + "tape/" + w.start + "/";
  const files = readdirSync(dir).sort();
  let lastNext = "x";
  for (const f of files) {
    const p = gz(dir + f);
    lastNext = p.next;
    for (const t of p.trades) {
      const ts = Date.parse(t.created_time) / 1000;
      if (!(ts >= w.start && ts < w.end)) { outside++; continue; }
      if (!t.ticker.startsWith("KXMVE")) { nonMve++; continue; }
      trades.set(t.trade_id, { ...t, day: w.day });
    }
  }
  if (lastNext) incomplete++;
}
console.log("market records", markets.size, "| KXMVE trades", trades.size, "| windows whose last page still had a cursor", incomplete, "| kept rows outside window", outside, "non-KXMVE", nonMve);
const CUT = Date.parse("2026-12-07T00:00:00Z");
const byDay = new Map();
let inScope = 0, out = 0, unfinal = 0, noRec = 0, premOut = 0, premUnfinal = 0, scalar = 0;
const bands = new Map();
for (const t of trades.values()) {
  const m = markets.get(t.ticker);
  if (!m) { noRec++; continue; }
  const q = Number(t.count_fp), p = Number(t.yes_price_dollars);
  const exp = Date.parse(m.expected_expiration_time ?? m.latest_expiration_time ?? "");
  if (!(exp < CUT)) { out++; premOut += q * p; continue; }
  inScope++;
  if (m.status !== "finalized" || m.settlement_value_dollars === undefined || m.settlement_value_dollars === null || m.settlement_value_dollars === "") { unfinal++; premUnfinal += q * p; continue; }
  const v = Number(m.settlement_value_dollars);
  if (v > 0 && v < 1) scalar++;
  const d = byDay.get(t.day) ?? { prem: 0, pay: 0, fee: 0, n: 0 };
  d.prem += q * p; d.pay += q * v; d.fee += q * 0.07 * p * (1 - p); d.n++;
  byDay.set(t.day, d);
  const b = p < 0.02 ? "<2c" : p < 0.05 ? "2-5c" : p < 0.15 ? "5-15c" : p <= 0.5 ? "15-50c" : ">50c";
  const B = bands.get(b) ?? { prem: 0, net: 0 };
  B.prem += q * p; B.net += q * (p - v - 0.07 * p * (1 - p));
  bands.set(b, B);
}
console.log("in scope", inScope, "out of scope", out, "premium out", premOut.toFixed(2), "| unfinalized in scope", unfinal, premUnfinal.toFixed(2), "| no record", noRec, "| scalar settlements", scalar);
const stat = (ds, feeMult) => {
  const n = ds.length;
  const P = ds.reduce((a, d) => a + d.prem, 0), N = ds.reduce((a, d) => a + d.prem - d.pay - feeMult * d.fee, 0);
  const R = N / P;
  const se = Math.sqrt((n / (n - 1)) * ds.reduce((a, d) => a + (d.prem - d.pay - feeMult * d.fee - R * d.prem) ** 2, 0)) / P;
  return `days ${n} premium ${P.toFixed(2)} payout ${ds.reduce((a, d) => a + d.pay, 0).toFixed(2)} fees ${(feeMult * ds.reduce((a, d) => a + d.fee, 0)).toFixed(2)} net ${N.toFixed(2)} margin ${(100 * R).toFixed(2)}% t ${(R / se).toFixed(3)} positive days ${ds.filter((d) => d.prem - d.pay - feeMult * d.fee > 0).length}`;
};
const all = [...byDay.entries()].sort();
console.log("taker fee :", stat(all.map((e) => e[1]), 1));
console.log("maker fee :", stat(all.map((e) => e[1]), 0.5));
console.log("no fee    :", stat(all.map((e) => e[1]), 0));
console.log("first half:", stat(all.filter((e) => e[0] <= "2026-11-06").map((e) => e[1]), 1));
console.log("second half:", stat(all.filter((e) => e[0] >= "2026-11-07").map((e) => e[1]), 1));
for (const [b, v] of bands) console.log(" band", b.padEnd(7), "premium", v.prem.toFixed(2), "net", v.net.toFixed(2), (100 * v.net / v.prem).toFixed(2) + "%");
const worst = all.map(([d, v]) => [d, v.prem - v.pay - v.fee, v.prem]).sort((a, b) => a[1] - b[1]);
console.log("worst days", worst.slice(0, 3).map((x) => `${x[0]} ${x[1].toFixed(0)} on ${x[2].toFixed(0)}`).join(" | "), "| best", worst.slice(-3).map((x) => `${x[0]} ${x[1].toFixed(0)} on ${x[2].toFixed(0)}`).join(" | "));
