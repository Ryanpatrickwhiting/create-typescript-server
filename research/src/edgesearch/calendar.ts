import {day,date,sec,groups,openAt,nearest,mean,type Market,type Plan} from "./math.js";
import {known} from "./gas.js";

export function dated(key:string){
 const m=key.split("-")[1]?.match(/^(\d\d)([A-Z]{3})(\d\d)/);
 if(!m||!Number.isFinite(sec(m[3]+" "+m[2]+" 20"+m[1]+" 00:00 UTC")))return "";
 return date(sec(m[3]+" "+m[2]+" 20"+m[1]+" 00:00 UTC"));
}
export function strictShare(changes:number[],prev:number,strike:number){
 return (1+changes.filter(x=>prev+x>strike+1e-9).length)/(changes.length+2);
}
export const gasCut="2026-07-01";
export function millPlans(rows:Market[]){
 const history=groups(rows,m=>dated(m.event));
 const plans:Plan[]=[];
 const samples:{cell:string;delta:number}[]=[];
 for(let t=sec("2023-09-18");t<=sec("2026-12-10");t+=day){
  const at=t-14400,d=date(t);
  const lag=(i:number)=>Math.round(1000*known(history.get(date(t-i*day))??[],at));
  const yesterday=lag(1),prev=lag(2);
  if(!Number.isFinite(yesterday+prev))continue;
  const cell=([0,6].includes(new Date(t*1000).getUTCDay())?"weekend":"weekday")+Math.sign(yesterday-prev);
  const ms=history.get(d)??[];
  if(d<gasCut){
   const value=Math.round(1000*known(ms,sec(gasCut)-14400));
   if(Number.isFinite(value))samples.push({cell,delta:value-yesterday});
  }
  const m=nearest(ms,at,yesterday/1000);
  if(m)plans.push({m,d,at,signal:{cell,yesterday,prev,strike:m.x*1000}});
 }
 for(const {signal} of plans){
  const cell=samples.filter(s=>s.cell===signal.cell);
  const deltas=(cell.length<5?samples:cell).map(x=>x.delta);
  signal.p=strictShare(deltas,Number(signal.yesterday),Number(signal.strike));
  signal.count=deltas.length;
 }
 return {plans,samples};
}
export function topic(title:string){
 return [/interview|\b(?:abc|nbc|cnn|cbs|fox|msnbc|newsmax)\b/i,/rally|campaign/i,/conference|press/i,/meeting|bilateral/i,/remarks|speech/i].findIndex(r=>r.test(title));
}
export function mentionPlans<T extends Market & {label:string;title:string}>(ms:T[]){
 const plans:Plan[]=[],seen=new Set<string>();
 const label=(m:T)=>m.label.trim().toLowerCase();
 const words=groups(ms.filter(m=>m.y===1||m.y===0),label);
 const byEvent=[...groups(ms,m=>m.event)].sort(([a],[b])=>a.localeCompare(b));
 for(const [e,lines] of byEvent){
  const d=dated(e),at=sec(d)+54000;
  if(!d||d<"2025-04-01"||d>"2026-12-10"||seen.has(d))continue;
  const a=lines.filter(m=>openAt(m,at)&&label(m)).map(m=>{
   const type=topic(m.title);
   const prior=(words.get(label(m))??[]).filter(x=>x.paid<at&&x.event!==m.event);
   const same=prior.filter(x=>topic(x.title)===type);
   const hits=same.reduce((s,z)=>s+z.y,0);
   const share=mean(prior.map(x=>x.y));
   return {m,d,at,signal:{word:label(m),type,prior:prior.length,same:same.length,hits,share,p:(hits+5*share)/(5+same.length)}};
  }).filter(p=>p.signal.prior>=5&&p.signal.same>=2)
  .sort((a,b)=>b.signal.same-a.signal.same||b.signal.prior-a.signal.prior||a.m.ticker.localeCompare(b.m.ticker))[0];
  if(a){plans.push(a);seen.add(d)}
 }
 return plans;
}
export function auctions(data:Record<string,string>[]){
 const map=new Map<string,number>();
 for(const r of data){
  if(!["Note","Bond"].includes(r.security_type)||r.inflation_index_security!=="No"||r.floating_rate!=="No"||
     !r.announcemt_date||!(r.announcemt_date<r.auction_date))continue;
  const years=Number.parseInt(r.original_security_term);
  if(!(years>0&&years<=30&&Number(r.offering_amt)>0))throw Error("auction units");
  map.set(r.auction_date,(map.get(r.auction_date)??0)+Number(r.offering_amt)/1e9*years);
 }
 return map;
}
export function auctionPlan(rows:Market[],d:string,supply:number,slope:number){
 const next=rows.filter(x=>date(x.close)===d&&x.event.endsWith("15"));
 if(!next.length)return;
 const at=next[0].close-49*60;
 const prev=rows.filter(x=>date(x.close)===d&&x.event.endsWith("14"));
 const knownYield=known(prev,at);
 const m=nearest(next,at,knownYield);
 if(m&&Number.isFinite(knownYield))return {m,d,at,signal:{supply,slope,knownYield,strike:m.x,x:-Math.min(.20,.05*supply/500*Math.exp(-slope/2))}};
}
