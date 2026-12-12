import test from "node:test";
import assert from "node:assert/strict";
import {draw,poissonOver,totalRate,regulation,calibrateDraw,matches,priceDraws} from "./hockeyOdds.js";
import {sec,type Market} from "./math.js";

test("over on whole goals, Poisson inversion and equality mass",()=>{
 assert.equal(poissonOver(.5,1),1-Math.exp(-1));
 assert.ok(Math.abs(poissonOver(1.5,1)-(1-2/Math.E))<1e-12);
 assert.ok(Math.abs(totalRate(5.5,poissonOver(5.5,6))-6)<1e-10);
 assert.equal(draw(3,0),Math.exp(-3));
 assert.ok(Math.abs(draw(2,.5)-.308508322553671)<1e-12);
 assert.throws(()=>draw(1,-.1));
});
test("first period tie determines imbalance, saturates at symmetry, training factor shrinks",()=>{
 const over=poissonOver(5.5,6);
 const r=regulation(5.5,over,draw(2,.32));
 assert.ok(Math.abs(r.share-.32)<1e-9);
 assert.ok(Math.abs(r.mass-draw(6,.68))<1e-9);
 assert.equal(regulation(5.5,over,.9).share,.5);
 assert.equal(calibrateDraw([{mass:.5,y:1}]),1.2);
});
test("one joined triple per game, no unquoted leg, enforce scheduled time",()=>{
 const at=sec("2026-11-01T17:00Z");
 const m=(key:string,x:number)=>({open:at-1,close:at+1,paid:at+10,x,y:1,ticker:key,event:key.split("-")[0]+"-26NOV01ABCDEF",expected:at+14400,kind:"greater"} as Market);
 const a=matches([m("P-TIE",0)],[m("OT",.5)],[m("TOTAL",5.5)]);
 assert.equal(a.length,1);
 assert.equal(priceDraws(a,new Map()).plans.length,0);
 const quotes=new Map(a[0].map(p=>[p.m.ticker,{a:.5,b:.4,t:at}]));
 const r=priceDraws(a,quotes);
 assert.equal(r.fit,0);
 assert.equal(r.plans.length,1);
 assert.equal(r.plans[0].signal.p,r.plans[0].signal.mass);
 assert.equal(matches([m("P-TIE",0)],[{...m("OT",.5),expected:at+100}],[m("TOTAL",5.5)]).length,0);
});
