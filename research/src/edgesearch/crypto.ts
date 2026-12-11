import {date,target,mean,sumsq,mid,bet,type Market,type Plan,type Quote,type Bet} from "./math.js";
export function bars(lines:string,book:Map<number,number>){
 for(const line of lines.trim().split(/\r?\n/)){
  const [start,,,,close]=JSON.parse(line);
  if(Number.isFinite(start)&&close>0)book.set(start+60,close);
 }
}
export function premium(t:number,spot:Map<number,number>,future:Map<number,number>){
 const recent:number[]=[],prior:number[]=[];
 for(let i=0;i<35;i++){
  const end=t-i*60,f=future.get(end),s=spot.get(end);
  if(f&&s)(i<5?recent:prior).push(10000*Math.log(f/s));
 }
 if(recent.length<4||prior.length<24)return;
 return {prior:mean(prior),recent:mean(recent),n0:prior.length,n1:recent.length,delta:mean(recent)-mean(prior)};
}
export function volatility(t:number,spot:Map<number,number>){
 const a=spot.get(t),b=spot.get(t+120);
 if(!a||!b)return;
 const returns:number[]=[];
 for(let i=0;i<60;i++){
  const u=spot.get(t-i*60),v=spot.get(t-i*60-60);
  if(u&&v)returns.push(Math.log(u/v));
 }
 const rms=Math.sqrt(sumsq(returns)/returns.length);
 if(returns.length<50||!rms)return;
 return {rms,n:returns.length,a,b,z:Math.log(b/a)/(rms*Math.sqrt(13))};
}
export function fixes(ms:Market[],spot:Map<number,number>,future?:Map<number,number>){
 const plans:Plan[]=[];
 for(const m of ms){
  const d=date(m.close),t=m.close-900;
  if(!target(d)||m.close%7200!==(future?0:3600)||m.open>t+60)continue;
  if(future){
   const s=premium(t-120,spot,future);
   if(s&&Math.abs(s.delta)>=1)plans.push({m,d,at:t+120,signal:s});
  }else{
   const s=volatility(t,spot);
   if(s)plans.push({m,d,at:t+120,signal:s});
  }
 }
 return plans;
}
export function fade(p:Plan,q:Quote){
 const z=Number(p.signal.z),move=mid(q)-.5;
 if(q.t!==p.at||move*z<=0||Math.abs(move)<.4*Math.abs(z)+.06)return;
 return {...p,at:p.at+60,signal:{...p.signal,move,first:q}};
}
export function cryptoBets(plans:Plan[],book:Map<string,Quote>,btc:boolean){
 const bets:Bet[]=[];
 for(const p of plans){
  const q=book.get(p.m.ticker);
  if(!q||q.t!==p.at||!Number.isFinite(p.m.y))continue;
  const b=bet(p,q,btc?Number(p.signal.delta)>0:Number(p.signal.move)<0);
  if(b&&(!btc||b.entry<=.60))bets.push(b);
 }
 return bets;
}
