import {run,markets,quotes} from "./run.js";
import {spreads,nba} from "../../src/edgesearch/sports.js";
await run("E005",async()=>{
 const games=markets("KXNBAGAME");
 const pairs=spreads(games,markets("KXNBASPREAD"));
 const book=await quotes("E005",pairs.flatMap(pair=>[pair.game,pair.line]));
 const {bets,matched}=nba(pairs,book);
 return {bets,audit:{pairs:pairs.length,matched,quotes:book.size}};
});
