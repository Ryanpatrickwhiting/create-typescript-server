import {readFileSync,existsSync} from "node:fs";
import {fields,save,lines} from "./r2-score.js";
import {cached,k,progress} from "./r2-public.js";
import {sec} from "../../src/edgesearch/math.js";
import type {M} from "./r2-market.js";
export type Word=M&{subtitle:string;series:string};
export function issuers():string[]{
 const a=JSON.parse(readFileSync(fields("R4","-metadata.json"),"utf8")).series.filter((s:any)=>s.ticker.startsWith("KXEARNINGSMENTION"));
 if(a.some((s:any)=>s.fee_type!=="quadratic"||s.fee_multiplier!==1))throw Error("issuer fee");
 return a.map((s:any)=>s.ticker).sort();
}
export async function words(s:string){
 return cached<Word[]>("E058",s,async()=>{
  const j=await k("/events?series_ticker="+s+"&limit=200&status=settled&with_nested_markets=true");
  if(j.cursor)throw Error("truncated series");
  const a:Word[]=[];
  let archive:any;
  for(const event of j.events){
   let ms=event.markets,old=false;
   if(!ms?.length){
    archive??=await k("/historical/markets?series_ticker="+s+"&limit=1000");
    if(archive.cursor)throw Error("truncated history");
    ms=archive.markets.filter((m:any)=>m.event_ticker===event.event_ticker);
    old=true;
   }
   for(const m of ms)a.push({series:s,event:m.event_ticker,ticker:m.ticker,open:sec(m.open_time),close:sec(m.close_time),paid:sec(m.settlement_ts),expected:sec(m.expected_expiration_time),kind:m.strike_type,x:NaN,cap:NaN,rules:"",label:m.yes_sub_title??"",title:event.title,subtitle:event.sub_title??"",value:"",y:m.result==="yes"?1:m.result==="no"?0:-1,old});
  }
  return a;
 });
}
if(process.argv.includes("--issuers")){
 if(!process.argv.includes("--collect")||existsSync(fields("E058",".json")))throw Error("closed");
 const all:Word[]=[];
 const series=issuers();
 for(const [i,s] of series.entries()){
  all.push(...await words(s));
  if(i%20===0)progress("E052/E058 listing "+(i+1)+"/"+series.length+" terms "+all.length);
 }
 const calls=[...new Map(all.map(x=>[x.event,[x.series,x.event,x.subtitle]])).values()];
 if(!existsSync(fields("R4","-calls.ndjson")))save("R4","-calls.ndjson",lines(calls));
 progress("E052/E058 "+calls.length+" listed calls for "+series.length+" series");
}
