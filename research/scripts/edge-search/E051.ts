import {markets} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {asos} from "./r2-asos.js";
import {peak,loadCut} from "../../src/edgesearch/states.js";
const id="E051";
await run(id,loadCut,async()=>{
 const [ms]=await markets(id);
 const dfw=await asos(id,"DFW",2026),iah=await asos(id,"IAH",2026);
 const {plans,...audit}=peak(ms,dfw,iah);
 return {plans,quotes:await book(id,plans,60,3600),audit:{dfw:dfw.size,iah:iah.size,...audit}};
});
