// Compare the same 4pm ET clock on seven full equity sessions. Never carry a Kalshi candle forward.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { root } from "./capture.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

const dir = join(root, "us");
const manifest = JSON.parse(await readFile(join(dir, "download-manifest.json"), "utf8"));
const hourly = JSON.parse(await readFile(join(root, "us-k", "hourly.json"), "utf8")).markets;
const series = JSON.parse(await readFile(join(root, "discovery", "series-KXINXDIRY.json"), "utf8")).series;
const fee = kalshiFeeModel({ feeType: series.fee_type, feeMultiplier: series.fee_multiplier });
const exerciseCash = Date.parse("2027-01-04T21:00:00Z");
const rows = [];
for (const file of manifest.filter(f => f.name.startsWith("occ-index-pr")).sort((a,b) => a.name.localeCompare(b.name))) {
  const date = file.name.slice(-12,-4);
  const clock = Date.parse(`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}T21:00:00Z`);
  const calls = [];
  for (const line of (await readFile(join(dir, file.name),"utf8")).split(/\r?\n/)) {
    const m = line.match(/^\s*4SPX\s+C\s+12\s+31\s+2026\s+([\d.]+)\s+([\d.]+)/);
    if (m) calls.push({strike:Number(m[1]),mark:Number(m[2])});
  }
  calls.sort((a,b) => a.strike-b.strike);
  for (const market of hourly) {
    const k = Number(market.market_ticker.split("-T").at(-1));
    const candle = market.candlesticks.find(c => c.end_period_ts * 1000 === clock);
    const [lo,hi] = calls.filter(c => c.strike>=k);
    if (!candle || !hi) { rows.push({date,k,skipped:"missing exact candle or two upper strikes"}); continue; }
    const ask = Number(candle.yes_ask.close_dollars), bid=Number(candle.yes_bid.close_dollars);
    const count = Math.round((hi.strike-lo.strike)*100);
    if (Math.abs(count - (hi.strike-lo.strike)*100) > 1e-6 || !(ask>0 && ask<1)) {
      rows.push({date,k,skipped:"noninteger face or no ask"}); continue;
    }
    const credit = 100*(lo.mark-hi.mark), kalshiFee = fee.fee(ask,count,"taker");
    const knownFees = kalshiFee + 1.10;
    const surplus = credit - count*ask - knownFees;
    const capital = count - surplus;
    const holdDays = (exerciseCash-clock)/86400000;
    const simpleAnnualized = surplus / capital * 365 / holdDays;
    rows.push({date,k,bid,ask,lo,hi,count,credit,lowerMark:credit/count,knownFees,
      surplus,capital,holdDays,simpleAnnualized,paperHurdles:surplus>=20 && simpleAnnualized>=.15});
  }
}
const workbookFiles = manifest.filter(f => f.name.endsWith(".xlsx")).map(f => join(dir,f.name));
// openpyxl inspects original xlsx typed dates and prices. Repeated workbook rows and
// percentage restatements are deliberately not aggregated as traded volume.
const extract = String.raw`
from datetime import date
from pathlib import Path
import json, sys
from openpyxl import load_workbook
results=[]
for fname in sys.argv[1:]:
    activity=Path(fname).stem[-8:]
    ws=load_workbook(fname,read_only=True,data_only=True).active
    records=[r for r in ws.values if r[3]=="4SPX"]
    annual=[r for r in records if r[4].date()==date(2026,12,31)]
    selected=[r for r in annual if r[5]=="C" and r[6] in (7412,7446)]
    example=[r[:3]+r[5:] for r in records if activity=="20261203" and r[4].date()==date(2026,12,4) and r[5]=="C"]
    results.append(dict(date=activity,allSpXRows=len(records),yearEndRows=len(annual),
        yearEnd7412And7446CallRows=len(selected),distinctDayExample=sorted(set(example))))
print(json.dumps(results,default=str))
`;
const python = process.platform === "win32" ? "py" : "python3";
const tradeReports = JSON.parse(execFileSync(python,["-c",extract,...workbookFiles], {encoding:"utf8"}));
const liveBooks = JSON.parse(await readFile(join(root,"equity-live","books.json"),"utf8")).orderbooks;
const received = JSON.parse(await readFile(join(root,"equity-live","books.meta.json"),"utf8")).received;
const depth = liveBooks.map(book => {
  const k = Number(book.ticker.split("-T").at(-1));
  const previous = rows.find(row => row.date === "20261203" && row.k === k);
  const asks = book.orderbook_fp.no_dollars.map(([bid,size]) =>
    ({ price: Math.round((1-Number(bid))*10000)/10000, size:Number(size) })).sort((a,b) => a.price-b.price);
  let needed = previous.count;
  const fills = [];
  for (const level of asks) {
    const size = Math.min(needed,level.size);
    if (size > 0) fills.push({price:level.price,size});
    needed -= size;
  }
  const cost = fills.reduce((n,f) => n+f.price*f.size,0);
  const filled = fills.reduce((n,f) => n+f.size,0);
  return { k, received, best: asks[0], wanted: previous.count, totalOffered:asks.reduce((n,a)=>n+a.size,0),
    filled, shortfall: Math.max(0,needed), cost, kalshiFee: fee.feeOfFills(fills,"taker"),
    vwap: cost/filled, worst: fills.at(-1)?.price };
});
const nearCloseTrades = [];
for (const day of [1,3]) {
  const input = join(root, `us-prints-${day}`, "k-trades-KXINXDIRY-26DEC31H1600-T7400-1.json");
  const { cursor, trades } = JSON.parse(await readFile(input,"utf8"));
  if (cursor || new Set(trades.map(t => t.trade_id)).size !== trades.length) throw new Error("Incomplete or duplicated trade tape");
  const close = rows.find(r => r.k === 7400 && r.date === "2026120"+day);
  const takerBuys = trades.filter(t => t.taker_side === "yes");
  const qty = xs => xs.reduce((n,t) => n+Number(t.count_fp),0);
  nearCloseTrades.push({ date:close.date, records:trades.length, yesTakerRecords:takerBuys.length,
    yesTakerSize:qty(takerBuys), yesSizeAtOrBelowCloseAsk:qty(takerBuys.filter(t=>Number(t.yes_price_dollars)<=close.ask)),
    priceRange:takerBuys.length ? [Math.min(...takerBuys.map(t=>Number(t.yes_price_dollars))),
      Math.max(...takerBuys.map(t=>Number(t.yes_price_dollars)))] : null });
}
await writeFile(join(dir,"flex-history.json"),JSON.stringify({rows,tradeReports,depth,nearCloseTrades},null,2));
console.table(rows.map(({date,k,ask,lowerMark,surplus,simpleAnnualized,paperHurdles,skipped}) =>
  ({date,k,ask,lowerMark,surplus,simpleAnnualized,paperHurdles,skipped})));
console.log(JSON.stringify(tradeReports, null, 2));
console.table(depth);
console.table(nearCloseTrades);
