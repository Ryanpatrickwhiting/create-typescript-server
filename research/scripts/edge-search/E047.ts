import {markets} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {metals,pairPlans} from "../../src/edgesearch/fixings.js";
import {progress} from "./r2-public.js";
const id="E047";
await run(id,"2026-11-10",async()=>{
 const [h,q]=await markets(id);
 const pairs=metals(h,q);
 progress(id+" pairs "+pairs.length+" archive legs "+pairs.flat().filter(p=>("old" in p.m)&&p.m.old).length);
 if(process.argv.includes("--budget"))throw Error("estimate only");
 // A missing hourly close makes the comparison impossible. Don't fetch
 // a second historical candle for such an event.
 const quotes=await book(id,pairs.map(p=>p[0]),1,60);
 const mates=pairs.filter(p=>quotes.has(p[0].m.ticker)).map(p=>p[1]);
 for(const [k,v] of await book(id,mates,1,60))quotes.set(k,v);
 const {plans,...audit}=pairPlans(pairs,quotes);
 return {plans,quotes,audit:{...audit,pairs:pairs.length}};
});
