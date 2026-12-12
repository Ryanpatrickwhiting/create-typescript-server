import {markets,series} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {readings,repo} from "../../src/edgesearch/readings.js";
import {cached,get} from "./r2-public.js";
const id="E048",cut="2026-09-15";
await run(id,cut,async()=>{
 const ms=(await markets(id)).flat();
 const values=await series(id,"SOFR");
 const source="https://markets.newyorkfed.org/api/rates/secured/bgcr/search.json?startDate=2026-07-01&endDate=2026-12-10";
 const b=await cached(id,source,async()=>{
  const obj=JSON.parse(await get(source));
  const data:Record<string,number>={};
  for(const r of obj.refRates){
   if(r.type!=="BGCR"||!(r.percentRate>0)||!r.effectiveDate||r.effectiveDate in data)throw Error("BGCR record");
   data[r.effectiveDate]=Number(r.percentRate);
  }
  if(!Object.keys(data).length)throw Error("no BGCR");
  return data;
 });
 const a=values.map(({d,v})=>({d,v:[v[0],b[d]??0]}));
 const {plans,errors}=readings(ms,cut,-7200,t=>repo(t,a));
 return {plans,quotes:await book(id,plans,60,3600),audit:{markets:ms.length,records:a.length,errors}};
});
