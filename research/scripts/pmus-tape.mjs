// Polymarket US public time-and-sales tape (read-only). The exchange (polymarketexchange.com, the QCX venue behind
// Polymarket US) publishes one CSV per trade date with every execution:
//   Transaction Time (ns, with UTC offset), Symbol (= the market slug), Last Price, Last Quantity
// Files are listed in https://www.polymarketexchange.com/files/time-and-sales/manifest.json and are about 650 MB
// each, so this script STREAMS a file, keeps only the rows whose symbol starts with one of --prefix, and prints
// totals per symbol family. Nothing else is stored. A trade date runs 17:00 to 17:00 US Eastern; the file named
// YYYYMMDD ends at 17:00 ET on that date and is published about 23:30 UTC.
//
//   node scripts/pmus-tape.mjs 20261202 [--prefix cpc] [--out data/pmus-tape]
import { createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const day = args.find((a) => /^\d{8}$/.test(a));
if (!day) throw new Error("usage: pmus-tape.mjs YYYYMMDD [--prefix cpc,rdc] [--out data/pmus-tape]");
const opt = (f, d) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const prefixes = opt("prefix", "cpc").split(",");
const outDir = opt("out", "data/pmus-tape");
mkdirSync(outDir, { recursive: true });

const url = `https://www.polymarketexchange.com/files/time-and-sales/${day}-time-and-sales.csv`;
const res = await fetch(url, { headers: { "user-agent": "research-readonly/1.0" } });
if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${url}`);
console.log(`${new Date().toISOString()} ${url} (${res.headers.get("content-length")} bytes, last modified ${res.headers.get("last-modified")})`);

const outPath = join(outDir, `${day}-${prefixes.join("_")}.csv`);
const out = createWriteStream(outPath);
out.write("Transaction Time,Symbol,Last Price,Last Quantity\n");
const fam = new Map(); // family (text before the first "-") -> { rows, shares, notional }
let rows = 0, kept = 0, bad = 0, first = "", last = "";
let rest = "";
const dec = new TextDecoder();
const NL = String.fromCharCode(10);
function line(l) {
  if (!l || l.startsWith("Transaction Time")) return;
  const p = l.split(",");
  if (p.length !== 4) { bad++; return; }
  rows++;
  if (!first) first = p[0];
  last = p[0];
  const f = p[1].slice(0, p[1].indexOf("-") < 0 ? p[1].length : p[1].indexOf("-"));
  const px = Number(p[2]), qty = Number(p[3]);
  const a = fam.get(f) ?? { rows: 0, shares: 0, notional: 0 };
  a.rows++; a.shares += qty; a.notional += px * qty;
  fam.set(f, a);
  if (prefixes.some((x) => p[1].startsWith(x))) { kept++; out.write(l.replace(/\r$/, "") + "\n"); }
}
for await (const chunk of res.body) {
  const parts = (rest + dec.decode(chunk, { stream: true })).split(NL);
  rest = parts.pop();
  for (const l of parts) line(l);
}
line(rest);
await new Promise((r) => out.end(r));
console.log(`rows ${rows} (malformed ${bad}); first ${first}; last ${last}; kept ${kept} rows with prefix ${prefixes.join(",")} -> ${outPath}`);
console.log("by symbol family (text before the first '-'), largest notional first:");
for (const [f, a] of [...fam].sort((x, y) => y[1].notional - x[1].notional).slice(0, 25))
  console.log(`  ${f.padEnd(10)} ${String(a.rows).padStart(9)} executions ${a.shares.toFixed(0).padStart(12)} shares  $${a.notional.toFixed(0).padStart(11)} notional`);
