// K NHL full-game totals count the deciding goal. Treat the posted total as a
// Poisson approximation and calibrate the regulation draw mass on past games.
import {groups,mean,mid,nearest,openAt,sec,type Market,type Plan,type Quote} from "./math.js";
import {dated} from "./calendar.js";
export function poissonOver(k:number,lambda:number){
 if(k<0||!Number.isFinite(k)||lambda<0||!Number.isFinite(lambda))throw Error("bad total");
 let cell=Math.exp(-lambda),cdf=cell;
 for(let i=1;i<=Math.floor(k);i++)cdf+=cell*=lambda/i;
 return Math.max(0,1-cdf);
}
export function totalRate(k:number,prob:number){
 if(!(prob>0&&prob<1&&k>=0&&k<12))throw Error("bad probability or line");
 let lo=0,hi=50;
 for(let i=0;i<54;i++){
  const m=(lo+hi)/2;
  if(poissonOver(k,m)<prob)lo=m;else hi=m;
 }
 return (lo+hi)/2;
}
// Sum P(A=i,B=i) for independent Poisson counts, by recurrence.
export function draw(rate:number,share:number){
 if(!(rate>=0&&rate<=50&&share>=0&&share<=1))throw Error("bad intensities");
 let term=Math.exp(-rate),p=term;
 for(let i=1;i<=100;i++)p+=term*=rate*rate*share*(1-share)/(i*i);
 return p;
}
export function regulation(line:number,over:number,tie:number){
 if(!(tie>0&&tie<1))throw Error("bad tie probability");
 const rate=totalRate(line,over);
 let a=0,b=.5;
 for(let i=0;i<54;i++){
  const m=(a+b)/2;
  if(draw(rate/3,m)<tie)a=m;else b=m;
 }
 const share=(a+b)/2;
 return {rate,share,mass:draw(rate,share)};
}
export function calibrateDraw(early:{mass:number;y:number}[]){
 if(early.length===0)return 1;
 return (2+mean(early.map(r=>r.y))*early.length)/(2+mean(early.map(r=>r.mass))*early.length);
}

export const hockeyCut="2026-11-01";
export function matches(first:Market[],ot:Market[],total:Market[]){
 const key=(m:Market)=>m.event.split("-")[1];
 const period=groups(first.filter(m=>m.ticker.endsWith("-TIE")),key);
 const totals=groups(total,key);
 const triples:Plan[][]=[];
 for(const [game,ms] of groups(ot,key)){
  const m=ms.find(r=>r.x===.5)??ms.find(r=>r.ticker.endsWith("-OT"));
  if(!m)continue;
  const d=dated(m.event),at=sec(d)+17*3600;
  const tie=period.get(game)?.find(r=>openAt(r,at));
  const over=nearest(totals.get(game)??[],at,5.5);
  if(!tie||!over||!openAt(m,at)||!(m.expected>=at+4*3600)||d>"2026-12-10")continue;
  triples.push([m,tie,over].map(m=>({m,d,at,signal:{}})));
 }
 return triples;
}
export function priceDraws(triples:Plan[][],prices:Map<string,Quote>){
 const records=[];
 for(const [p,tie,total] of triples){
  const q=prices.get(p.m.ticker),b=prices.get(tie.m.ticker),c=prices.get(total.m.ticker);
  if(!q||!b||!c||p.m.y<0||!Number.isFinite(p.m.paid))continue;
  const est=regulation(total.m.x,mid(c),mid(b));
  records.push({p,q,y:p.m.y,...est,tie:tie.m.ticker,total:total.m.ticker,line:total.m.x,b,c});
 }
 const early=records.filter(r=>r.p.d<hockeyCut&&r.p.m.paid<sec(hockeyCut));
 const factor=calibrateDraw(early);
 const rawGain=mean(early.map(r=>(r.y-mid(r.q))**2-(r.y-r.mass)**2));
 const plans=records.map(({p,q,y,...s})=>({...p,signal:{...s,factor,p:Math.min(1,s.mass*factor)}}));
 return {plans,factor,rawGain,fit:early.length};
}
