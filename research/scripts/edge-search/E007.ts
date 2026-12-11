import {run,markets,quotes,qs} from "./run.js";
import {series,sensors,read} from "./inputs.js";
import {guidance,coastal} from "../../src/edgesearch/weather.js";
import {bet,type Bet} from "../../src/edgesearch/math.js";
await run("E007",async()=>{
 const values=sensors.map(s=>guidance(read(s),s));
 if(values.some(m=>!m.size))throw Error("empty guidance "+values.map(m=>m.size));
 const plans=coastal(series.E007.map((s,i)=>({series:s,coast:values[2*i],inland:values[2*i+1],ms:markets(s)})));
 const book=await quotes("E007",plans);
 const bets:Bet[]=[];
 for(const p of plans){
  const q=book.get(qs(p));
  if(!q||!Number.isFinite(p.m.y))continue;
  const b=bet(p,q,false);
  if(b&&b.entry<=.90)bets.push(b);
 }
 return {bets,audit:{days:values.map(m=>m.size),planned:plans.length,quoted:book.size}};
});
