import {groups,openAt,mid,date,type Market,type Plan,type Quote} from "./math.js";
import {normal} from "./sports.js";

export function zScore(p:number){
 if(!(p>0&&p<1))throw Error("invalid probability");
 let lo=-9,hi=9;
 for(let i=0;i<48;i++){
  const z=(lo+hi)/2;
  if(normal(z)<p)lo=z;else hi=z;
 }
 return (lo+hi)/2;
}
export function triples(ms:Market[]){
 const plans:Plan[][]=[];
 for(const a of groups(ms,m=>m.event).values()){
  const at=a[0].close-39*60,d=date(at);
  if(at%3600!==1200||d>"2026-12-10"||d<"2026-10-09")continue;
  const ordered=a.filter(m=>m.kind==="greater"&&openAt(m,at)&&Number.isFinite(m.x)).sort((u,v)=>u.x-v.x);
  if(ordered.length<3)continue;
  const i=Math.floor((ordered.length-1)/2);
  const [l,c,h]=ordered.slice(i-1,i+2);
  if(![c.x-l.x,h.x-c.x].every(x=>Math.abs(x-.01)<1e-9))continue;
  plans.push([l,c,h].map(m=>({d,at,m,signal:{}})));
 }
 return plans;
}
export function interpolate(sets:Plan[][],quotes:Map<string,Quote>){
 const plans:Plan[]=[];
 for(const [l,c,h] of sets){
  const [a,b,z]=[l,c,h].map(p=>quotes.get(p.m.ticker));
  if(!a||!b||!z||mid(b)<.1||mid(b)>.9||mid(a)<=mid(z))continue;
  const p=normal((zScore(mid(a))+zScore(mid(z)))/2);
  plans.push({...c,signal:{low:l.m.ticker,high:h.m.ticker,lo:a,hi:z,strike:c.m.x,p}});
 }
 return plans;
}
