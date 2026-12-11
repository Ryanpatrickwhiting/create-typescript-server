import {run,markets,quotes} from "./run.js";
import {fixes,cryptoBets} from "../../src/edgesearch/crypto.js";
import {coin} from "./local.js";
await run("E003",async()=>{
 const plans=fixes(markets("KXBTC15M"),coin("BTC-USD"),coin("BIP-20DEC30-CDE"));
 const book=await quotes("E003",plans,1,true);
 return {bets:cryptoBets(plans,book,true),audit:{planned:plans.length,priced:book.size}};
});
