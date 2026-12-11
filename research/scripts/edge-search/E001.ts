import {best,sec,split,type Bet} from "../../src/edgesearch/math.js";
import {reports,hours,calibrate} from "../../src/edgesearch/weather.js";
import {run,markets,quotes,qs} from "./run.js";
import {read} from "./inputs.js";

await run("E001",async()=>{
 const ms=markets("KXTEMPLAXHS"),obs=reports(read("LAX"));
 const plans=hours(ms,obs),bins=calibrate(plans,sec(split));
 const book=await quotes("E001",plans);
 const bets:Bet[]=[];
 for(const p of plans){
  const q=book.get(qs(p));
  if(!q||!Number.isFinite(p.m.y))continue;
  const b=best(p,q,bins[Number(p.signal.bin)].p,.03);
  if(b)bets.push(b);
 }
 return {bets,audit:{observations:obs.size,planned:plans.length,quotes:book.size,bins}};
});
