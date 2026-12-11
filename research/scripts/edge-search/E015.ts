import {list,book} from "./r2-market.js";
import {run} from "./r2-score.js";
import {coupled,bound,hourCut} from "../../src/edgesearch/hourly.js";
import {date} from "../../src/edgesearch/math.js";
const id="E015";
await run(id,hourCut,async()=>{
 const hourly=await list(id,"KXTEMPNYCHS","2021-01-01","14$");
 const daily=await list(id,"KXHIGHNY",date(Math.min(...hourly.map(m=>m.close))));
 const {pairs,...audit}=coupled(hourly,daily);
 const quotes=await book(id,pairs.flatMap(p=>[p.line,p.high]),1,900);
 const plans=pairs.flatMap(({line,high})=>{
  const q=quotes.get(line.m.ticker),h=quotes.get(high.m.ticker);
  if(!q||!h)return [];
  return [{...high,signal:{...high.signal,hourQuote:q,rate:audit.rate,x:bound(q,h,audit.rate)}}];
 });
 return {plans,quotes,audit:{...audit,pairs:pairs.length}};
});
