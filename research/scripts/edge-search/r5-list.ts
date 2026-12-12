import {existsSync,readFileSync} from "node:fs";
import {get,k,progress} from "./r2-public.js";
import {fields,save} from "./r2-score.js";
if(!process.argv.includes("--collect"))throw Error("metadata only, requires --collect");
if(!existsSync(fields("R5","-metadata.json"))){
 for(const host of ["api.elections.kalshi.com","external-api.kalshi.com","docs.kalshi.com"]){
  try{console.log(host,(await get("https://"+host+"/robots.txt")).slice(0,2000))}catch(e){console.log(String(e))}
 }
 progress("robots check");
}
if(!existsSync(fields("R5","-metadata.json"))&&process.argv.includes("--go")){
 const cutoff=await k("/historical/cutoff"),overrides=await k("/events/fee_changes");
 const series=(await k("/series")).series.map(({ticker,fee_type,fee_multiplier,title,frequency}:any)=>({ticker,fee_type,fee_multiplier,title,frequency}));
 save("R5","-metadata.json",JSON.stringify({cutoff,overrides,series}));
 progress("catalogue "+series.length+" "+cutoff.market_settled_ts+" overrides "+overrides.event_fee_changes.length);
}
if(existsSync(fields("R5","-metadata.json"))){
const {series}=JSON.parse(readFileSync(fields("R5","-metadata.json"),"utf8"));
for(const s of process.argv.slice(2).filter(s=>/^KX[A-Z0-9]+$/.test(s))){
 if(existsSync(fields("R5","-"+s+".json")))continue;
 const j=await k("/events?series_ticker="+s+"&limit=200&status=settled");
 const info={more:!!j.cursor,events:j.events.map((x:any)=>[x.event_ticker,x.title,x.sub_title,x.strike_date])};
 save("R5","-"+s+".json",JSON.stringify(info));
 const t=series.find((x:any)=>x.ticker===s);
 console.log(s,t?.fee_type,t?.fee_multiplier,info.events.length,info.more,info.events[0],info.events.at(-1));
}
progress("series verified "+process.argv.slice(2).join(" "));
}
