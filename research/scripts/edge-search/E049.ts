import {markets,tsa} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {readings,traffic} from "../../src/edgesearch/readings.js";
import {passengers} from "../../src/edgesearch/tsa.js";
const id="E049",cut="2025-01-01";
await run(id,cut,async()=>{
 const ms=(await markets(id)).flat();
 const a=passengers(await tsa());
 const {plans,errors}=readings(ms,cut,20*3600,t=>traffic(t,a),a);
 return {plans,quotes:await book(id,plans,60,3600),audit:{markets:ms.length,records:a.size,errors}};
});
