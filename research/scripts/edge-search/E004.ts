import {run,markets,quotes,qs} from "./run.js";
import {fixes,fade,cryptoBets} from "../../src/edgesearch/crypto.js";
import {coin} from "./local.js";
await run("E004",async()=>{
 const plans=fixes(markets("KXETH15M"),coin("ETH-USD"));
 const initial=await quotes("E004",plans,1,true);
 const targets=plans.flatMap(p=>{
  const q=initial.get(qs(p));
  return q?fade(p,q)??[]:[];
 });
 const book=await quotes("E004",targets,1,true);
 return {bets:cryptoBets(targets,book,false),audit:{planned:plans.length,initial:initial.size,targets:targets.length,priced:book.size}};
});
