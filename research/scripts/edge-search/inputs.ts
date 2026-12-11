import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { get, k, check, progress, out } from "./public.js";
import { createHash } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";

export const series:Record<string,string[]>={
 E001:['KXTEMPLAXHS'],E002:['KXYTVIEWSW'],E003:['KXBTC15M'],E004:['KXETH15M'],
 E005:['KXNBAGAME','KXNBASPREAD'],E006:['KXNHLGAME'],E007:['KXHIGHLAX','KXHIGHTSFO','KXHIGHTSAN','KXHIGHMIA'],E008:['KXTSAW'],
 E009:['KXAAAGASD','KXAAAGASDCA','KXAAAGASDFL','KXAAAGASDNY','KXAAAGASDTX']
};
export const sensors=['KLAX','KBUR','KSFO','KSJC','KSAN','KRNM','KMIA','KOPF'];
const path=(s:string)=>join(out,"R1-stage-"+s);
export const read=(s:string)=>readFileSync(path(s),"utf8");
export function dump(s:string,body:string){
 const x=check();
 if(Buffer.byteLength(body)+x.used>279_000_000)throw Error('archive');
 writeFileSync(path(s),body);
}
export async function cached(s:string,producer:()=>Promise<string>){
 if(!existsSync(path(s)))dump(s,await producer());
 return read(s);
}
export function clear(s:string){
 if(!/^[\w.-]+$/.test(s))throw Error("name");
 if(existsSync(path(s)))unlinkSync(path(s));
}
export async function page(route:string){
 for(let i=0;;i++){
  try{return await k(route)}
  catch(e){
   if(i===2||!(/ 429 | 5\d\d |fetch failed|timeout/i.test(String(e))))throw e;
   await pause((i+1)*10000);
  }
 }
}
export function digest(x:string){return createHash("sha256").update(x).digest('hex').slice(0,16)}
export async function listing(s:string,hist:boolean,from:string){
 const result:any[]=[];
 let cursor="";
 for(let i=0;i<50;i++){
  const base=hist?"/historical/markets?":"/markets?status=settled&min_close_ts="+Date.parse(from)/1000+"&max_close_ts="+Date.parse("2026-12-11T00:00Z")/1000+"&";
  const j=await page(base+"series_ticker="+s+"&limit=1000"+(cursor?"&cursor="+encodeURIComponent(cursor):""));
  if(!Array.isArray(j.markets))throw Error("market response");
  for(const m of j.markets){
   if(!m.ticker||!m.event_ticker)throw Error("identity");
   if(m.close_time.slice(0,10)<from)continue;
   result.push([m.ticker,m.event_ticker,m.strike_type,m.floor_strike,m.open_time,m.close_time,m.expected_expiration_time,m.settlement_ts,m.result,
    s==="KXYTVIEWSW"?m.rules_primary:null,s==="KXTSAW"||s.startsWith("KXAAAGASD")?m.expiration_value:null]);
  }
  if(!j.cursor||hist&&j.markets.some((m:any)=>m.close_time.slice(0,10)<from))return result;
  cursor=j.cursor;
 }
 throw Error("page bound");
}
export async function load(id:string){
 const start=({E002:"2026-08-01",E006:"2026-10-01",E008:"2024-01-01",E009:"2026-08-26"} as Record<string,string>)[id]??"2026-10-12";
 for(const s of series[id]){
  const x=await cached(s,async()=>JSON.stringify([...(id==="E008"?[]:await listing(s,false,start)),...(start<"2026-10-12"?await listing(s,true,start):[])]));
  console.log(s,JSON.parse(x).length);
 }
 if(id==="E001")await cached("LAX",()=>get("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=LAX&data=metar&year1=2026&month1=10&day1=12&year2=2026&month2=12&day2=10&tz=Etc%2FUTC&format=onlycomma&latlon=no&elev=no&missing=M&trace=T&direct=no&report_type=1"));
 if(id==="E007")for(const a of sensors)await cached(a,async()=>{
  await pause(12000);
  return get("https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station="+a+"&model=GFS&sts=2026-10-12T00:00Z&ets=2026-12-09T00:00Z&format=csv");
 });
 if(id==="E008")for(const y of [2023,2024,2025,2026])await cached("TSA"+y,()=>get("https://www.tsa.gov/travel/passenger-volumes"+(y===2026?"":"/"+y)));
 progress(id+" listings and auxiliary data staged");
}
if(process.argv.includes("--stage")){
 console.log("fee overrides",JSON.stringify(await page("/events/fee_changes")).slice(0,500));
 for(const id of Object.keys(series))try{await load(id)}catch(e){progress(id+" stage interrupted "+String(e).slice(0,90))}
}
