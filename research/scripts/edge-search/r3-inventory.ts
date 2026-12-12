import {get,k,progress} from "./r2-public.js";
import {fields,save} from "./r2-score.js";
import {existsSync} from "node:fs";
if(!existsSync(fields("E043",".json"))||!process.argv.includes("--collect"))throw Error("E043 first");
const args=process.argv.slice(3);
for(const arg of args){
 if(arg.startsWith("https://")){
  try{
   const body=await get(arg);
   if(arg.includes("claims.asp")||arg.includes("ishares.com/us/")){
    const plain=body.replace(/<script[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ");
    console.log(arg,body.length,plain.match(/.{0,80}(?:released|updated|published|available|as of|shares outstanding|archiv|embargo|first publication).{0,130}/gi)?.slice(0,15));
   }else console.log(arg,body.length,body.slice(0,3000));
  }catch(e){console.log(arg,String(e))}
 }else if(arg.startsWith("terms=")){
  for(const s of arg.slice(6).split(",")){
   const ev=(await k("/events?status=settled&limit=1&series_ticker="+s)).events[0];
   if(!ev)continue;
   const j=await k((ev.event_ticker.startsWith("KX")?"/markets?status=settled&":"/historical/markets?")+"event_ticker="+ev.event_ticker+"&limit=100");
   const m=j.markets[0];
   if(!m){console.log(s,"no current record");continue;}
   // Never use outcomes or last prices for a schema probe.
   const {ticker,rules_primary,rules_secondary,open_time,expected_expiration_time,close_time,strike_type,floor_strike,cap_strike,yes_sub_title}=m;
   console.log(JSON.stringify({ticker,rules_primary,rules_secondary,open_time,expected_expiration_time,close_time,strike_type,floor_strike,cap_strike,yes_sub_title}));
  }
 }else{
  for(const s of arg.split(",")){
   if(!/^[A-Z0-9]+$/.test(s))throw Error("series");
   const f="-listing-"+s+".json";
   if(existsSync(fields("R3",f)))continue;
   const j=await k("/events?status=settled&limit=200&series_ticker="+s);
   const a=j.events;
   const meta={series:s,count:a.length,more:!!j.cursor,last:a[0]?.event_ticker,first:a.at(-1)?.event_ticker,title:a[0]?.title};
   console.log(meta);
   save("R3",f,JSON.stringify(meta));
  }
 }
}
progress("inventory "+args.join(" ").slice(0,100));
