import {date,mean,sec,type Market,type Plan} from "./math.js";
export type Tape=Map<number,number>;

export function shock(a:Tape,end:number){
 const past:number[]=[];
 for(let i=0;i<60;i++){
  const t=end-(5+i)*60;
  const x=a.get(t),y=a.get(t-60);
  if(!x||!y)return;
  past.push(Math.log(x/y)**2);
 }
 const rms=Math.sqrt(mean(past)),start=a.get(end-300),stop=a.get(end);
 if(start&&stop&&rms>0)return {start,stop,rms,z:Math.log(stop/start)/(Math.sqrt(5)*rms)};
}
export function common(btc:Tape,eth:Tape,t:number){
 const b=shock(btc,t),e=shock(eth,t);
 if(!b||!e||Math.abs(b.z)<1.25||Math.sign(b.z)*(b.z-e.z)<.75)return;
 return {b,e,x:Math.sign(b.z)*Math.min(.15,.04*Math.abs(b.z-e.z))};
}
export function pin(btc:Tape,t:number){
 const last=btc.get(t);
 if(!last)return;
 const grid=Math.round(last/500)*500;
 const bp=1e4*Math.abs(grid-last)/last;
 if(bp<1||bp>12)return;
 let low=last,high=last,flips=0,prev=0;
 for(let i=0;i<30;i++){
  const price=btc.get(t-i*60);
  if(!price)return;
  low=Math.min(low,price);high=Math.max(high,price);
  const sign=Math.sign(price-grid);
  if(!sign)continue;
  if(prev&&prev!==sign)flips++;
  prev=sign;
 }
 if(!flips)return;
 return {last,low,high,grid,bp,flips,x:Math.sign(grid-last)*Math.min(.12,.02+.01*flips)};
}
export function tapePlans(ms:Market[],btc:Tape,eth?:Tape){
 const plans:Plan[]=[];
 for(const m of ms){
  const d=date(m.open);
  if(m.close-m.open!==900||m.open%21600!==(eth?0:7200)||m.open<sec("2025-10-01")||d>"2026-12-08")continue;
  const through=m.open-60;
  const s=eth?common(btc,eth,through):pin(btc,through);
  if(s)plans.push({d,at:m.open+120,m,signal:{...s,through}});
 }
 return plans;
}
