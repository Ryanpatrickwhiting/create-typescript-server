import {list,book} from "./r2-market.js";
import {run} from "./r2-score.js";
import {mentionPlans} from "../../src/edgesearch/calendar.js";
const id="E012";
await run(id,"2026-01-01",async()=>{
 const ms=await list(id,"KXTRUMPMENTION","2025-04-01");
 const plans=mentionPlans(ms);
 return {plans,quotes:await book(id,plans,60),audit:{events:new Set(ms.map(x=>x.event)).size}};
});
