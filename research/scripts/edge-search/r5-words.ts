import {existsSync} from "node:fs";
import {cached,k,progress,hash} from "./r2-public.js";
import {fields,loadRows,lines,save} from "./r2-score.js";
import {book,type M} from "./r2-market.js";
import {date,sec,groups,openAt,type Plan} from "../../src/edgesearch/math.js";
import {schedule} from "../../src/edgesearch/documents.js";
export const cut="2026-04-01";
const id="E069";
export async function words(){
 const all=new Map<string,M>();
 const calls=loadRows<string[]>("R4","-calls.ndjson");
 const subs=new Map(calls.map(([,e,v])=>[e,v]));
 const names=["KXFEDMENTION","KXHEARINGMENTION","KXSECPRESSMENTION","KXTRUMPMENTION","KXNBAMENTION","KXNFLMENTION"];
 for(const s of names){
  let cursor="";
  do{
   const route="/events?series_ticker="+s+"&limit=200&status=settled"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
   const page:{rows:string[][];cursor:string}=await cached(id,route,async()=>{
    const j=await k(route);
    return {rows:j.events.map((e:any)=>[e.event_ticker,e.sub_title??""]),cursor:j.cursor};
   });
   for(const [e,v] of page.rows)subs.set(e,v);
   cursor=page.cursor;
  }while(cursor);
 }
 const at=new Map<string,number>();
 for(const [e,v] of subs){
  if(/^before/i.test(v))continue;
  let t=schedule(v.replace(/^.*originally scheduled for /i,"").trim());
  const m=e.match(/-(\d\d)([A-Z]{3})(\d\d)/);
  if(!Number.isFinite(t)&&m&&!e.startsWith("KXEARNINGS")&&!e.startsWith("KXSECPRESS"))t=sec(m[3]+" "+m[2]+" 20"+m[1]+" 00:00 UTC");
  if(Number.isFinite(t)&&date(t)<="2026-12-10")at.set(e,t);
 }
 // Pull only issuer series that have a dated event in the relevant window.
 for(const old of [false,true]){
  const symbols=new Set([...at].filter(([,t])=>old?date(t)<="2026-10-12":date(t)>="2026-10-01").map(([e])=>e.split("-")[0]));
  let i=0;
  for(const s of symbols){
   let cursor="";
   do{
    const route=(old?"/historical/markets?":"/markets?status=settled&")+"series_ticker="+s+"&limit=1000"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
    const page:{rows:M[];cursor:string}=await cached(id,route,async()=>{
     const j=await k(route);
     return {rows:j.markets.filter((m:any)=>at.has(m.event_ticker)).map((m:any)=>({
       event:m.event_ticker,ticker:m.ticker,open:sec(m.open_time),close:sec(m.close_time),paid:sec(m.settlement_ts),
       expected:sec(m.expected_expiration_time),label:m.yes_sub_title,old,y:m.result==="yes"?1:m.result==="no"?0:-1
     })),cursor:j.cursor};
    });
    for(const m of page.rows)all.set(m.ticker,m);
    cursor=page.cursor;
   }while(cursor);
   if(++i%30===0)progress(id+" archive="+old+" series "+i+"/"+symbols.size+" lines "+all.size);
  }
 }
 const plans:Plan[]=[],budget=[700,700];
 const open=[...all.values()].filter(m=>openAt(m,at.get(m.event)!));
 const events=[...groups(open,m=>m.event)].sort(([a],[b])=>hash(a).localeCompare(hash(b)));
 for(const [e,ms] of events){
  const t=at.get(e)!,side=Number(date(t)>=cut),n=ms.filter(m=>m.old).length;
  if(n>budget[side])continue;
  budget[side]-=n;
  for(const m of ms)plans.push({m,d:date(t),at:t,signal:{subtitle:subs.get(e),label:m.label,old:m.old}});
 }
 const audit={dated:at.size,lines:all.size,open:open.length,events:events.length,budget,selected:plans.length};
 progress(id+" roster "+JSON.stringify(audit));
 const quotes=await book(id,plans,60,3600);
 return {plans,quotes,audit};
}
if(process.argv.includes("--stage")){
 if(existsSync(fields(id,".json")))throw Error("already screened");
 // Only check if basketball combinations can be linked, discard all prices and results.
 for(const s of ["KXMVENBASINGLEGAME","KXMVENBAMULTIGAMEEXTENDED","KXMVEMENTIONSSINGLE"]){
  const path="-"+s+"-legs.json";
  if(existsSync(fields("R5",path)))continue;
  const j=await k("/markets?status=settled&series_ticker="+s+"&limit=100&mve_filter=only");
  const rows=j.markets.map((m:any)=>({ticker:m.ticker,open:m.open_time,legs:m.mve_selected_legs,collection:m.mve_collection_ticker}));
  save("R5",path,JSON.stringify(rows));
  console.log(s,rows.length,rows[0]);
 }
 progress("MVE schema checked");
 await words();
 progress("E069 quote stage complete");
}
