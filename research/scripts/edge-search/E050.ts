import {markets} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {polls,pollCut} from "../../src/edgesearch/states.js";
const id="E050";
await run(id,pollCut,async()=>{
 const [ms]=await markets(id);
 const plans=polls(ms);
 return {plans,quotes:await book(id,plans,60,3600),audit:{markets:ms.length}};
});
