import {run,markets,quotes,qs} from "./run.js";
import {passengers,tsaPlans,tsaProbability} from "../../src/edgesearch/tsa.js";
import {best,type Bet} from "../../src/edgesearch/math.js";
import {read} from "./inputs.js";
await run("E008",async()=>{
 const counts=passengers([2023,2024,2025,2026].map(y=>read("TSA"+y)));
 const {plans,errors,...audit}=tsaPlans(markets("KXTSAW"),counts);
 const book=await quotes("E008",plans,60);
 const bets:Bet[]=[];
 for(const p of plans){
  const q=book.get(qs(p));
  if(!q||!Number.isFinite(p.m.y))continue;
  const b=best(p,q,tsaProbability(errors,p.m.x,Number(p.signal.project)),.03);
  if(b)bets.push(b);
 }
 return {bets,audit:{...audit,planned:plans.length,errors,priced:book.size}};
});
