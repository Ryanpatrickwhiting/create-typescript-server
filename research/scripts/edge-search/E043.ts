import {existsSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {data} from "./public.js";
import {list,book} from "./r2-market.js";
import {clear,progress} from "./r2-public.js";
import {fields,lines,save} from "./r2-score.js";
import {observe,take,type Observation} from "../../src/edgesearch/information.js";
import {split43,openings,decision,residualSlope} from "../../src/edgesearch/confirmation.js";
const id="E043";
if(!process.argv.includes("--collect")||existsSync(fields(id,".json"))){
 console.log(readFileSync(fields(id,".json"),"utf8"));
}else{
 const report:any={id,cut:split43},all:Observation[]=[];
 for(const asset of ["BTC","ETH"] as const){
  const markets=await list(id,"KX"+asset+"15M","2025-10-01");
  const {eligible,plans}=openings(markets,asset,d=>gunzipSync(readFileSync(join(data,"funding-carry",asset+"-USD",d+".jsonl.gz")))
   .toString().trim().split("\n").map(s=>JSON.parse(s)));
  progress(id+" "+asset+" "+plans.length+" bursts of "+eligible+" half-hours");
  const quotes=await book(id,plans,1,60);
  const rows=observe(plans,quotes);
  if(rows.some(r=>r.at!==r.t||r.x!==-Number(r.signal.burstX)))throw Error("signal or quote clock");
  report[asset]={markets:markets.length,eligible,plans:plans.length,quoted:rows.length,first:plans[0]?.d,last:plans.at(-1)?.d};
  all.push(...rows);
 }
 const bets=[];
 for(const asset of ["BTC","ETH"]){
  const rows=all.filter(r=>r.ticker.startsWith("KX"+asset+"15M-"));
  const info=residualSlope(rows.filter(r=>r.date>=split43));
  console.log(asset,"information",info);
  const s=take(rows,split43);
  const scores=decision(s.bets);
  report[asset]={...report[asset],info,...scores,peak:s.peak,drag:s.drag};
  bets.push(...s.bets);
 }
 // Avoid the ordinary single-population checker. This declaration has two
 // populations, no fitted coefficient, and daily sums as its deciding unit.
 save(id,"-quotes.ndjson",lines(all));
 save(id,"-bets.ndjson",lines(bets));
 save(id,".json",JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
 for(const asset of ["BTC","ETH"]){
  const r=report[asset];
  progress(id+" "+asset+" early "+r.early.mean.toFixed(3)+"c late "+r.late.mean.toFixed(3)+"c pooled "+r.pooled.n+" bets "+r.days.n+" days t="+r.days.t.toFixed(3)+(r.qualifies?" forward candidate":" chance closed"));
 }
 clear(id);
}
