import {date,stats,mean,groups,type Market} from "./math.js";
type Price={a:number;b:number};
const middle=(q:Price)=>(q.a+q.b)/2;
export function execution(q:Price,buy:boolean){
 const ticks=Math.round((buy?q.a:q.b)*10000);
 if(!(q.a>=q.b&&q.b>0)||Math.abs(ticks/10000-(buy?q.a:q.b))>1e-8)throw Error("price grid");
 return (buy?Math.ceil(ticks*10001/10000):Math.floor(ticks*9999/10000))/10000;
}
export function commission(price:number){
 const ticks=Math.round(price*10000);
 // ceil(500 * price * .000072 * 100) cents, per leg
 return Math.ceil(36*ticks/100000)/100;
}
export function trade(q:Price,exit:Price,long:boolean){
 const entry=execution(q,long),out=execution(exit,!long);
 const fee=commission(entry)+commission(out);
 const cash=500*entry*.05/365/96;
 const gross=500*(long?1:-1)*(out-entry);
 return {entry,out,fee,cash,gross,net:gross-fee-cash};
}
export function gold(ms:Market[],books:Map<number,Price>,funding:number[]){
 const byEnd=new Map(ms.filter(m=>m.close===m.open+900).map(m=>[m.close,m]));
 const a=[];
 let pairs=0,paid=0,missingExit=0,bookCount=0;
 for(const [h,m] of [...byEnd].sort(([a],[b])=>a-b)){
  const d=date(h),at=h+300,until=h+1200;
  if(h%3600||d>"2026-12-08")continue;
  const prev=byEnd.get(h-1800);
  if(!prev||!(Number(m.value)>0&&Number(prev.value)>0)||prev.y<0||m.y<0)continue;
  pairs++;
  if(!(m.paid<=at&&prev.paid<=at))continue;
  paid++;
  const q=books.get(at),a0=books.get(h-1800),a1=books.get(h);
  if(!q||!a0||!a1||q.a-q.b>middle(q)*.001||q.a*500>4000||funding.some(f=>f>at&&f<=until))continue;
  bookCount++;
  const exit=books.get(until);
  if(!exit){missingExit++;continue;}
  const f0=Number(prev.value),f1=Number(m.value);
  const x=1e4*(middle(a0)*1000/f0-middle(a1)*1000/f1);
  const outcome=1e4*(middle(exit)/middle(q)-1);
  a.push({date:d,at,until,ticker:m.ticker,prior:prev.ticker,paid:m.paid,previousPaid:prev.paid,
   f0,f1,a0,a1,q,exit,x,outcome});
 }
 return {rows:a,pairs,paid,missingExit,bookCount};
}
type Row=ReturnType<typeof gold>["rows"][number];
export const goldCut="2026-11-01";
export function goldInfo(a:Row[]){
 const r=a.filter(b=>b.date>=goldCut);
 const mx=mean(r.map(b=>b.x)),my=mean(r.map(b=>b.outcome));
 const ss=r.reduce((v,b)=>v+(b.x-mx)**2,0);
 const slope=r.reduce((v,b)=>v+(b.x-mx)*(b.outcome-my),0)/ss;
 const intercept=my-slope*mx;
 const days=groups(r,b=>b.date);
 const scores=[...days.values()].map(d=>d.reduce((s,b)=>s+(b.x-mx)*(b.outcome-intercept-slope*b.x),0));
 const se=Math.sqrt(scores.reduce((s,v)=>s+v*v,0)*days.size/(days.size-1))/ss;
 return {n:r.length,days:days.size,intercept,slope,se};
}
export function goldScore(a:Row[]){
 const bets=a.filter(r=>Math.abs(r.x)>=5).map(r=>({...r,side:r.x>0?"long":"short",...trade(r.q,r.exit,r.x>0)}));
 const summary=(bs:typeof bets)=>{
  const sums=[...groups(bs,r=>r.date).values()].map(d=>d.reduce((s,r)=>s+r.net,0));
  return {...stats(bs.map(r=>r.net)),days:stats(sums),net:bs.reduce((s,r)=>s+r.net,0),
   midGross:mean(bs.map(r=>500*Math.sign(r.x)*(middle(r.exit)-middle(r.q)))),
   width:mean(bs.map(r=>1e4*(r.q.a-r.q.b)/middle(r.q)))};
 };
 return {bets,early:summary(bets.filter(r=>r.date<goldCut)),late:summary(bets.filter(r=>r.date>=goldCut))};
}
