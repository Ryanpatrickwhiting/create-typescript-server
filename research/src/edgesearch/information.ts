import {stats,mid,mean,bet,summary,sec,day,groups,type Plan,type Quote,type Bet} from "./math.js";

export interface Observation extends Quote {
 date:string; event:string; ticker:string; at:number; paid:number; y:number; x:number;
 signal:Record<string,unknown>; close:number; open:number;
}
export function observe(ps:Plan[],quotes:Map<string,Quote>){
 const rows:Observation[]=[];
 for(const {d,m,at,signal} of ps){
  const q=quotes.get(m.ticker);
  if(!q||![1,0].includes(m.y)||!Number.isFinite(m.paid))continue;
  const x=Number(signal.x??(Number(signal.p)-mid(q)));
  if(!Number.isFinite(x)||q.t>at||at>=m.close||m.paid<at||q.t<m.open||q.b<=0||q.a>=1||q.a<q.b||q.a-q.b>.2000001)throw Error(m.ticker+" inadmissible observation");
  rows.push({date:d,event:m.event,ticker:m.ticker,at,paid:m.paid,close:m.close,open:m.open,y:m.y,x,signal,...q});
 }
 if(groups(rows,r=>r.event).size!==rows.length)throw Error("duplicate underlying");
 return rows.sort((a,b)=>a.at-b.at||a.ticker.localeCompare(b.ticker));
}

const clip=(v:number)=>Math.min(1,Math.max(0,v));
export function information(rows:Observation[],cut:string){
 const firstDecision=rows.filter(r=>r.date>=cut).reduce((at,r)=>Math.min(at,r.at),sec(cut));
 const early=rows.filter(r=>r.date<cut&&r.paid<firstDecision);
 const late=rows.filter(r=>r.date>=cut);
 const sum=(f:(r:Observation)=>number)=>early.reduce((s,r)=>s+f(r),0);
 const den=sum(r=>r.x*r.x);
 const weight=den?clip(sum(r=>r.x*(r.y-mid(r)))/den):0;
 const raw=late.map(r=>(r.y-mid(r))**2);
 const adj=late.map(r=>(r.y-clip(mid(r)+weight*r.x))**2);
 return {fit:early.length,weight,raw:mean(raw),adjusted:mean(adj),gain:stats(raw.map((v,i)=>v-adj[i]))};
}
export function take(rows:Observation[],cut:string){
 const bets:Bet[]=[];
 for(const r of rows){
  if(Math.abs(r.x)<.02-1e-12)continue;
  const m={...r,kind:"",expected:0,rules:"",value:""};
  const {t,b,a}=r;
  const z=bet({d:r.date,at:r.at,m,signal:{...r.signal,x:r.x,close:r.close}},{t,b,a},r.x>0);
  if(z)bets.push(z);
 }
 const later=bets.filter(b=>b.date>=cut);
 const moves=bets.flatMap(b=>[[b.at,100*(b.entry+b.fee)],[b.paid,-100*(b.entry+b.fee)]]).sort((x,y)=>x[0]-y[0]||y[1]-x[1]);
 let peak=0,cash=0;
 for(const [,amount] of moves)peak=Math.max(peak,cash+=amount);
 return {bets,early:summary(bets.filter(b=>b.date<cut)),late:summary(later),peak,
   maxAge:Math.max(0,...bets.map(b=>b.at-b.t)),drag:mean(later.map(b=>100*(b.total-(b.side==="YES"?mid(b):1-mid(b)))))};
}

export interface Print {ts:number;yes:number;size:number;taker:"yes"|"no";id:string}
export function print(r:Record<string,string>,ticker:string):Print{
 const t=/^(.*T\d\d:\d\d:\d\d)(?:\.(\d+))?Z$/.exec(r.created_time);
 const yes=Number(r.yes_price_dollars),size=Number(r.count_fp),taker=r.taker_side;
 if(!t||!Number.isFinite(sec(t[1]+"Z"))||r.ticker!==ticker||!r.trade_id||!(yes>0&&yes<1&&size>0)||
   (taker!=="yes"&&taker!=="no"))throw Error("unverified print");
 return {ts:sec(t[1]+"Z")+Number("0."+(t[2]??"0")),yes,size,taker,id:r.trade_id};
}
export function rest(b:Bet,prints:Print[],makerRate=0){
 const yes=b.side==="YES";
 const limit=Math.round(10000*(yes?b.b:1-b.a))/10000;
 const until=Math.min(b.at+1800,Number(b.signal.close));
 const hit=prints.filter(p=>p.ts>b.at+5&&p.ts<until&&p.size>=1&&p.taker===(yes?"no":"yes")&&
  (yes?p.yes:1-p.yes)<=limit+1e-9).sort((a,b)=>a.ts-b.ts||a.id.localeCompare(b.id))[0];
 const size=hit?Math.min(100,Math.floor(hit.size)):0;
 // A zero fee is exactly zero. Rounding a zero rate minus epsilon creates
 // negative zero, which cannot round-trip through the compact JSON table.
 const fee=size&&makerRate!==0?Math.ceil(makerRate*100*size*limit*(1-limit)-1e-10)/100/size:0;
 const cash=size?(limit+fee)*.05*Math.max(1,(b.paid-b.at)/day)/365:0;
 const net=size?b.outcome-limit-fee-cash:0;
 return {date:b.date,ticker:b.ticker,limit,until,hit,size,fee,cash,net,dollars:net*size};
}
export function restSummary(rows:ReturnType<typeof rest>[]){
 const filled=rows.filter(r=>r.size>0);
 return {rate:filled.length/rows.length,filled:stats(filled.map(r=>r.net*100)),all:stats(rows.map(r=>r.dollars)),
  contracts:filled.reduce((s,r)=>s+r.size,0),dollars:rows.reduce((s,r)=>s+r.dollars,0)};
}
