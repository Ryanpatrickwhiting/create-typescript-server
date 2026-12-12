import {date,groups,mean,mid,stats,type Quote} from "./math.js";
import {execution} from "./gold.js";
export type Bar=Quote;
export type Metal={ticker:string;map:Map<number,Bar>;payments:{at:number;rate:number}[]};
export type FlowId="E076"|"E077"|"E078";
const bp=(a:Bar,b:Bar)=>10000*Math.log(mid(b)/mid(a));
const width=(b:Bar)=>10000*(b.a-b.b)/mid(b);
export const cut="2026-10-20";
export const gates={E076:.5,E077:20,E078:5};

export function feeMetal(price:number,n:number){
 // USD rounded up to a whole cent per order. Tick is 0.0001 and the rate is 72 per million.
 const ticks=Math.round(price*10000);
 if(!Number.isSafeInteger(n)||n<=0||ticks<=0||Math.abs(price-ticks/10000)>1e-9)throw Error("metal tick or lots");
 const units=BigInt(ticks)*BigInt(n)*72n;
 return Number((units+99999999n)/100000000n)/100;
}
export function side(q:Bar,z:Bar,n:number,long:boolean){
 const entry=execution(q,long),exit=execution(z,!long);
 const fee=feeMetal(entry,n)+feeMetal(exit,n);
 const cash=n*entry*.05*(z.t-q.t)/31536000;
 const sign=long?1:-1;
 const gross=sign*n*(exit-entry);
 return {long,n,entry,exit,gross,fee,cash,net:gross-fee-cash,raw:sign*n*(mid(z)-mid(q))};
}
export function normal(input:Bar[],q:Bar){
 if(input.length!==40||input.some((r,i)=>q.t-r.t!==(41-i)*60))throw Error("incomplete widths");
 const w=input.slice(0,30).map(width).sort((a,b)=>a-b);
 const base=(w[14]+w[15])/2;
 const peak=Math.max(...input.slice(30).map(width));
 return {base,peak,restored:peak>=1.5*base&&width(q)<=1.2*base};
}
interface Leg {ticker:string;q:Bar;z:Bar;n:number}
interface Flow {
 at:number;until:number;date:string;signal:Record<string,unknown>;x:number;outcome:number;legs:Leg[];
}
export function flows(id:FlowId,metals:Metal[]){
 const pair=id==="E077",rebound=id==="E076";
 if(metals.length!==(pair?2:1))throw Error("leg count");
 const m=metals[0],second=metals[1],rows:Flow[]=[];
 const hours=rebound?m.payments.map(p=>p.at):[...m.map.keys()].filter(t=>t%7200===(pair?0:3600));
 let eligible=0,missingExit=0,missingActiveExit=0;
 for(const h of hours.sort((a,b)=>a-b)){
  const at=h+60*(rebound?10:pair?5:2),until=at+60*(id==="E078"?15:30);
  if(metals.some(r=>r.payments.some(p=>p.at>at&&p.at<=until)))continue;
  const q=m.map.get(at),before=m.map.get(h-(id==="E078"?600:1800)),end=m.map.get(h);
  if(!q||!before||!end||width(q)>(pair?15:10))continue;
  let signal:Record<string,unknown>,x:number;
  const open=[{ticker:m.ticker,q,n:pair?Math.floor(1500/mid(q)):500}];
  if(pair){
   const other=second.map.get(at),pre2=second.map.get(h-1800),end2=second.map.get(h);
   if(!other||!pre2||!end2||width(other)>15)continue;
   open.push({ticker:second.ticker,q:other,n:Math.floor(1500/mid(other))});
   signal={h,before,end,pre2,end2};
   x=bp(pre2,end2)-bp(before,end);
  }else if(rebound){
   const rate=m.payments.find(p=>p.at===h)!.rate;
   if(!(rate*(mid(end)-mid(before))<0))continue;
   signal={h,before,end,rate};
   x=rate*10000;
  }else{
   const input=Array.from({length:40},(_,i)=>m.map.get(h-60*(39-i))).filter((b):b is Bar=>!!b);
   if(input.length!==40)continue;
   const test=normal(input,q);
   if(!test.restored)continue;
   signal={h,before,end,...test,widths:input.map(width)};
   x=bp(before,end);
  }
  if(open.some(g=>g.n<1)||open.reduce((s,g)=>s+g.n*execution(g.q,true),0)>8000)continue;
  eligible++;
  if(metals.some(g=>!g.map.has(until))){
   missingExit++;
   if(Math.abs(x)>=gates[id])missingActiveExit++;
   continue;
  }
  const legs=open.map((g,i)=>({...g,z:metals[i].map.get(until)!}));
  const outcome=bp(q,legs[0].z)-(pair?bp(legs[1].q,legs[1].z):0);
  rows.push({at,until,date:date(at),signal,x,outcome,legs});
 }
 return {rows,audit:{eligible,missingExit,missingActiveExit,sessions:hours.length}};
}
export function slope(rows:{date:string;x:number;outcome:number}[]){
 const x=mean(rows.map(r=>r.x)),y=mean(rows.map(r=>r.outcome));
 const ss=rows.reduce((a,r)=>a+(r.x-x)**2,0);
 const beta=rows.reduce((a,r)=>a+(r.x-x)*(r.outcome-y),0)/ss;
 const days=groups(rows,r=>r.date);
 const scores=[...days.values()].map(g=>g.reduce((s,r)=>s+(r.x-x)*(r.outcome-y-beta*(r.x-x)),0));
 const se=Math.sqrt(scores.reduce((a,v)=>a+v*v,0)*days.size/(days.size-1))/ss;
 return {n:rows.length,days:days.size,slope:beta,se,t:se>0?beta/se:NaN};
}
export function settleFlows(id:FlowId,rows:Flow[]){
 const bets=rows.filter(r=>Math.abs(r.x)>=gates[id]).map(r=>{
  const fills=r.legs.map(({q,z,n},i)=>side(q,z,n,(i===0)===(r.x>0)));
  const sum=(k:"raw"|"net"|"cash"|"fee")=>fills.reduce((a,f)=>a+f[k],0);
  return {...r,fills,raw:sum("raw"),net:sum("net"),fee:sum("fee"),cash:sum("cash")};
 });
 const result=(a:typeof bets)=>({...stats(a.map(b=>b.net)),raw:mean(a.map(b=>b.raw)),
  drag:mean(a.map(b=>b.raw-b.net)),width:mean(a.map(b=>b.legs.reduce((s,l)=>s+width(l.q),0))),
  daily:stats([...groups(a,r=>r.date).values()].map(g=>g.reduce((s,b)=>s+b.net,0)))});
 return {bets,early:result(bets.filter(r=>r.date<cut)),late:result(bets.filter(r=>r.date>=cut))};
}
