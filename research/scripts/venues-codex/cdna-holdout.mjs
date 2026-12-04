// All cached BTC quarter-hour markets expiring at :15 inside the CDNA
// December 2 business date (17:00 EST the preceding day to 17:00 EST).
import { spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { cdnaReport, root } from "./capture.mjs";
import { bracketPricer, lowerBound, marketTape } from "./cdna-bracket.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

const dir=path.join(root,"cdna");
const frozen=process.env.KALSHI_TAPE_DIR ?? "C:/Users/Ryanp/Projects/create-typescript-server/research/data/pmus-tape/kalshi-trades";
const start=Date.parse("2026-12-01T17:00:00-05:00"), end=Date.parse("2026-12-02T17:00:00-05:00");
const members=[];
for (const f of (await readdir(frozen)).sort()) {
  const m=/^KXBTC15M-26DEC(\d{2})(\d{2})15-15\.json$/.exec(f);
  if (!m) continue;
  const close=Date.parse(`2026-12-${m[1]}T${m[2]}:15:00-05:00`);
  if (close>start && close<=end) members.push({f,close});
}
await mkdir(dir,{recursive:true});
const inventory=[];
for (const type of ["timeandsales","tradingResults"]) {
  const filename=`20261202_${type}.pdf`;
  const url="https://s3.amazonaws.com/market-data-prod.nadex.com/"+filename;
  const target=path.join(dir,filename);
  if (process.argv.includes("--fetch")) await cdnaReport(target, url);
  inventory.push({url,bytes:(await stat(target)).size});
}

// Jump to each fixed time window in the exchange's chronologically printed PDF.
// Results carry the official fixing. Both input files are anonymous public downloads.
const extract=String.raw`
import datetime as dt, json, pathlib, pymupdf, re, sys
from functools import lru_cache
folder=pathlib.Path(sys.argv[1])
zone=dt.timezone(dt.timedelta(hours=-5))
windows={}
for ms in json.loads(sys.argv[2]):
    close=dt.datetime.fromtimestamp(ms/1000,zone)
    key=close.strftime("%m/%d/%Y %H:%M")+" EST"
    opens=close-dt.timedelta(minutes=15)
    windows[key]={"close":ms,"open_key":opens.strftime("%m/%d/%Y %H:%M"),"display":close.strftime("%I:%M%p").lstrip("0"),"result_key":close.strftime("%m/%d/%Y %I:%M %p"),"trades":[],"fix":{}}
tape=pymupdf.open(folder/"20261202_timeandsales.pdf")
timepat=re.compile(r"(\d{2}/\d{2}/2026 \d\d:\d\d:\d\d\.\d+) EST")
@lru_cache(maxsize=512)
def first(i): return timepat.search(tape[i].get_text())[1]
def first_page_after(stamp):
    lo,hi=0,len(tape)
    while lo<hi:
        mid=(lo+hi)//2
        if first(mid)<stamp: lo=mid+1
        else: hi=mid
    return lo
for key,win in windows.items():
    low=win["open_key"]; high=key[:-4]
    pages=range(max(0,first_page_after(low)-1),first_page_after(high))
    rx=re.compile(r"BITCOIN >([\d.]+) \("+win["display"]+r"\)")
    for i in pages:
        lines=tape[i].get_text().splitlines()
        for j,name in enumerate(lines):
            m=rx.fullmatch(name)
            if not m or lines[j+1]!=key:continue
            stamp=lines[j-4][:-4]
            if not low<=stamp<high:continue
            t=dt.datetime.strptime(stamp,"%m/%d/%Y %H:%M:%S.%f").replace(tzinfo=zone)
            win["trades"].append([round(t.timestamp()*1000),float(m[1]),float(lines[j+2]),float(lines[j+3]),i+1])
results=pymupdf.open(folder/"20261202_tradingResults.pdf")
lookup={w["result_key"]:w for w in windows.values()}
for i,p in enumerate(results):
    text=p.get_text()
    if "\nOpen\n" in text and all(w["fix"] for w in windows.values()):break
    for strike,disp,end,fix in re.findall(r"BITCOIN >([\d.]+) \(([^)]+)\)\n(\d{2}/\d{2}/2026 \d\d:\d\d [AP]M)\n([\d.]+)",text):
        if end in lookup and lookup[end]["display"]==disp: lookup[end]["fix"][float(strike)]=[float(fix),i+1]
print(json.dumps(list(windows.values())))
`;
const cache=path.join(dir,"extracted-20261202-at15.json");
let records;
try { if (!process.argv.includes("--fetch") && !process.argv.includes("--extract")) records=JSON.parse(await readFile(cache,"utf8")); }
catch (err) { if (err.code!=="ENOENT") throw err; }
if (!records) {
  const child=spawnSync(process.env.PYTHON ?? (process.platform==="win32"?"py":"python3"),["-",dir,JSON.stringify(members.map(w=>w.close))],
    {input:extract,encoding:"utf8",maxBuffer:32*1024*1024});
  if(child.status!==0) throw new Error(child.stderr || String(child.error));
  records=JSON.parse(child.stdout);
  await writeFile(cache,JSON.stringify(records));
}
const byClose=new Map(records.map(w=>[w.close,w]));
const series=JSON.parse(await readFile(path.join(dir,"series-KXBTC15M.json"),"utf8")).series;
const feeModel=kalshiFeeModel({feeType:series.fee_type,feeMultiplier:series.fee_multiplier});
const span=100;
const summary=[];
for (const {f,close} of members) {
  const raw=byClose.get(close);
  if (!raw) throw new Error("Missing CDNA extraction for "+f);
  const {market,trades:kRaw}=JSON.parse(await readFile(path.join(frozen,f),"utf8"));
  if (Date.parse(market.close_time)!==close || Date.parse(market.open_time)!==close-900000 ||
      market.strike_type!=="greater_or_equal" || !["yes","no"].includes(market.result)) throw new Error("Unexpected cached market "+f);
  const firstByStrike=new Map();
  for (const [ms,strike] of raw.trades) if (!firstByStrike.has(strike)) firstByStrike.set(strike,ms);
  const fifteen=[...firstByStrike].filter(([,ms])=>ms<close-300000);
  if (fifteen.length!==1) {
    summary.push({ticker:market.ticker,skip:"ambiguous or missing 15-minute CDNA strike",firstByStrike:[...firstByStrike]});
    continue;
  }
  const [cs]=fifteen[0], ks=Number(market.floor_strike);
  const prints=raw.trades.filter(t=>t[1]===cs).map(([ms,,price,qty,page],rowId)=>({ms,time:new Date(ms).toISOString(),price,qty,page,rowId}));
  const result=raw.fix[cs];
  if (!result) throw new Error("Missing CDNA settlement for "+f);
  const [fix,resultPage]=result;
  const chron=kRaw.map(([ms,p,q,yes])=>({ms,taker_side:yes?"yes":"no",count_fp:q,yes_price_dollars:p,no_price_dollars:1-p,created_time:ms}));
  if (chron.some((t,i)=>i && t.ms<chron[i-1].ms) || prints.some((t,i)=>i && t.ms<prints[i-1].ms)) throw new Error("Tape sequence error "+f);
  const kQty=kRaw.reduce((n,x)=>n+x[2],0);
  const analyze=bracketPricer({offered:marketTape(chron),timeMs:Date.parse,closeMs:close,feeModel,multiplier:series.fee_multiplier,
    cWinner:fix>cs,kWinner:market.result==="yes"});
  const cYes=cs<ks; // Kalshi is >=; at equal cutoffs Kalshi YES covers a CDNA >.
  const ordered=prints.map((t,index)=>({...analyze(t,cYes,span),index}));
  const reverse=prints.map(t=>analyze(t,!cYes,span));
  const follow=(signal,lagMs,allKalshiAfterLatency=false,priceLimits=false)=>{
    // First later CDNA print meeting the clock, same side. Both legs are repriced.
    // For the stricter variant require the *entire* +/-100ms Kalshi bracket after
    // latency and after the discovery bracket. This prevents overlapping support.
    const earliest=allKalshiAfterLatency ? signal.ms+Math.max(lagMs,span)+span : signal.ms+lagMs;
    const next=prints[lowerBound(prints,earliest)];
    if (!next) return null;
    if (priceLimits) {
      // Preserve the initial CDNA price and order size; every later Kalshi
      // contract must also respect the opening bracket's average price.
      const nextPrice=signal.buyCdnaYes ? next.price : 1-next.price;
      const qty=nextPrice<=signal.cPrice+1e-9 ? Math.min(next.qty,signal.count) : 0;
      return {...analyze({...next,qty},signal.buyCdnaYes,span,signal.kAvg),printedQty:next.qty};
    }
    return analyze(next,signal.buyCdnaYes,span);
  };
  const addFollow=t=>({...t,follow: [100,1000].map(lagMs=>({lagMs,
    firstNew:follow(t,lagMs), freshAtLag:freshAtLag(t,lagMs),
    distinct:follow(t,lagMs,true), limit:follow(t,lagMs,true,true)}))});
  function freshAtLag(signal,lagMs) {
    const earliest=signal.ms+Math.max(lagMs,span);
    const next=prints[lowerBound(prints,earliest)];
    return next ? analyze(next,signal.buyCdnaYes,span,1,earliest) : null;
  }
  const signals=ordered.filter(t=>t.net>0).map(addFollow);
  const alerts=signals.filter(t=>t.net>=20);
  const gapSignals=reverse.filter(t=>t.net>=20).map(addFollow);
  const phaseCounts=Object.create(null);
  for (const t of prints) phaseCounts[t.ms % 100]=(phaseCounts[t.ms % 100] ?? 0)+1;
  summary.push({ticker:market.ticker,close:new Date(close).toISOString(),cs,ks,cYes,fix,resultPage,phaseCounts,
    results:[fix>cs,market.result==="yes"],cPrints:prints.length,cQty:prints.reduce((n,t)=>n+t.qty,0),
    kPrints:chron.length,kQty,kReportedVolume:Number(market.volume_fp),
    best:ordered.reduce((b,t)=>!b||t.net>b.net?t:b,null),positive:signals.length,signals,alerts,gapSignals,
    reverseAlerts:reverse.filter(x=>x.net>=20).length,reverseBest:Math.max(0,...reverse.map(x=>x.net))});
}
const eligible=summary.filter(x=>!x.skip);
const alerts=eligible.flatMap(x=>x.alerts.map(a=>({...a,ticker:x.ticker,cStrike:x.cs,kStrike:x.ks})));
const positives=eligible.flatMap(x=>x.signals.map(a=>({...a,ticker:x.ticker,cStrike:x.cs,kStrike:x.ks})));
const gapSignals=eligible.flatMap(x=>x.gapSignals.map(a=>({...a,ticker:x.ticker,cStrike:x.cs,kStrike:x.ks})));
const total=f=>eligible.reduce((n,x)=>n+x[f],0);
const best=xs=>xs.length?xs.reduce((a,b)=>a.net>=b.net?a:b):null;
const phaseCounts=Object.create(null);
for (const x of eligible) for (const [phase,n] of Object.entries(x.phaseCounts)) phaseCounts[phase]=(phaseCounts[phase] ?? 0)+n;
// The same later print may answer more than one signal. No dollar P&Ls are
// summed, and delayed opportunity counts are also shown by distinct later print.
const responses=signals=>[100,1000].map(lagMs=>Object.fromEntries(["firstNew","freshAtLag","distinct","limit"].map(rule=>{
  const hits=signals.map(a=>({signal:a,fill:a.follow.find(f=>f.lagMs===lagMs)[rule]})).filter(a=>a.fill);
  const qualified=hits.filter(a=>a.fill.net>=20);
  const unique=new Set(qualified.map(a=>[a.signal.ticker,a.fill.rowId].join("|")));
  const largest=hits.sort((a,b)=>b.fill.net-a.fill.net)[0];
  return [rule,{lagMs,cases:hits.length,positive:hits.filter(a=>a.fill.net>0).length,over20:qualified.length,distinctLaterPrints:unique.size,
    best:largest ? {ticker:largest.signal.ticker,signalTime:largest.signal.time,netSignal:largest.signal.net,...largest.fill}:null}];
})));
const result={inventory,requested:members.length,eligible:eligible.length,phaseCounts,
 cPrints:total("cPrints"),cQty:total("cQty"),kPrints:total("kPrints"),kQty:total("kQty"),
 kReportedVolume:total("kReportedVolume"),minCoverage:Math.min(...eligible.map(x=>x.kQty/x.kReportedVolume)),
 orderedPositive:total("positive"),orderedOver20:alerts.length,windowsOver20:eligible.filter(x=>x.alerts.length).length,
 mismatchedResults:eligible.filter(x=>x.results[0]!==x.results[1]).length,reverseAlerts:total("reverseAlerts"),
 best:best(positives),gapBest:best(gapSignals),responses:responses(alerts),positiveResponses:responses(positives),summary};
await writeFile(path.join(dir,"replay-holdout.json"),JSON.stringify(result,null,2));
const {summary:details,...totals}=result;
console.log(JSON.stringify(totals,null,2));
