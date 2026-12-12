import {appendFileSync,readFileSync,existsSync,unlinkSync,writeFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as pause} from "node:timers/promises";
import {createHash} from "node:crypto";
import {check,api,out} from "./public.js";
// Keep round budgets, logs and unfinished stages disjoint when reusing the R2 loaders.
const round=process.argv.includes("--r3")||/[\\/](?:E(?:014|030|035|04[3-9]|0[5-9]\d)|r3-[^\\/]+)\.ts$/.test(process.argv[1])?"R3":"R2";
const fourth=process.argv.includes("--r4")||/[\\/](?:E(?:05[23]|05[7-9]|06\d)|r4-[^\\/]+)\.ts$/.test(process.argv[1]);
const fifth=process.argv.includes("--r5")||/[\\/](?:E(?:069|07\d)|r5-[^\\/]+)\.ts$/.test(process.argv[1]);
const batch=fifth?"R5":fourth?"R4":round;
// R4 source review can overlap the K-only listing pass. One writer per file,
// disjoint hosts and caps. Keep the original start times for rate limiting.
const extra=!fifth&&fourth&&process.argv.includes("--sources");
const metal=fifth&&process.argv.includes("--metal");
const events2=fifth&&process.argv.includes("--events2");
const quakes=fifth&&process.argv.includes("--usgs");
const record=join(out,batch+(metal?"-metal":events2?"-events":quakes?"-usgs":extra?"-sources":"")+"-http.jsonl");
const other=join(out,"R4"+(extra?"":"-sources")+"-http.jsonl");
const additional=()=>!fifth&&fourth&&existsSync(other)?readFileSync(other,"utf8").split("\n").filter(Boolean).map(s=>JSON.parse(s)).filter(x=>x.url):[];
const log=fileURLToPath(new URL("../../../.holding/codex-edge-search-progress.log",import.meta.url));
const records=existsSync(record)?readFileSync(record,"utf8").split("\n").filter(Boolean).map(s=>JSON.parse(s)).filter(x=>x.url):[];
export function progress(step:string){
 const channel=fifth?(events2?" V":metal?" M":quakes?" U":" K"):"";
 const line=new Date().toTimeString().slice(0,8)+" "+batch+channel+" "+step+" HTTP "+(records.length+additional().length);
 appendFileSync(log,line+"\n");
 console.log(line);
}
const allowed=["api.elections.kalshi.com","query1.finance.yahoo.com","fred.stlouisfed.org","www.treasurydirect.gov","mesonet.agron.iastate.edu","home.treasury.gov","api.fiscaldata.treasury.gov"];
const third=["api.elections.kalshi.com","external-api.kalshi.com","fred.stlouisfed.org","mesonet.agron.iastate.edu",
 "www.tsa.gov","www.dol.gov","oui.doleta.gov","www.ishares.com","www.eia.gov","docs.kalshi.com","markets.newyorkfed.org"];
const fourthHosts=[
 "accounts.intuit.com","api.coinbase.com","api.elections.kalshi.com","baseballsavant.mlb.com",
 "cdn.robinhood.com","explore.zoom.us","external-api.kalshi.com","fred.stlouisfed.org",
 "help.zscaler.com","investor.apple.com","investor.cisco.com","investor.costco.com",
 "investor.duolingo.com","investor.lululemon.com","investor.nvidia.com","investor.qualcomm.com",
 "investor.tjx.com","investors.broadcom.com","investors.carvana.com","investors.ebayinc.com",
 "investors.intuit.com","investors.lyft.com","investors.micron.com","investors.robinhood.com",
 "investors.zoom.us","ir.aboutamazon.com","ir.amd.com","ir.crowdstrike.com",
 "ir.intel.com","ir.nio.com","ir.roku.com","ir.zscaler.com",
 "mesonet.agron.iastate.edu","press.carvana.com","www.amd.com","www.broadcom.com",
 "www.businesswire.com","www.carvana.com","www.coinbase.com","www.crowdstrike.com",
 "www.federalreserve.gov","www.globenewswire.com","www.intuit.com","www.mlb.com",
 "www.nio.com","www.notified.com","www.prnewswire.com","www.roku.com",
 "www.tjx.com","www.zoom.com","www.zscaler.com",
];
// Exactly one writer. Count unsuccessful requests too, including robots and redirects.
export async function get(url:string){
 const u=new URL(url);
 const usgs=["earthquake.usgs.gov","www.usgs.gov"];
 const hosts=fifth?(quakes?usgs:["api.elections.kalshi.com","external-api.kalshi.com","docs.kalshi.com"]):fourth?fourthHosts:round==="R3"?third:allowed;
 if(fifth&&/KXNHL|MVE.*CROSSCATEGORY/i.test(url))throw Error("outside R5");
 if(fifth&&u.pathname!=="/robots.txt"&&(metal||events2)!==(u.host==="external-api.kalshi.com"))throw Error("separate host writer");
 if(u.protocol!=="https:"||u.username||u.password||!hosts.includes(u.host))throw Error("bad URL");
 if(extra&&u.host==="api.elections.kalshi.com")throw Error("separate writer");
 const prev=[...records,...additional()].filter(x=>x.host===u.host).sort((a,b)=>b.start.localeCompare(a.start))[0];
 const delay=fourth&&u.host==="www.businesswire.com"?10500:u.host==="mesonet.agron.iastate.edu"?16000:fourth?1400:round==="R3"?1360:1450;
 if(prev)await pause(Math.max(0,delay+Date.parse(prev.start)-Date.now()));
 const id=records.length+1;
 // R5 word archive, metals and other events have independent budgets. The
 // latter starts after all metal collection finishes on external-api.
 if(id>(fifth?(metal?250:events2?2650:quakes?100:3000):fourth?(extra?800:5200):6000))throw Error("HTTP cap");
 const rec={id,host:u.host,url,...check(),start:new Date().toISOString()};
 records.push(rec);
 appendFileSync(record,JSON.stringify(rec)+"\n");
 const r=await fetch(url,{redirect:"manual",headers:{"user-agent":"research-readonly/1.0"},signal:AbortSignal.timeout(40000)});
 const s=await r.text();
 appendFileSync(record,JSON.stringify({id,end:new Date().toISOString(),status:r.status,bytes:Buffer.byteLength(s),hash:hash(s)})+"\n");
 if(!r.ok)throw Error(id+" HTTP "+r.status+(fourth&&r.status>=300&&r.status<400?" "+r.headers.get("location")?.split("?")[0]:round==="R3"&&u.host==="external-api.kalshi.com"?" "+s.slice(0,200):""));
 return s;
}
export const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
export async function cached<T>(id:string,key:string,fn:()=>Promise<T>):Promise<T>{
 const f=join(out,batch+"-"+id+"-"+hash(key).slice(0,24)+".tmp");
 if(existsSync(f))return JSON.parse(readFileSync(f,"utf8"));
 const x=await fn();
 const s=JSON.stringify(x);
 if(check().used+Buffer.byteLength(s)>285000000)throw Error("archive limit");
 writeFileSync(f,s,{flag:"wx"});
 return x;
}
export function clear(id:string){
 if(!/^E\d\d\d$/.test(id))throw Error("bad id");
 for(const f of readdirSync(out))if(f.startsWith(batch+"-"+id+"-")&&f.endsWith(".tmp"))unlinkSync(join(out,f));
}
export async function k(route:string){return JSON.parse(await get((events2?"https://external-api.kalshi.com/trade-api/v2":api)+route))}
if(process.argv.includes("--robots")){
 for(const host of allowed)try{console.log(host,(await get("https://"+host+"/robots.txt")).slice(0,2000))}catch(e){console.log(host,String(e))}
 progress("source robots checked");
}
if(process.argv.includes("--meta")){
 console.log(await k("/historical/cutoff"),JSON.stringify(await k("/events/fee_changes")).slice(0,500));
 const ss=(await k("/series")).series;
 const tickers=process.argv.slice(process.argv.indexOf("--meta")+1);
 for(const s of ss)if(tickers.includes(s.ticker)||/^KX(INX$|INXU|NASDAQ100$|FM30|10YRRATE|AAAGASD$|RAINNYC$|TRUMPMENTION$|BTCDIFF|SPOTIFYD$|TEMPNYCHS$|SOCCER|BTC15M$|ETH15M$|HIGHNY$|DJI$|JOBLESSCLAIMS$|EIACRUDEW$)/.test(s.ticker))console.log(s.ticker,s.fee_type,s.fee_multiplier,s.frequency,s.title);
 for(const sym of tickers){
  const ev=(await k("/events?series_ticker="+sym+"&limit=200&status=settled")).events;
  console.log(sym,ev.length,ev[0]?.event_ticker,ev.at(-1)?.event_ticker,ev[0]?.title);
 }
 progress("metadata checked");
}
