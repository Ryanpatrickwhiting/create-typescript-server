import test from "node:test";
import assert from "node:assert/strict";
import {points,roundBin,lows,gameCombo,combinePrices,joint} from "./demand.js";
import {day,sec,type Plan} from "./math.js";
const d="2026-11-03",at=sec(d)+22*3600;
const line={ticker:"KXNBAPTS-26NOV03AAABBB-AAAX1-30",event:"KXNBAPTS-26NOV03AAABBB",x:29.5,open:at-day,
 close:at+7*3600,paid:at+8*3600,y:1,expected:at+6*3600,label:"X",cap:NaN,old:false,kind:"greater",rules:"",value:""};
test("30+ roster uses latest known result only, same id and same team",()=>{
 const prior={...line,event:"KXNBAPTS-26NOV01CCCAAA",ticker:"KXNBAPTS-26NOV01CCCAAA-AAAX1-30",paid:at-day};
 const hit=points([line,prior,{...prior,y:0,paid:at}]);
 assert.equal(hit.plans[0].signal.x,-.04);
 assert.equal(points([line,{...prior,ticker:"KXNBAPTS-26NOV01CCCAAA-CCCX1-30"}]).plans.length,0);
 assert.equal(points([line,{...prior,paid:at-14*day-1}]).plans.length,0);
 assert.equal(points([line,{...prior,paid:at,y:1}]).plans.length,0);
 assert.equal(points([line,{...prior,y:0}]).plans[0].signal.x,0);
});
test("round bins include negative and boundary temperatures, one selected before quotes",()=>{
 assert.equal(roundBin(-11,-10),true);
 assert.equal(roundBin(0,1),true);
 assert.equal(roundBin(44,45),false);
 const bins=[39,41,43].map(x=>({...line,ticker:String(x),x,cap:x+1,event:"KXLOWTDEN-26NOV03"}));
 const a=lows(bins);
 assert.equal(a.plans[0].m.ticker,"39");
 assert.equal(a.plans[0].signal.x,-.04);
 assert.equal(lows(bins.slice(1)).plans[0].signal.x,0);
});
test("only paired home and over on same game with all YES legs",()=>{
 const a={event_ticker:"KXNBAGAME-26NOV03AAABBB",market_ticker:"KXNBAGAME-26NOV03AAABBB-BBB",side:"yes"};
 const b={event_ticker:"KXNBATOTAL-26NOV03AAABBB",market_ticker:"KXNBATOTAL-26NOV03AAABBB-217",side:"yes"};
 assert.equal(gameCombo([b,a])?.game,"26NOV03AAABBB");
 assert.equal(gameCombo([a,{...b,side:"no"}]),undefined);
 assert.equal(gameCombo([a,{...b,event_ticker:"KXNBATOTAL-26NOV03CCCDDD"}]),undefined);
 assert.ok(Math.abs(joint(.8,.6,-.3)-.4)<1e-8);
 assert.equal(joint(.8,.6,.6),.6);
});
test("joint correction uses only paid earlier legs and does not infer a missing book",()=>{
 const tri=(prefix:string):Plan[]=>["c","a","b"].map(s=>({d,at,m:{...line,ticker:prefix+s},signal:{}}));
 const early=tri("1"),late=tri("2");
 late.forEach(p=>p.d="2026-12-10");
 const q=new Map([...early,...late].map(p=>[p.m.ticker,{t:at,b:.45,a:.55}]));
 const x=combinePrices([early,late],q,"2026-12-01");
 assert.equal(x.n,1);
 assert.equal(x.correction,.25/21);
 early[1].m.paid=sec("2026-12-01");
 assert.equal(combinePrices([early,late],q,"2026-12-01").n,0);
 q.delete("1a");assert.equal(combinePrices([early,late],q,"2026-12-01").complete,1);
});
