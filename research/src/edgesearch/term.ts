import {sec,day,date,mean,groups,openAt,type Plan,type Market} from "./math.js";
import {normal} from "./sports.js";
export const termCut="2025-01-01";
export function volFactor(vix:number,vxv:number){
 const f=(3*vxv**2-vix**2)/2;
 return Math.sqrt((vix**2+(vix**2-f)/3)/252)/100;
}
export function stress(days:{d:string;v:number[]}[]){
 const vol=days.filter(({v})=>v[0]>0&&v[1]>0).reverse();
 const sp=days.filter(({v})=>v[2]>0);
 const set=new Map<string,{S:number;vix:number;vxv:number;stamp:string;sd:number}>();
 const ratios:number[]=[];
 for(let i=1;i<sp.length;i++){
  const {d,v}=sp[i];
  const prior=vol.find(x=>sec(x.d)<=sec(d)-3*day);
  if(!prior||sec(prior.d)<sec(d)-7*day)continue;
  const [vix,vxv]=prior.v;
  if(vix/vxv<.97)continue;
  const S=sp[i-1].v[2],sd=volFactor(vix,vxv);
  if(d<termCut)ratios.push((Math.log(v[2]/S)/sd)**2);
  set.set(d,{S,vix,vxv,stamp:prior.d,sd});
 }
 return {set,scale:Math.sqrt(mean(ratios)),training:ratios.length};
}
export function ranges<T extends Market & {cap:number}>(ms:T[],data:ReturnType<typeof stress>){
 const plans:Plan[]=[];
 for(const [d,rows] of groups(ms,m=>date(m.close))){
  const a=data.set.get(d);
  if(!a||d<"2022-04-28"||d>"2026-12-10")continue;
  const dist=(m:T)=>Math.abs((m.x+m.cap)/2-a.S);
  const m=rows.filter(m=>m.kind==="between"&&m.x>0&&m.cap>m.x&&openAt(m,m.close-21600)&&
    new Date(m.close*1000).toLocaleTimeString("en-US",{timeZone:"America/New_York",hourCycle:"h23",hour:"2-digit",minute:"2-digit"})==="16:00")
   .sort((x,y)=>dist(x)-dist(y)||x.ticker.localeCompare(y.ticker))[0];
  if(!m)continue;
  const cdf=(x:number)=>normal(Math.log(x/a.S)/(data.scale*a.sd));
  plans.push({m,d,at:m.close-21600,signal:{...a,lo:m.x,hi:m.cap,p:cdf(m.cap)-cdf(m.x)}});
 }
 return plans;
}
