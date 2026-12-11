import test from "node:test";
import assert from "node:assert/strict";
import {bet,best,cost,day,date,eventDate,fee,groups,mean,mid,nearest,openAt,quote,sec,stats,summary,unpack,type Market} from "./math.js";
import {bin,calibrate,coastal,guidance,hours,reports} from "./weather.js";
import {bars,cryptoBets,fade,fixes,premium,volatility} from "./crypto.js";

const approx=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-8,x+" vs "+y);
const end=sec("2026-10-30T00:00:00Z");
const m:Market={ticker:"KXTEMPLAXHS-26OCT2920-T73.99",event:"KXTEMPLAXHS-26OCT2920",kind:"greater",x:73.99,
 open:end-3600,close:end,expected:end+300,paid:end+4200,y:0,rules:"",value:""};
const q={b:.4,a:.5,t:end-600};
const p={m,d:date(end),at:q.t,signal:{}};

test("one order of 100 rounds up once and treats opposite prices symmetrically",()=>{
 assert.equal(fee(.50),.0175);
 assert.equal(fee(.99),.0007);
 assert.equal(fee(.10),.0063);
 assert.equal(fee(.51),.0175);
 assert.equal(fee(.5201),fee(.4799));
 assert.throws(()=>fee(.12345));
 assert.throws(()=>fee(0));
});
test("settlement uses opposite book, one adverse cent, actual wait with floor and no future information in edge",()=>{
 const no=bet(p,q,false,.1)!;
 assert.equal(no.entry,.61);
 assert.equal(no.outcome,1);
 assert.equal(no.fee,.0167);
 approx(no.cash,.6267*.05/365);
 approx(no.net,1-.6267-.6267*.05/365);
 approx(no.edge!,.90-.6267);
 const later=bet({...p,m:{...m,paid:q.t+3*day}},q,false,.1)!;
 approx(later.edge!,no.edge!);
 approx(later.cash,3*no.cash);
 assert.equal(best(p,q,.1,.03)?.side,"NO");
 assert.equal(best(p,q,.50,.03),undefined);
 const yes=bet(p,q,true)!;
 assert.equal(yes.outcome,0);
 approx(yes.net,-.5275*(1+.05/365));
 assert.equal(cost({...q,a:.99},q.t,end,true),undefined);
 assert.throws(()=>bet(p,{...q,t:q.t+1},true));
 assert.throws(()=>cost(q,end,end-1,true));
});
test("use last observed close, never later or stale, both schemas in dollars, no revival of last good book",()=>{
 const c={end_period_ts:120,yes_bid:{close_dollars:"0.4000"},yes_ask:{close_dollars:"0.5000"}};
 const h={end_period_ts:180,yes_bid:{close:"0.2000"},yes_ask:{close:"0.2500"}};
 assert.deepEqual(quote([h,c],120),{t:120,b:.4,a:.5});
 assert.equal(mid(quote([h,c],180)!),.225);
 assert.equal(quote([c],180,60),undefined);
 assert.equal(quote([c,{...h,yes_bid:{close:".26"}}],180),undefined);
 assert.equal(quote([c,{...h,yes_ask:{close:".41"}}],180),undefined);
});
test("deduplicate listings and respect actual open interval and ticker day",()=>{
 const iso=(n:number)=>new Date(n*1000).toISOString();
 const row=[m.ticker,m.event,m.kind,m.x,iso(m.open),iso(end),iso(m.expected),iso(m.paid),"no","",""];
 assert.deepEqual(unpack([row,row]),[m]);
 assert.throws(()=>unpack([row,row.slice(0,8).concat("yes")]));
 assert.equal(eventDate(m),"2026-10-29");
 assert.equal(openAt(m,end),false);
 assert.equal(nearest([m,{...m,x:75,open:end}],end-1,75),m);
 assert.equal(groups([m,m],a=>a.event).size,1);
});
test("sample SE and date-clustered uncertainty use underlying observations",()=>{
 const s=stats([0,2,4]);
 approx(s.mean,2);
 approx(s.se,Math.sqrt(4/3));
 approx(s.t,Math.sqrt(3));
 assert.ok(Number.isNaN(stats([]).mean));
 assert.ok(Number.isNaN(stats([0]).se));
 const b=bet(p,q,true)!;
 const r=summary([{...b,net:0},{...b,net:0},{...b,date:"2026-10-31",net:1}]);
 approx(r.mean,100/3);
 approx(r.clusterSE,400/9);
 assert.equal(r.dates,2);
});
test("decode whole or fractional Celsius in METAR, then extrapolate only with both lags",()=>{
 const a=reports("LAX,2026-10-12 00:00,KLAX 120000Z AUTO 24009KT 10SM BKN033 BKN048 21/12 A2976 RMK T02100120 MADISHF");
 approx([...a.values()][0],69.8);
 assert.deepEqual(hours([m],a),[]);
 const list=hours([m],new Map([[end-2400,70],[end-1200,72]]));
 assert.equal(list[0].signal.project,74);
 assert.deepEqual([-2,-1,0,.1,1,1.1].map(bin),[0,1,1,2,2,3]);
 approx(calibrate(list,m.paid)[2].p,.5);
 approx(calibrate(list,m.paid+1)[2].p,1/3);
});
test("MOS uses exactly the next midnight from 00 UTC, strongest gradient once per day",()=>{
 const text="runtime,ftime,station,n_x\n2026-10-29 00:00:00,2026-10-30 00:00:00,KLAX,71\n2026-10-29 00:00:00,2026-10-31 00:00:00,KLAX,95";
 const coast=guidance(text,"KLAX");
 assert.equal(coast.get("2026-10-29"),71);
 const city={series:"A",coast,inland:new Map([["2026-10-29",74]]),ms:[{...m,open:end-day}]};
 const jobs=coastal([city,{...city,series:"B",inland:new Map([["2026-10-29",78]])}]);
 assert.equal(jobs.length,1);
 assert.equal(jobs[0].signal.city,"B");
});
test("Coinbase stores candle start and close at array index 4, premium windows exclude next bar",()=>{
 const book=new Map<number,number>();
 bars("[1758672000,112030,112030,111980,111980,9]",book);
 assert.equal(book.get(1758672060),111980);
 const a=new Map<number,number>(),b=new Map<number,number>();
 const t=end-900;
 for(let i=-1;i<35;i++){
  a.set(t-120-i*60,100);
  b.set(t-120-i*60,i<0?1000:i<5?101:100);
 }
 const x=premium(t-120,a,b)!;
 approx(x.delta,1e4*Math.log(1.01));
 assert.equal(x.n0,30);
 const plans=fixes([{...m,open:t}],a,b);
 assert.equal(plans.length,1);
 const h={...q,t:t+120};
 assert.equal(cryptoBets(plans,new Map([[m.ticker,h]]),true)[0].side,"YES");
 assert.equal(cryptoBets(plans,new Map([[m.ticker,{...h,a:.6}]]),true).length,0);
 assert.equal(premium(t-120,new Map(),b),undefined);
});
test("ETH RMS uses completed adjacent minutes, one minute delay, opposite sign",()=>{
 const t=end+3600-900,a=new Map<number,number>();
 for(let i=0;i<=60;i++)a.set(t-i*60,i%2?100:101);
 a.set(t+120,101.1);
 const s=volatility(t,a)!;
 approx(s.rms,Math.log(1.01));
 approx(s.z,Math.log(101.1/101)/(s.rms*Math.sqrt(13)));
 const first=fixes([{...m,open:t,close:t+900,paid:t+1300}],a)[0];
 const h={t:t+120,b:.63,a:.65};
 const plan=fade(first,h)!;
 assert.equal(plan.at,t+180);
 assert.equal(fade(first,{...h,b:.48,a:.49}),undefined);
 assert.equal(cryptoBets([plan],new Map([[m.ticker,h]]),false).length,0);
 assert.equal(cryptoBets([plan],new Map([[m.ticker,{...h,t:t+180}]]),false)[0].side,"NO");
 assert.equal(mean([1,2]),1.5);
});
