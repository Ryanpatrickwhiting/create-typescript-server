import {markets,series} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {readings,retail,byDay} from "../../src/edgesearch/readings.js";
const id="E045",cut="2025-01-01";
await run(id,cut,async()=>{
 const ms=(await markets(id)).flat();
 const hist=byDay(ms);
 const a=await series(id,"GASREGW");
 const {plans,errors}=readings(ms,cut,-54*3600,t=>retail(t,a,hist));
 return {plans,quotes:await book(id,plans,60,3600),audit:{markets:ms.length,records:a.length,errors}};
});
