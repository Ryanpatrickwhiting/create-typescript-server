import {run,markets,quotes} from "./run.js";
import {hockey,nhl} from "../../src/edgesearch/sports.js";
await run("E006",async()=>{
 const plans=hockey(markets("KXNHLGAME"));
 const book=await quotes("E006",plans);
 const {bets,...audit}=nhl(plans,book);
 return {bets,audit:{scheduled:plans.length,eligible:plans.filter(x=>x.signal.eligible).length,quotes:book.size,...audit}};
});
