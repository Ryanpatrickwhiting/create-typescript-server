// December 1, 2026 public CDNA reports. Decode rows in PDF source order with
// PyMuPDF. Time-and-sales pages are chronologically ordered by execution time.
import { spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { cdnaReport, root } from "./capture.mjs";
import { bracketPricer, marketTape, usd } from "./cdna-bracket.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

const dir = path.join(root, "cdna");
const setting = key => process.argv.find(x=>x.startsWith("--"+key+"="))?.split("=")[1];
const utcHour = Number(setting("hour") ?? 8);
if (![8,12,18].includes(utcHour)) throw new Error("Supported 2026-12-01 expiries are 08, 12 and 18 UTC");
const etHour = utcHour - 5;
const chosenTicker = setting("ticker");
await mkdir(dir, { recursive: true });
const files = ["dailybulletin", "timeandsales", "tradingResults"];
const inventory = [];
for (const type of files) {
  const name = `20261201_${type}.pdf`;
  const url = "https://s3.amazonaws.com/market-data-prod.nadex.com/" + name;
  const local = path.join(dir, name);
  if (process.argv.includes("--fetch")) await cdnaReport(local, url);
  inventory.push({ url, bytes: (await stat(local)).size });
}

const python = String.raw`
import json, pathlib, pymupdf, re, sys
folder = pathlib.Path(sys.argv[1])
hour = int(sys.argv[2])
prev = f"12/01/2026 {hour-1:02d}:"
close = f"12/01/2026 {hour:02d}:00"
display = f"{hour%12 or 12}{'PM' if hour>=12 else 'AM'}"
result_time = f"12/01/2026 {hour%12 or 12:02d}:00 {'PM' if hour>=12 else 'AM'}"
def report(name):
    return pymupdf.open(folder / ("20261201_" + name + ".pdf"))
tape = report("timeandsales")
time_pattern = re.compile(r"(\d{2}/\d{2}/2026 \d\d:\d\d:\d\d\.\d+) EST")
def first_page_after(s):
    low, high = 0, len(tape)
    while low < high:
        mid = (low + high) // 2
        t = time_pattern.search(tape[mid].get_text())[1]
        if t < s:
            low = mid + 1
        else:
            high = mid
    return low
trades = []
for page in range(max(0,first_page_after(prev+"00")-1),first_page_after(close)):
    lines = tape[page].get_text().splitlines()
    for i, name in enumerate(lines):
        strike = re.fullmatch(r"BITCOIN >([\d.]+) \("+display+r"\)",name)
        if strike and lines[i+1] == close+" EST" and lines[i-4].startswith(prev):
            trades.append(dict(page=page+1,time=lines[i-4][11:-4],strike=float(strike[1]),price=float(lines[i+2]),qty=float(lines[i+3])))
results = report("tradingResults")
fixes = {}
for page in range(len(results)):
    txt = results[page].get_text()
    if "\nOpen\n" in txt and fixes: break
    for strike, fixing in re.findall(r"BITCOIN >([\d.]+) \("+display+r"\)\n"+result_time+r"\n([\d.]+)",txt):
        fixes[float(strike)] = [float(fixing),page+1]
summary = report("dailybulletin")[0].get_text()
daily_volume = re.search(r"BINARY_OPTION\nDIGITAL_CURRENCIES\nBitcoin\n([\d.]+)",summary)[1]
print(json.dumps(dict(trades=trades, results=fixes, dayVolume=float(daily_volume))))
`;
const child = spawnSync(process.env.PYTHON ?? (process.platform === "win32" ? "py" : "python3"), ["-", dir, String(etHour)],
  { input: python, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
if (child.status !== 0) throw new Error(child.stderr || String(child.error));
const { trades, results, dayVolume } = JSON.parse(child.stdout);
const getJson = async (dir, file) => JSON.parse(await readFile(path.join(root, dir, file), "utf8"));
const is15m = chosenTicker?.startsWith("KXBTC15M-");
const series = (await getJson(is15m ? "cdna" : "discovery", is15m ? "series-KXBTC15M.json" : "series-KXBTCD.json")).series;
const kFee = kalshiFeeModel({feeType: series.fee_type, feeMultiplier: series.fee_multiplier});
const eventTicker = "KXBTCD-26DEC01"+String(etHour).padStart(2,"0");
const events = is15m ? [(await getJson("cdna","markets-"+chosenTicker+".json")).market] :
  (await getJson(utcHour===8?"history":"cdna","events-"+eventTicker+".json")).markets;
const candleDir = is15m ? "cdna/"+String(utcHour).padStart(2,"0")+"-15m" : utcHour===8 ? "history" : "cdna/"+utcHour;
const candles = (await getJson(candleDir,"candles.json")).markets;
const firstByStrike = new Map();
for (const t of trades) if (!firstByStrike.has(t.strike)) firstByStrike.set(t.strike,t.time);
// From the three Rule 14.93 expiries, the 15-minute contract first prints in
// [:45,:55); the overlapping five-minute contract starts at :55 or later.
const fifteen = [...firstByStrike].filter(([,t])=> Number(t.slice(3,5))>=45 && Number(t.slice(3,5))<55);
if (fifteen.length!==1) throw new Error("Cannot identify a unique CDNA 15-minute strike");
const original = utcHour===8 && !chosenTicker;
const mostActive = chosenTicker ? events.find(m=>m.ticker===chosenTicker) :
  original ? events.toSorted((a,b) => Number(b.volume_fp) - Number(a.volume_fp))[0] :
  events.toSorted((a,b)=>Math.abs(a.floor_strike-fifteen[0][0])-Math.abs(b.floor_strike-fifteen[0][0]))[0];
const cutoff = Number(mostActive.floor_strike);
const nearest = original ? [...firstByStrike.keys()].sort((a,b)=>Math.abs(a-cutoff)-Math.abs(b-cutoff))[0] : fifteen[0][0];
const cal = new Map(candles.find(c=>c.market_ticker===mostActive.ticker).candlesticks.map(c=>[c.end_period_ts,c]));
const selected = trades.filter(t => t.strike === nearest);
const cFix = results[String(nearest)]?.[0];
if (!Number.isFinite(cFix)) throw new Error("Missing CDNA published fixing");
const cWinner = cFix > nearest;
const kWinner = mostActive.result === "yes";
const timeMs = t => Date.parse("2026-12-01T" + t + "-05:00");
const estimates = [];
for (const t of selected) {
  const left = Math.floor(timeMs(t.time) / 60000) * 60;
  const c = [cal.get(left), cal.get(left + 60)];
  if (c.some(v => !v)) continue;
  const yes = Math.max(...c.map(x => Number(x.yes_ask.close_dollars)));
  const no = 1 - Math.min(...c.map(x => Number(x.yes_bid.close_dollars)));
  // Compare both hypothetical fills at the reported CDNA transaction, even
  // though neither a new order's direction nor available depth is observed.
  for (const buyCdnaYes of [true,false]) {
    const kPrice = buyCdnaYes ? no : yes;
    const cPrice = buyCdnaYes ? t.price : 1 - t.price;
    if (!(kPrice > 0 && kPrice < 1)) continue;
    const kFees = kFee.fee(kPrice,t.qty,"taker");
    const gross = (1 - cPrice - kPrice)*t.qty;
    // CDNA charges 2c to open and 2c if CDNA wins, $0 if CDNA loses.
    const net = gross - kFees - .04*t.qty;
    estimates.push({...t, buyCdnaYes, kPrice, cPrice, kFees, gross:usd(gross), net:usd(net)});
  }
}
const ranked = estimates.toSorted((a,b)=>b.net-a.net);
const kTrades = new Map();
const kPrefix = "k-trades-"+mostActive.ticker+"-";
const kFiles=(await readdir(dir)).filter(n=>n.startsWith(kPrefix) && !n.endsWith(".meta.json"))
  .sort((a,b)=>parseInt(a.slice(kPrefix.length))-parseInt(b.slice(kPrefix.length)));
if (!kFiles.length) throw new Error("Missing Kalshi trade archive for "+mostActive.ticker);
for (const [i,f] of kFiles.entries()) {
  const page=await getJson("cdna",f);
  if (parseInt(f.slice(kPrefix.length))!==i+1 || (i===kFiles.length-1 && page.cursor)) {
    throw new Error("Incomplete Kalshi pagination for "+mostActive.ticker);
  }
  for (const row of page.trades) {
    if (!row.is_block_trade) kTrades.set(row.trade_id, { ...row, ms: Date.parse(row.created_time) + Number((row.created_time.match(/\.(\d+)/)?.[1] ?? "").padEnd(6,"0").slice(3,6)) / 1000 });
  }
}
const chron = [...kTrades.values()].sort((a,b)=>a.ms-b.ms);
const offered = marketTape(chron);
function fillWindow(t, buyCdnaYes, lagMs, windowMs = 1000) {
  const start = timeMs(t.time) + lagMs;
  const side = buyCdnaYes ? "no" : "yes";
  const cPrice = buyCdnaYes ? t.price : 1-t.price;
  const offers = offered(start,start+windowMs,side);
  // Upper bound for ONE print. Allocate distinct observed Kalshi executions
  // at their cheapest prices, respecting volume on both venues. Exclude
  // whole contracts whose incremental price consumes the minimum $1 payoff.
  const eligible = offers.filter(o=>1-cPrice-.04-o.price-.07*series.fee_multiplier*o.price*(1-o.price)>0);
  const count = Math.floor(Math.min(t.qty,eligible.reduce((n,o)=>n+o.size,0))+1e-8);
  let remaining=count;
  const fills = [];
  for (const o of eligible) {
    const size=Math.min(o.size,remaining);
    if (size<=0) break;
    fills.push({...o,size});
    remaining-=size;
  }
  const kFees = kFee.feeOfFills(fills,"taker");
  const fillCost = fills.reduce((n,x)=>n+x.size*x.price,0);
  const profit = count*(1-cPrice-.04)-fillCost-kFees;
  return {...t, buyCdnaYes, cPrice, count, kFees, kAvg:count ? fillCost/count : null, net: usd(profit),
    first: fills[0]?.time, cheapest: offers[0]?.price, highest:offers.at(-1)?.price, available:offers.reduce((n,x)=>n+x.size,0) };
}
const windows = [0,1000].map(lagMs=>{
  const individual = selected.flatMap(t=>[true,false].map(side=>fillWindow(t,side,lagMs))).sort((a,b)=>b.net-a.net);
  return {lagMs,cases:individual.length,positive:individual.filter(x=>x.net>0).length,over20:individual.filter(x=>x.net>=20).length,
    best:individual[0],minuteCandidate:fillWindow(ranked[0], ranked[0].buyCdnaYes, lagMs)};
});
// Bracket a CDNA print with distinct same-direction Kalshi executions on
// BOTH sides of it. A single package is limited to volume seen on the less
// liquid side. At each marginal size use the worse pre/post Kalshi price.
const bracketTrade=bracketPricer({offered,timeMs,closeMs:Date.parse(mostActive.close_time),
  feeModel:kFee,multiplier:series.fee_multiplier,cWinner,kWinner});
const brackets=[100,250,1000].map(span=>{
  const checked=selected.flatMap(t=>[true,false].map(s=>bracketTrade(t,s,span))).sort((a,b)=>b.net-a.net);
  const ordered = checked.filter(t=>t.buyCdnaYes === (nearest<cutoff));
  const follow = (signal, lagMs) => {
    const next = selected.find(t=>timeMs(t.time)>=timeMs(signal.time)+lagMs);
    if (!next) return null;
    const paired=bracketTrade(next,signal.buyCdnaYes,span);
    return { lagMs, time:next.time, cPrice:paired.cPrice, printQty:next.qty, count:paired.count, net:paired.net,
      kCash:paired.kCash,cCash:paired.cCash,cash:paired.cash,returnPct:paired.returnPct,annualPctOneDayLater:paired.annualPctOneDayLater };
  };
  const alerts=checked.filter(t=>t.net>=20).map(t=>({...t,
    // A delayed reader can only use a new CDNA transaction. First observed
    // trade after latency, same strike/direction, with its own Kalshi bracket.
    nextCdna:[100,1000].map(lag=>follow(t,lag)) }));
  return {span,positive:checked.filter(t=>t.net>0).length,over20:checked.filter(t=>t.net>=20).length,best:checked[0],
    orderedOver20:ordered.filter(t=>t.net>=20).length,orderedBest:ordered[0],alerts};
});
const result = {inventory, dayVolume, utcHour, allExpiryPrints: trades.length,
  allExpiryContracts: trades.reduce((n,t)=>n+t.qty,0), strikes:[...firstByStrike],
  matchedTicker:mostActive.ticker, kStrike: cutoff, cStrike:nearest,
  kFix:Number(mostActive.expiration_value), cFixAndPage:results[String(nearest)],
  nearPrints:selected.length, nearQty:selected.reduce((n,t)=>n+t.qty,0),
  minuteBracketPairs:estimates.length, basketSignsPositive:estimates.filter(x=>x.net>0).length,
  over20:estimates.filter(x=>x.net>=20).length, best:ranked[0], nearestFirst:selected[0],
  matchedKalshiNonBlockPrints:kTrades.size,windows,brackets,
};
const tag = String(utcHour).padStart(2, "0") + (mostActive.ticker.startsWith("KXBTC15M-") ? "-15m" : "");
const output = JSON.stringify(result, null, 2);
await writeFile(path.join(dir, "replay-" + tag + ".json"), output);
console.log(output);
