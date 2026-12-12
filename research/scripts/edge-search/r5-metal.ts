import {readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {data} from "./public.js";
import {fields} from "./r2-score.js";
import {cached,get,progress} from "./r2-public.js";
import {date,day,sec} from "../../src/edgesearch/math.js";
import type {Bar} from "../../src/edgesearch/metalFlow.js";

const source=(file:string)=>JSON.parse(readFileSync(join(data,"kalshi-perps",file+".json"),"utf8"));
export function funding(ticker:string){
 const m=source("markets").markets.find((m:any)=>m.ticker===ticker);
 if(m.asset_class!=="Metals"||Number(m.tick_size)!==.0001||Number(m.minimum_quantity)!==1)throw Error("market convention");
 return source("kalshi-funding").funding_rates.filter((r:any)=>r.market_ticker===ticker)
  .map((r:any)=>({at:sec(r.funding_time),rate:Number(r.funding_rate)})).sort((a:any,b:any)=>a.at-b.at) as {at:number;rate:number}[];
}
export async function metal(ticker:string){
 if(!process.argv.includes("--metal"))throw Error("requires --metal for dedicated request budget");
 const payments=funding(ticker);
 const id=ticker==="KXGOLDPERP"?"E076":"E077";
 const map=new Map<number,Bar>();
 const end=sec("2026-12-10");
 for(let t=Math.floor(payments[0].at/day)*day-day;t<end;t+=day){
  const url="https://external-api.kalshi.com/trade-api/v2/margin/markets/"+ticker+"/candlesticks?period_interval=1&start_ts="+t+"&end_ts="+(t+day);
  const values:number[][]=await cached(id,url,async()=>{
   const j=JSON.parse(await get(url));
   if(j.ticker!==ticker||j.candlesticks.length>1441)throw Error("schema");
   return j.candlesticks.map((c:any)=>[Number(c.end_period_ts),Number(c.bid?.close),Number(c.ask?.close)]);
  });
  for(const [at,b,a] of values)if(b>0&&a>=b&&at>=t&&at<=t+day)map.set(at,{t:at,b,a});
  if(t/day%20===0)progress("metals "+ticker+" through "+date(t)+" bars "+map.size);
 }
 progress("metals "+ticker+" complete "+map.size);
 return {ticker,payments,map};
}
if(process.argv.includes("--stage")){
 if(existsSync(fields("E076",".json"))||existsSync(fields("E077",".json")))throw Error("already scored");
 for(const t of ["KXPLATINUMPERP","KXPALLADIUMPERP","KXGOLDPERP"])await metal(t);
}
