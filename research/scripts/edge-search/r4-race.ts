import {readFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {get,progress,cached} from "./r2-public.js";
import {data} from "./public.js";
import {sec,day,date} from "../../src/edgesearch/math.js";
import {bars} from "../../src/edgesearch/crypto.js";
export async function prices(start:number){
 const panel:Map<number,number>[]=[];
 for(const coin of ["HYPE","SOL","XRP","BTC","ETH"]){
  const m=new Map<number,number>();
  for(let t=start;t<sec("2026-12-09");t+=day){
   if(coin==="BTC"||coin==="ETH"){
    const d=new Map<number,number>();
    bars(gunzipSync(readFileSync(join(data,"funding-carry",coin+"-USD",date(t)+".jsonl.gz"))).toString(),d);
    for(const [end,v] of d)if(end%300===0)m.set(end,v);
   }else{
    const url="https://api.coinbase.com/api/v3/brokerage/market/products/"+coin+"-USD/candles?start="+t+"&end="+(t+day-1)+"&granularity=FIVE_MINUTE";
    const a=await cached<number[][]>("E068",url,async()=>{
     const j=JSON.parse(await get(url));
     if(!Array.isArray(j.candles)||j.candles.length>288)throw Error("source time grid");
     return j.candles.map((r:any)=>[Number(r.start)+300,Number(r.close)]);
    });
    for(const [end,v] of a){
     if(!(end>t&&end<=t+day&&end%300===0&&v>0)||m.has(end))throw Error("invalid candle");
     m.set(end,v);
    }
   }
  }
  progress("E068 "+coin+" "+m.size+" completed 5m closes since "+date(start));
  panel.push(m);
 }
 return panel;
}
if(process.argv.includes("--preload")&&process.argv.includes("--sources"))await prices(sec("2026-10-01"));
