import {run,markets,quotes,qs} from "./run.js";
import {get} from "./public.js";
import {series} from "./inputs.js";
import {gasPlans,gasRate,stateWeights,regress} from "../../src/edgesearch/gas.js";
import {best,type Bet} from "../../src/edgesearch/math.js";

await run("E009",async()=>{
 const weights=stateWeights(await get("https://www.eia.gov/state/seds/sep_use/total/csv/use_all_phy.csv"));
 const {sample,plans,complete}=gasPlans(series.E009.map(markets),weights);
 const model=regress(sample);
 if(!model)throw Error("insufficient earlier observations "+sample.length+" complete "+complete);
 const book=await quotes("E009",plans,60);
 const bets:Bet[]=[];
 for(const p of plans){
  const q=book.get(qs(p));
  if(!q||!Number.isFinite(p.m.y))continue;
  const b=best(p,q,gasRate(p,model),.02);
  if(b)bets.push(b);
 }
 return {bets,audit:{planned:plans.length,complete,weights,model,priced:book.size}};
});
