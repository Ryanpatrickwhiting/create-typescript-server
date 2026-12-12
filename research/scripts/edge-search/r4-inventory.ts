import {existsSync} from "node:fs";
import {fields,save} from "./r2-score.js";
import {cached,k,progress} from "./r2-public.js";
if(!process.argv.includes("--collect"))throw Error("needs --collect");
if(!existsSync(fields("R4","-metadata.json"))){
 const cutoff=await k("/historical/cutoff"),overrides=await k("/events/fee_changes");
 const series=(await k("/series")).series.map(({ticker,fee_type,fee_multiplier,title,frequency}:any)=>({ticker,fee_type,fee_multiplier,title,frequency}));
 save("R4","-metadata.json",JSON.stringify({cutoff,overrides,series}));
 progress("catalogue "+series.length+" "+cutoff.market_settled_ts+" overrides "+overrides.event_fee_changes.length);
}
for(const s of process.argv.slice(3)){
 if(!/^K?X?[A-Z0-9]+$/.test(s)||s.includes("NHL"))throw Error("invalid");
 const data=await cached("inventory",s,async()=>{
  const j=await k("/events?series_ticker="+s+"&limit=200&status=settled");
  return {more:!!j.cursor,events:j.events.map((x:any)=>[x.event_ticker,x.title,x.sub_title,x.strike_date])}
 });
 console.log(s,data.events.length,data.more,data.events.slice(0,1),s.startsWith("KXEARNINGS")?data.events.slice(1):data.events.at(-1));
}
progress("metadata "+process.argv.slice(3).join(","));
