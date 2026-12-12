// Offline-only projection of R3 listing stages, before quote collection finishes.
// Keep the minimum fields to audit the payoff implication even for missing books.
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {join} from "node:path";
import {out} from "./public.js";
import {fields,save,lines} from "./r2-score.js";
import {metals} from "../../src/edgesearch/fixings.js";
import type {M} from "./r2-market.js";
const id="E047",ext="-fixings.ndjson";
if(!existsSync(fields(id,ext))){
 const data=new Map<string,M>();
 for(const file of readdirSync(out).filter(f=>/^R3-E047-\w+\.tmp$/.test(f))){
  const raw=readFileSync(join(out,file),"utf8");
  if(!raw.startsWith('{"ms":'))continue;
  for(const m of JSON.parse(raw).ms as M[]){
   if(!data.has(m.ticker)||m.old)data.set(m.ticker,m);
  }
 }
 const ms=[...data.values()];
 const groups=["KXSILVERH-","KXSILVER15M-"].map(prefix=>ms.filter(m=>m.ticker.startsWith(prefix)));
 if(groups[0].length!==119816||groups[1].length!==8889)throw Error("incomplete inventory");
 const pairs=metals(groups[0],groups[1]);
 if(pairs.length!==2031)throw Error("pair count");
 save(id,ext,lines(pairs.map(([{m:h},{m:q}])=>({end:h.close,h:h.ticker,q:q.ticker,s:h.x,t:q.x,hour:h.y,quarter:q.y}))));
}
console.log(fields(id,ext));
