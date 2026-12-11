import {run,markets,quotes} from "./run.js";
import {viewPlans,viewBets} from "../../src/edgesearch/views.js";
await run("E002",async()=>{
 const {jobs,...audit}=viewPlans(markets("KXYTVIEWSW"));
 const book=await quotes("E002",jobs,60);
 return {bets:viewBets(jobs,book),audit:{...audit,qualified:jobs.length,priced:book.size}};
});
