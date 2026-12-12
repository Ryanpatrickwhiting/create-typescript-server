import {information,observe} from "../../src/edgesearch/information.js";
import {onePerDate} from "../../src/edgesearch/reset.js";
import {type Plan} from "../../src/edgesearch/math.js";
import {fields,save,lines} from "./r2-score.js";
import {book} from "./r2-market.js";
import {existsSync} from "node:fs";
export async function panel(id:string,plans:Plan[],cut:string,audit:object){
 const q=await book(id,plans,60,3600);
 const all=observe(plans,q),info=information(all,cut);
 if(!existsSync(fields(id,"-panel.ndjson")))save(id,"-panel.ndjson",lines(all));
 const chosen=onePerDate(plans,q);
 return {plans:chosen,quotes:q,audit:{...audit,totalPlans:plans.length,panel:info}};
}
