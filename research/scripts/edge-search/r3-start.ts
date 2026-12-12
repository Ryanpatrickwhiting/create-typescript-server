import {existsSync} from "node:fs";
import {get,k,progress} from "./r2-public.js";
import {fields,save} from "./r2-score.js";
import {list} from "./r2-market.js";
if(!process.argv.includes("--collect")||existsSync(fields("E043",".json")))throw Error("closed");
try{const rules=await get("https://api.elections.kalshi.com/robots.txt"); if(rules.trim())throw Error(rules.slice(0,2000))}catch(e){if(!String(e).endsWith("HTTP 404"))throw e;}
const cutoff=await k("/historical/cutoff"),overrides=await k("/events/fee_changes");
console.log(cutoff,JSON.stringify(overrides).slice(0,400));
const series=(await k("/series")).series.map(({ticker,fee_type,fee_multiplier,title,frequency}:any)=>({ticker,fee_type,fee_multiplier,title,frequency}));
console.log(series.filter((s:any)=>/^KX(BTC|ETH)15M$/.test(s.ticker)));
if(!existsSync(fields("R3","-metadata.json")))save("R3","-metadata.json",JSON.stringify({cutoff,overrides,series}));
progress("E043 preparing listings");
for(const s of ["KXBTC15M","KXETH15M"])await list("E043",s,"2025-10-01");
