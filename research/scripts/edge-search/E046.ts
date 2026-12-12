import {markets} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {quiet} from "../../src/edgesearch/fixings.js";
const id="E046";
await run(id,"2026-11-10",async()=>{
 const [a,b]=await markets(id);
 const plans=quiet(a,b);
 return {plans,quotes:await book(id,plans,1,60),audit:{two:a.length,five:b.length,calm:plans.filter(p=>p.signal.calm).length,ties:plans.filter(p=>p.signal.tie).length}};
});
