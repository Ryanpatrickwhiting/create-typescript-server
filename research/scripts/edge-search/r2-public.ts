import {appendFileSync,readFileSync,existsSync,unlinkSync,writeFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as pause} from "node:timers/promises";
import {createHash} from "node:crypto";
import {check,api,out} from "./public.js";
// Keep round budgets, logs and unfinished stages disjoint when reusing the R2 loaders.
const round=process.argv.includes("--r3")||/[\\/](?:E(?:014|030|035|04[3-9]|0[5-9]\d)|r3-[^\\/]+)\.ts$/.test(process.argv[1])?"R3":"R2";
const record=join(out,round+"-http.jsonl");
const log=fileURLToPath(new URL("../../../.holding/codex-edge-search-progress.log",import.meta.url));
const records=existsSync(record)?readFileSync(record,"utf8").split("\n").filter(Boolean).map(s=>JSON.parse(s)).filter(x=>x.url):[];
export function progress(step:string){
 const line=new Date().toTimeString().slice(0,8)+" "+round+" "+step+" HTTP "+records.length;
 appendFileSync(log,line+"\n");
 console.log(line);
}
const allowed=["api.elections.kalshi.com","query1.finance.yahoo.com","fred.stlouisfed.org","www.treasurydirect.gov","mesonet.agron.iastate.edu","home.treasury.gov","api.fiscaldata.treasury.gov"];
const third=["api.elections.kalshi.com","external-api.kalshi.com","fred.stlouisfed.org","mesonet.agron.iastate.edu",
 "www.tsa.gov","www.dol.gov","oui.doleta.gov","www.ishares.com","www.eia.gov","docs.kalshi.com","markets.newyorkfed.org"];
// Exactly one writer. Count unsuccessful requests too, including robots and redirects.
export async function get(url:string){
 const u=new URL(url);
 if(u.protocol!=="https:"||u.username||u.password||!(round==="R3"?third:allowed).includes(u.host))throw Error("bad URL");
 const prev=records.findLast(x=>x.host===u.host);
 const delay=u.host==="mesonet.agron.iastate.edu"?16000:round==="R3"?1360:1450;
 if(prev)await pause(Math.max(0,delay+Date.parse(prev.start)-Date.now()));
 const id=records.length+1;
 if(id>6000)throw Error("HTTP cap");
 const rec={id,host:u.host,url,...check(),start:new Date().toISOString()};
 records.push(rec);
 appendFileSync(record,JSON.stringify(rec)+"\n");
 const r=await fetch(url,{redirect:"manual",headers:{"user-agent":"research-readonly/1.0"},signal:AbortSignal.timeout(40000)});
 const s=await r.text();
 appendFileSync(record,JSON.stringify({id,end:new Date().toISOString(),status:r.status,bytes:Buffer.byteLength(s),hash:hash(s)})+"\n");
 if(!r.ok)throw Error(id+" HTTP "+r.status+(round==="R3"&&u.host==="external-api.kalshi.com"?" "+s.slice(0,200):""));
 return s;
}
export const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
export async function cached<T>(id:string,key:string,fn:()=>Promise<T>):Promise<T>{
 const f=join(out,round+"-"+id+"-"+hash(key).slice(0,24)+".tmp");
 if(existsSync(f))return JSON.parse(readFileSync(f,"utf8"));
 const x=await fn();
 const s=JSON.stringify(x);
 if(check().used+Buffer.byteLength(s)>285000000)throw Error("archive limit");
 writeFileSync(f,s,{flag:"wx"});
 return x;
}
export function clear(id:string){
 if(!/^E\d\d\d$/.test(id))throw Error("bad id");
 for(const f of readdirSync(out))if(f.startsWith(round+"-"+id+"-")&&f.endsWith(".tmp"))unlinkSync(join(out,f));
}
export async function k(route:string){return JSON.parse(await get(api+route))}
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
