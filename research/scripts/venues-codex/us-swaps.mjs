// Match institutional Fed-funds OIS transactions to the preceding five Kalshi books.
// This reproduces a level comparison; swap prints are not standing quotes.
import { readFile, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { root } from "./capture.mjs";

const dir = join(root, "us");
const archive = join(dir, "CFTC_CUMULATIVE_RATES_2026_12_03.zip");
// The Windows environment has Python's standard ZIP and CSV readers, including quoted fields.
const python = process.platform === "win32" ? "py" : "python3";
const extract = String.raw`
import csv, io, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    with archive.open(archive.namelist()[0]) as f:
        rows = list(csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig", newline="")))
superseded = {r["Original Dissemination Identifier"] for r in rows if r["Original Dissemination Identifier"]}
out = []
for r in rows:
    if r["Dissemination Identifier"] in superseded or r["Action type"] != "NEWT" or r["Event type"] != "TRAD":
        continue
    if r["Platform identifier"] != "TWSF" or r["UPI FISN"] != "NA/Swap OIS USD":
        continue
    if r["UPI Underlier Name"] not in ("USD-Federal Funds-OIS Compound", "USD-Federal Funds-H.15-OIS-COMPOUND"):
        continue
    if r["Effective Date"] != "2026-12-09" or r["Expiration Date"] != "2027-01-27":
        continue
    if r["Package indicator"] != "FALSE" or r["Other payment amount"] or float(r["Spread-Leg 2"] or 0) != 0:
        continue
    if r["Fixed rate day count convention-leg 1"] != "A004" or r["Floating rate day count convention-leg 2"] != "A004":
        continue
    if r["Notional currency-Leg 1"] != "USD" or not r["Fixed rate-Leg 1"]:
        continue
    amt = r["Notional amount-Leg 1"].replace(",", "")
    if amt.endswith("+"): raise ValueError("notional cap needs separate treatment")
    out.append({"id": r["Dissemination Identifier"], "executed": r["Execution Timestamp"],
                "index": r["UPI Underlier Name"], "rate": float(r["Fixed rate-Leg 1"]), "size": int(amt)})
print(json.dumps(sorted(out, key=lambda r:r["executed"])))
`;
const prints = JSON.parse(execFileSync(python, ["-c", extract, archive], { encoding: "utf8" }));
const dbFile = "C:/Users/Ryanp/Projects/research-db-copy/research.db";
const db = new DatabaseSync(pathToFileURL(dbFile).href + "?immutable=1", { readOnly: true });
const prior = db.prepare(`SELECT ts, yes_asks, yes_bids FROM book_snapshots WHERE venue = 'kalshi'
  AND market_id = ? AND ts <= ? ORDER BY ts DESC LIMIT 1`);
const day = 86400000, start = Date.parse("2026-12-09T00:00:00Z"), end = Date.parse("2027-01-27T00:00:00Z");
const holidays = new Set(["2026-12-25", "2027-01-01", "2027-01-18"]);
const dates = [];
for (let d = start; d < end; d += day) {
  const date = new Date(d);
  if (![0,6].includes(date.getUTCDay()) && !holidays.has(date.toISOString().slice(0,10))) dates.push(d);
}
dates.push(end);
const rates = JSON.parse(await readFile(join(dir,"nyfed-effr.json"), "utf8")).refRates;
// Use the Dec 1 EFFR, already published before every Dec 3 print.
const pre = rates.find(x => x.effectiveDate === "2026-12-01").percentRate / 100;
function coupon(moveBp, firstDaysAtOldRate = 1) {
  let balance = 1;
  for (let i = 0; i < dates.length - 1; i++) {
    const accrualDays = (dates[i+1] - dates[i]) / day;
    const rate = pre + (dates[i] < start + firstDaysAtOldRate * day ? 0 : moveBp / 10000);
    balance *= 1 + rate * accrualDays / 360;
  }
  return (balance - 1) * 360 / ((end - start) / day);
}
// Illustrative flat post-decision overnight rate that makes the published fixed coupon break even.
// This is a scenario inversion, not an identified probability or a forward rate stripped of premia.
function equivalentMove(target, oldDays) {
  let lo = -200, hi = 200;
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    if (coupon(m, oldDays) < target) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
// Quote-consistent probability interval for expected coupon. Optimize a linear functional
// over bid_i <= p_i <= ask_i with sum(p_i)=1. End buckets are marked at +/-50 bp.
function extreme(books, largest) {
  const ordered = [...books].sort((a,b) => largest ? b.bp - a.bp : a.bp - b.bp);
  let room = 1 - ordered.reduce((n,b) => n + b.bid.price, 0);
  if (room < -1e-8) throw new Error("Inconsistent bid sum");
  let expected = 0;
  for (const b of ordered) {
    const add = Math.min(Math.max(0,room), b.ask.price - b.bid.price);
    room -= add;
    expected += (b.bid.price + add) * coupon(b.bp);
  }
  if (room > 1e-8) throw new Error("Inconsistent ask sum");
  return expected;
}
function top(levels, emptyPrice) {
  const [price, size] = JSON.parse(levels)[0] ?? [emptyPrice, 0];
  return { price, size };
}
const buckets = [["C26",-50],["C25",-25],["H0",0],["H25",25],["H26",50]];
const rows = prints.map(trade => {
  const ts = Date.parse(trade.executed);
  const books = buckets.map(([id,bp]) => {
    const b = prior.get("KXFEDDECISION-26DEC-" + id, ts);
    if (!b || ts - b.ts > 30000) throw new Error("Missing a recent preceding book");
    return { id,bp,lagSeconds: (ts - b.ts)/1000, bid: top(b.yes_bids,0), ask: top(b.yes_asks,1) };
  });
  const lowRate = extreme(books,false), highRate = extreme(books,true);
  return { ...trade, books, lowRate, highRate, excessOverHighBp: (trade.rate-highRate)*10000,
    inferredMoveBp: equivalentMove(trade.rate,1), zeroOldDaysMoveBp: equivalentMove(trade.rate,0),
    // On Friday the old fixing also accrues through Sunday.
    oldRateThroughFridayMoveBp: equivalentMove(trade.rate,3) };
});
db.close();
const summary = { count: rows.length, allNotional: rows.reduce((n,r) => n+r.size,0),
  preDecisionRate: pre, days: (end-start)/day, couponAfter25: coupon(25),
  // A scenario sensitivity for the *named* CME December ZQ, before final settlement rounding.
  // It cannot distinguish a 25 bp move from mixtures of other possible outcomes.
  decemberZq25bpStepDollars: 4167 * 0.25 * 22 / 31,
  decemberZqSpotMonthTickDollars: 4167 * 0.0025, rows };
await writeFile(join(dir, "swap-result.json"), JSON.stringify(summary,null,2));
console.table(rows.map(({executed,size,rate,lowRate,highRate,excessOverHighBp,inferredMoveBp}) =>
  ({executed,size,rate,lowRate,highRate,excessOverHighBp,inferredMoveBp})));
console.log(JSON.stringify({...summary, rows: rows.at(-1)},null,2));
