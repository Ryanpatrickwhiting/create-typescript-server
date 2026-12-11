import {list,book} from "./r2-market.js";
import {run} from "./r2-score.js";
import {asos} from "./r2-asos.js";
import {transport} from "../../src/edgesearch/metar.js";
import {sec} from "../../src/edgesearch/math.js";
const id="E028";
await run(id,"2026-11-01",async()=>{
 const ms=await list(id,"KXTEMPNYCHS","2021-01-01");
 const ny=await asos(id,"NYC",2026),ewr=await asos(id,"EWR",2026);
 for(let y=2025;Math.min(...ms.map(m=>m.close))<sec((y+1)+"-01-01");y--){
  for(const [k,r] of await asos(id,"NYC",y))ny.set(k,r);
  for(const [k,r] of await asos(id,"EWR",y))ewr.set(k,r);
 }
 const plans=transport(ms,ny,ewr);
 return {plans,quotes:await book(id,plans,1,600),audit:{ny:ny.size,ewr:ewr.size,hours:new Set(ms.map(m=>m.event)).size}};
});
