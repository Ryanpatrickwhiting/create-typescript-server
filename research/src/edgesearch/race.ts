import {sec,day,date,groups,type Market,type Plan} from "./math.js";
import {zScore} from "./ladder.js";
import {normal} from "./sports.js";

// Cholesky decomposition of the second moment of ten minutes of log returns.
export function factor(rows:number[][]){
 if(!rows.length)return;
 const n=rows[0].length;
 const l=Array.from({length:n},()=>Array<number>(n).fill(0));
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
  let v=2*rows.reduce((s,r)=>s+r[i]*r[j],0)/rows.length;
  const tol=Math.max(1e-18,1e-12*Math.abs(v));
  for(let k=0;k<j;k++)v-=l[i][k]*l[j][k];
  if(i===j&&!(v>tol))return;
  l[i][j]=i===j?Math.sqrt(v):v/l[j][j];
 }
 return l;
}
// Integrate P(LZ <= threshold). Each dimension integrates only the
// probability mass below its conditional bound. The final axis is analytic.
export function orthant(threshold:number[],l:number[][],order=12){
 if(!threshold.length||threshold.length!==l.length||!Number.isInteger(order)||order<1)throw Error("dimension");
 const z:number[]=[];
 function step(i:number):number{
  let bound=threshold[i];
  for(let j=0;j<i;j++)bound-=z[j]*l[i][j];
  const prob=normal(bound/l[i][i]);
  if(i===l.length-1||prob<1e-14)return prob;
  let p=0;
  for(let k=0;k<order;k++){
   z[i]=zScore(prob*(k+.5)/order);
   p+=step(i+1);
  }
  return prob*p/order;
 }
 return step(0);
}
export function vector(panel:Map<number,number>[],end:number){
 if(panel.length!==5)throw Error("need HYPE SOL XRP BTC ETH");
 const r=panel.map(m=>Math.log(Number(m.get(end))/Number(m.get(end-300))));
 return r.every(Number.isFinite)?[0,1,2,4].map(i=>r[i]-r[3]):undefined;
}
export function windows(rows:Market[]){
 const opens=[];
 for(const lines of groups(rows,m=>m.event).values()){
  const btc=lines.find(m=>m.ticker.endsWith("-BTC"));
  if(!btc||btc.open%7200!==0||btc.open<sec("2026-07-01")||btc.open>=sec("2026-12-09"))continue;
  if(lines.map(m=>m.ticker.split("-").at(-1)).sort().join(",")!=="BTC,ETH,HYPE,SOL,XRP")continue;
  if(lines.every(m=>m.open===btc.open&&m.close===btc.open+900))opens.push(btc);
 }
 return opens.sort((a,b)=>a.open-b.open);
}
export function racePlans(ms:Market[],panel:Map<number,number>[]){
 const plans:Plan[]=[];
 for(const m of ms){
  const t=m.open;
  const observed=vector(panel,t+300);
  if(!observed)continue;
  const sample=[];
  for(let end=t-4*day+300;end<=t;end+=300){
   const r=vector(panel,end);
   if(r)sample.push(r);
  }
  if(sample.length<900)continue;
  const l=factor(sample);
  if(!l)continue;
  const threshold=observed.map(x=>-x);
  const p=orthant(threshold,l);
  plans.push({d:date(t),m,at:t+360,signal:{threshold,l,n:sample.length,through:t+300,p}});
 }
 return plans;
}
