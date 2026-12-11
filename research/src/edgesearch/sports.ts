import {day,sec,date,groups,eventDate,openAt,target,nearest,best,mid,bet,split,stats,type Market,type Plan,type Quote,type Bet} from "./math.js";

// Abramowitz & Stegun 26.2.17. Solve for normal quantiles by bisection.
export function normal(z:number):number{
 if(z<0)return 1-normal(-z);
 const t=1/(1+.2316419*z);
 return 1-Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
}
export function margin(q:number,x:number){
 if(!(q>0&&q<1&&x>0))throw Error("margin");
 let a=-10,b=10;
 for(let i=0;i<50;i++){
  const m=(a+b)/2;
  if(normal(m)<q)a=m;else b=m;
 }
 return normal((a+b)/2-x/12);
}
export function schedule(ms:Market[]){
 const games:{d:string;m:Market;home:string;away:string;tip:number}[]=[];
 for(const [event,list] of groups(ms,x=>x.event)){
  const teams=event.split("-")[1].slice(7);
  const homeLine=list.find(x=>list.some(other=>other!==x && other.ticker.split("-").at(-1)! + x.ticker.split("-").at(-1)! === teams));
  if(!homeLine)continue;
  const home=homeLine.ticker.split("-").at(-1)!;
  const away=teams.slice(0,-home.length);
  if(!away||!list.some(x=>x.ticker===event+"-"+away))continue;
  games.push({d:eventDate(homeLine),m:homeLine,home,away,tip:homeLine.expected-10800});
 }
 return games;
}
export function spreads(games:Market[],lines:Market[]){
 const candidates=groups(lines,x=>x.event.split("-")[1]);
 const pairs:{game:Plan;line:Plan}[]=[];
 for(const {d,m,home,tip} of schedule(games)){
  const signalTime=tip-5400;
  if(!target(d)||!openAt(m,signalTime))continue;
  const options=candidates.get(m.event.split("-")[1])??[];
  const h=options.filter(x=>x.ticker.split("-").at(-1)!.replace(/\d+$/,"")===home);
  const l=nearest(h,signalTime,4.5);
  if(!l||!openAt(l,tip-4500))continue;
  pairs.push({game:{m,d,at:signalTime,signal:{}},line:{m:l,d,at:tip-4500,signal:{home,x:l.x,tip}}});
 }
 return pairs;
}
export function nba(pairs:ReturnType<typeof spreads>,book:Map<string,Quote>){
 const bets:Bet[]=[];
 let matched=0;
 for(const {game,line} of pairs){
  const g=book.get(game.m.ticker),q=book.get(line.m.ticker);
  if(!g||!q||!Number.isFinite(line.m.y))continue;
  matched++;
  const plan={...line,signal:{...line.signal,win:game.m.ticker,quote:g}};
  const b=best(plan,q,margin(mid(g),line.m.x),.02);
  if(b)bets.push(b);
 }
 return {bets,matched};
}
export function hockey(ms:Market[]){
 const games=schedule(ms);
 const plans:Plan[]=[];
 for(const {d,m,tip,away,home} of games){
  const at=sec(d)+18*3600;
  if(!target(d)||tip<at+3600||!openAt(m,at))continue;
  const yesterday=date(sec(d)-day);
  const prev=games.filter(x=>x.d===yesterday);
  const trip=prev.find(x=>x.away===away&&x.home!==home&&x.m.paid<=at);
  const rested=!prev.some(x=>x.away===home||x.home===home);
  plans.push({m,d,at,signal:{tip,home,away,prev:trip?.m.event,prevPaid:trip?.m.paid,rested,eligible:!!trip&&rested}});
 }
 return plans;
}
export function nhl(plans:Plan[],book:Map<string,Quote>){
 const control:number[]=[],treated:number[]=[],bets:Bet[]=[];
 for(const p of plans){
  const q=book.get(p.m.ticker);
  if(!q||!Number.isFinite(p.m.y))continue;
  if(p.d<split&&p.m.paid<sec(split))(p.signal.eligible?treated:control).push(100*(p.m.y-mid(q)));
  if(p.signal.eligible){
   const b=bet(p,q,true);
   if(b)bets.push(b);
  }
 }
 const a=stats(treated),b=stats(control);
 return {bets,treated:a,control:b,gate:a.mean>0&&a.mean>b.mean};
}
