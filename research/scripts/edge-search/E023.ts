import {list,book} from "./r2-market.js";
import {run} from "./r2-score.js";
import {asos} from "./r2-asos.js";
import {rain,rainCut} from "../../src/edgesearch/metar.js";
const id="E023";
await run(id,rainCut,async()=>{
 const ms=await list(id,"KXRAINNYC","2021-09-08");
 const obs=await asos(id,"NYC",2021);
 for(let y=2022;y<=2026;y++)for(const [k,r] of await asos(id,"NYC",y))obs.set(k,r);
 const {plans,cells}=rain(ms,obs);
 return {plans,quotes:await book(id,plans,60),audit:{cells,hours:obs.size,events:new Set(ms.map(x=>x.event)).size}};
});
