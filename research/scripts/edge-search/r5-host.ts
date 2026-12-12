import {k,progress} from "./r2-public.js";
import {save} from "./r2-score.js";
if(!process.argv.includes("--events2")||!process.argv.includes("--collect"))throw Error("requires --events2 --collect");
const cutoff=await k("/historical/cutoff"),fees=await k("/events/fee_changes");
const series=(await k("/series")).series.filter((s:any)=>/^(KXNBAPTS|KXMVENBASINGLEGAME|KXINX15M|KXLOWT(NYC|DEN|SEA|CHI))$/.test(s.ticker))
 .map(({ticker,fee_type,fee_multiplier}:any)=>({ticker,fee_type,fee_multiplier}));
console.log(cutoff,fees,series);
if(cutoff.market_settled_ts!=="2026-10-12T00:00:00Z"||fees.event_fee_changes.length||series.length!==7||
 series.some((s:any)=>s.fee_type!=="quadratic"||s.fee_multiplier!==1))throw Error("check external series");
save("R5","-host.json",JSON.stringify({cutoff,fees,series}));
progress("external events verified");
