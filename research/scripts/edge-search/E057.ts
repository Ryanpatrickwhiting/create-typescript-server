import {policy} from "./r4-docs.js";
import {run} from "./r2-score.js";
import {list,book} from "./r2-market.js";
import {word,count,contentSignal} from "../../src/edgesearch/documents.js";
import {openAt,type Plan} from "../../src/edgesearch/math.js";
const id="E057";
await run(id,"2026-01-01",async()=>{
 const ms=await list(id,"KXFEDMENTION","2025-01-01"),docs=await policy();
 const plans:Plan[]=[],audit=[];
 for(const {t,call,d,body,url,agenda,key} of docs){
  const at=t+600;
  const options=ms.filter(m=>m.event==="KXFEDMENTION-"+key&&word(m.label)&&openAt(m,at)).map(m=>{
   const n=count(body,m.label);
   return {m,d,at,signal:{t,call,url,agenda,word:word(m.label),n,x:contentSignal(n)}};
  }).sort((a,b)=>b.signal.n-a.signal.n||a.m.ticker.localeCompare(b.m.ticker));
  if(options.length)plans.push(options[0]);
  audit.push({d,url,agenda,options:options.length,choice:options[0]?.m.ticker});
 }
 return {plans,quotes:await book(id,plans,1,60),audit};
});
