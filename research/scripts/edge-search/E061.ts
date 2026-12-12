import {readFileSync} from "node:fs";
import {fields,run} from "./r2-score.js";
import {list,type M} from "./r2-market.js";
import {panel} from "./r4-panel.js";
import {reset,gasDate} from "../../src/edgesearch/reset.js";
const id="E061";
await run(id,gasDate,async()=>{
 const series=JSON.parse(readFileSync(fields("R4","-metadata.json"),"utf8")).series.filter((s:any)=>/^KXAAAGASCD[A-Z]{2}$/.test(s.ticker));
 const rows:M[]=[];
 for(const s of series){
  if(s.fee_type!=="quadratic"||s.fee_multiplier!==1)throw Error("state fees");
  const ms=await list(id,s.ticker,"2021-01-01");
  if(!rows.length)console.log(ms.slice(0,5).map(m=>[m.ticker,m.label,m.rules]));
  rows.push(...ms);
 }
 const {plans,...audit}=reset(rows);
 if(!audit.days)throw Error("unrecognized panel");
 return panel(id,plans,gasDate,{...audit,states:series.length,markets:rows.length});
});
