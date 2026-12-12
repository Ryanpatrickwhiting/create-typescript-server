import {start,score} from "./r5-score.js";
import {list,book} from "./r2-market.js";
import {observe} from "../../src/edgesearch/information.js";
import {points} from "../../src/edgesearch/demand.js";
import {progress} from "./r2-public.js";
const id="E071";
if(start(id)){
 const ms=await list(id,"KXNBAPTS","2021-01-01");
 const {plans,...audit}=points(ms);
 progress(id+" targets "+plans.length+" "+JSON.stringify(audit));
 if(!ms.length||!plans.length)throw Error("inspect 30-point schema");
 const q=await book(id,plans,60,3600);
 score(id,"2026-10-01",observe(plans,q),{...audit,plans:plans.length,quotes:q.size});
}
