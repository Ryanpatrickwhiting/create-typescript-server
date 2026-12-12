import {list,book,type M} from "./r2-market.js";
import {progress} from "./r2-public.js";
import {finish,fields,replay} from "./r2-score.js";
import {existsSync} from "node:fs";
import {doublePlans,combine,tennisPlans} from "../../src/edgesearch/pairedSports.js";
import {date} from "../../src/edgesearch/math.js";
export async function sport(id:"E062"|"E063"){
 if(existsSync(fields(id,".json")))return replay(id);
 if(!process.argv.includes("--collect"))throw Error("requires --collect");
 const dd=id==="E062";
 const schemas=dd?["KXNBA2D","KXNBAPTS","KXNBAREB"]:["KXATPSETWINNER","KXATPMATCH"];
 const a:M[][]=[];
 for(const sym of schemas){
  const lines=await list(id,sym,"2021-01-01");
  // Only retain required markets between requests. Keep the source cache until score.
  const rows=dd&&sym!=="KXNBA2D"?lines.filter(m=>m.x===9.5):lines;
  console.log(sym,rows.length,rows[0]?.ticker,rows.at(-1)?.ticker);
  a.push(rows);
 }
 const ps=dd?doublePlans(a[0],a[1],a[2]):tennisPlans(a[0],a[1]);
 const initial=dd?"2026-10-01":"2026-07-01";
 const first=a.map(lines=>lines.length?date(lines.reduce((t,m)=>Math.min(t,m.close),Infinity)):"");
 const cut=first.every(d=>d&&d<initial)?initial:dd?"2026-11-10":"2026-11-01";
 const audit={first,cut,sets:ps.length,old:ps.flat().filter(p=>(p.m as M).old).length,series:schemas,retained:a.map(x=>x.length)};
 progress(id+" inventory "+JSON.stringify(audit));
 if(process.argv.includes("--inventory-only"))return;
 const q=await book(id,ps.flat(),60,3600);
 const {plans,...gate}=combine(ps,q,cut);
 finish(id,cut,plans,q,{...audit,...gate});
}
