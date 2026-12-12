import {markets,series} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {readings,mortgage} from "../../src/edgesearch/readings.js";
const id="E014",cut="2023-01-01";
await run(id,cut,async()=>{
 const ms=(await markets(id)).flat();
 const a=await series(id,"DGS10,MORTGAGE30US");
 const {plans,errors}=readings(ms,cut,14*3600,t=>mortgage(t,a));
 return {plans,quotes:await book(id,plans,60,3600),audit:{markets:ms.length,records:a.length,errors}};
});
