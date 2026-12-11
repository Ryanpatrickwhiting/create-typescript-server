import {list,book} from "./r2-market.js";
import {run} from "./r2-score.js";
import {millPlans,gasCut} from "../../src/edgesearch/calendar.js";
const id="E013";
await run(id,gasCut,async()=>{
 const {plans,samples}=millPlans(await list(id,"KXAAAGASD","2023-09-18"));
 return {plans,quotes:await book(id,plans,60),audit:{samples}};
});
