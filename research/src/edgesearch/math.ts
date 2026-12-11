export const day = 86400;
export const sec=(s:string)=>Date.parse(s)/1000;
export const date=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
export const first="2026-10-13", split="2026-11-01", last="2026-12-08";
export const target=(d:string)=>d>=first&&d<=last;

export interface Market {
  ticker:string; event:string; kind:string; x:number; open:number; close:number;
  expected:number; paid:number; y:number; rules:string; value:string;
}
export function unpack(rows:unknown[][]):Market[]{
 const set=new Map<string,Market>();
 for(const row of rows){
  const [ticker,event,kind,x,o,c,e,p,result,rules,value]=row as string[];
  const m={ticker,event,kind,x:x==null?NaN:Number(x),open:sec(o),close:sec(c),expected:sec(e),
    paid:sec(p),y:result==="yes"?1:result==="no"?0:NaN,rules:rules??"",value:value??""};
  if(set.has(ticker)&&set.get(ticker)!.y!==m.y)throw Error("conflicting results "+ticker);
  set.set(ticker,m);
 }
 return [...set.values()];
}
export function eventDate(m:Market){
 const match=m.event.split("-")[1].match(/(\d\d)([A-Z]{3})(\d\d)/);
 if(!match)throw Error(m.event);
 return date(sec(match[3]+" "+match[2]+" 20"+match[1]+" 00:00 UTC"));
}
export function groups<T>(xs:T[],key:(x:T)=>string){
 const map=new Map<string,T[]>();
 for(const x of xs){const k=key(x); if(!map.has(k))map.set(k,[]); map.get(k)!.push(x)}
 return map;
}
export const openAt=(m:Market,t:number)=>m.open<=t&&t<m.close;
export function nearest(ms:Market[],t:number,v:number){
 return ms.filter(m=>openAt(m,t)&&m.kind==="greater"&&Number.isFinite(m.x))
  .sort((a,b)=>Math.abs(a.x-v)-Math.abs(b.x-v)||a.ticker.localeCompare(b.ticker))[0] as Market|undefined;
}
export interface Quote {t:number; b:number; a:number}
export interface Plan {m:Market; at:number; d:string; signal:Record<string,unknown>}
export function quote(candles:any[],at:number,lookback=600):Quote|undefined{
 const qs:Quote[]=[];
 for(const c of candles){
  const t=Number(c.end_period_ts);
  const b=Number(c.yes_bid?.close_dollars??c.yes_bid?.close);
  const a=Number(c.yes_ask?.close_dollars??c.yes_ask?.close);
  if(t<=at&&t>at-lookback)qs.push({t,b,a});
 }
 const q=qs.sort((x,y)=>y.t-x.t)[0];
 return q&&q.b>0&&q.a>=q.b&&q.a<1&&q.a-q.b<=.20000001?q:undefined;
}
export const mid=(q:Quote)=>(q.a+q.b)/2;
// integer p in ten-thousandths, 100 units per order. Return USD per contract.
export function fee(p:number){
 const u=Math.round(10000*p);
 if(!(u>0&&u<10000)||Math.abs(u/10000-p)>1e-9)throw Error("invalid price");
 return Math.ceil(700*u*(10000-u)/100000000)/10000;
}
export function cost(q:Quote,at:number,paid:number,yes:boolean){
 const entry=Math.round(((yes?q.a:1-q.b)+.01)*10000)/10000;
 if(entry>=1)return;
 const f=fee(entry);
 const days=Math.max(1,(paid-at)/day);
 if(!Number.isFinite(days)||paid<at)throw Error("settlement timestamp");
 const cash=(entry+f)*.05*days/365;
 return {entry,fee:f,cash,total:entry+f+cash};
}
export function bet(plan:Plan,q:Quote,yes:boolean,model?:number){
 const {m,at,d,signal}=plan;
 if(![0,1].includes(m.y)||!openAt(m,at)||!Number.isFinite(m.paid)||q.t>at||q.t<m.open)throw Error(m.ticker+" invalid timing or outcome");
 const costs=cost(q,at,m.paid,yes);
 if(!costs)return;
 const outcome=yes?m.y:1-m.y;
 return {date:d,event:m.event,ticker:m.ticker,at,signal,model,side:yes?"YES":"NO",...q,...costs,
   paid:m.paid,outcome,net:outcome-costs.total,edge:model==null?undefined:(yes?model:1-model)-costs.entry-costs.fee};
}
export type Bet=NonNullable<ReturnType<typeof bet>>;
export function best(plan:Plan,q:Quote,p:number,min:number){
 if(!(p>=0&&p<=1))throw Error("probability");
 return [bet(plan,q,true,p),bet(plan,q,false,p)].filter((x):x is Bet=>!!x&&x.edge!>=min)
  .sort((a,b)=>b.edge!-a.edge!)[0] as Bet|undefined;
}
export const mean=(a:number[])=>a.reduce((v,u)=>v+u,0)/a.length;
export const sumsq=(a:number[])=>a.reduce((v,u)=>v+u*u,0);
export function stats(a:number[]){
 const n=a.length,avg=mean(a),se=n<2?NaN:Math.sqrt(sumsq(a.map(x=>x-avg))/(n*(n-1)));
 return {n,mean:avg,se,t:se>0?avg/se:NaN};
}
export function summary(bets:Bet[]){
 const s=stats(bets.map(x=>100*x.net)),g=groups(bets,b=>b.date);
 const sums=[...g.values()].map(bs=>bs.reduce((t,b)=>t+b.net*100-s.mean,0));
 const clusterSE=Math.sqrt(sumsq(sums)*g.size/(g.size-1))/s.n;
 return {...s,dates:g.size,clusterSE,clusterT:clusterSE>0?s.mean/clusterSE:NaN,
  width:mean(bets.map(b=>100*(b.a-b.b))),cost:mean(bets.map(b=>100*(b.total-b.entry))),
  netUSD:bets.reduce((x,b)=>x+100*b.net,0)};
}
