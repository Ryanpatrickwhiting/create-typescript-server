import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {data,out} from "./public.js";
import {list,book,type M} from "./r2-market.js";
import {cached,progress} from "./r2-public.js";
import {run} from "./r2-score.js";
import {pressure} from "../../src/edgesearch/volume.js";
const id="E042";
// Reuse the existing R2 listing while E027 is still in progress. Never read E027 quotes.
function staged(){
 const ms=new Map<string,M>();
 for(const f of readdirSync(out).filter(f=>/^R2-E027-\w+\.tmp$/.test(f))){
  const body=readFileSync(join(out,f),"utf8");
  if(!body.startsWith('{"ms":'))continue;
  for(const m of JSON.parse(body).ms as M[]){
   if(!m.ticker.startsWith("KXBTC15M-"))throw Error("wrong market");
   ms.set(m.ticker,m);
  }
 }
 if(ms.size!==34260)throw Error("incomplete R2 listing");
 return [...ms.values()];
}
const prepare=()=>cached(id,"volume-selection",async()=>{
 const ms=process.argv.includes("--prepare")?staged():await list(id,"KXBTC15M","2025-10-01");
 const plans=pressure(ms,d=>gunzipSync(readFileSync(join(data,"funding-carry","BTC-USD",d+".jsonl.gz")))
  .toString().trim().split("\n").map(s=>JSON.parse(s)));
 return {plans,audit:{markets:ms.length}};
});
if(process.argv.includes("--prepare")){
 const a=await prepare();
 progress(id+" reused "+a.audit.markets+" existing listings for "+a.plans.length+" volume plans");
}else await run(id,"2026-07-01",async()=>{
 const a=await prepare();
 return {...a,quotes:await book(id,a.plans,1,60)};
});
