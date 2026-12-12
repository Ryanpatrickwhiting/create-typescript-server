import {run,loadRows} from "./r2-score.js";
import {get,cached} from "./r2-public.js";
import {list} from "./r2-market.js";
import {sec,day} from "../../src/edgesearch/math.js";
import {metals,spreadCut,reused} from "../../src/edgesearch/relative.js";
import type {Observation} from "../../src/edgesearch/information.js";
const id="E060";
async function books(){
 const rows=loadRows<Observation>("E047","-signals.ndjson");
 const gold=new Map<number,{a:number;b:number}>();
 for(let start=Math.floor(Math.min(...rows.map(r=>r.at))/day)*day;start<sec("2026-12-09");start+=day){
  const url="https://external-api.kalshi.com/trade-api/v2/margin/markets/KXGOLDPERP/candlesticks?period_interval=1&start_ts="+start+"&end_ts="+(start+day);
  const bars=await cached<number[][]>(id,url,async()=>{
   const data=JSON.parse(await get(url));
   if(data.ticker!=="KXGOLDPERP"||data.candlesticks.length>=10000)throw Error("gold");
   return data.candlesticks.filter((c:any)=>c.end_period_ts%1800===900)
    .map((c:any)=>[c.end_period_ts,Number(c.bid?.close),Number(c.ask?.close)]);
  });
  for(const [t,b,a] of bars)gold.set(t,{b,a});
 }
 return {rows,gold};
}
if(process.argv.includes("--preload")&&process.argv.includes("--sources")){
 console.log("loaded",(await books()).gold.size);
}else await run(id,spreadCut,async()=>{
 const {gold,rows}=await books();
 const silver=await list(id,"KXSILVER15M","2026-07-01");
 const plans=metals(rows,silver,gold);
 return {plans,quotes:reused(rows,plans),audit:{gold:gold.size,silver:silver.length,rows:rows.length}};
});
