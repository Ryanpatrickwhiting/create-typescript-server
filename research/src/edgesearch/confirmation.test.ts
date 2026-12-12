import test from "node:test";
import assert from "node:assert/strict";
import {openings,daily,decision,residualSlope} from "./confirmation.js";
import {sec,date,type Market,type Bet} from "./math.js";
import type {Observation} from "./information.js";
test("confirmation uses the previous UTC day, original extrema and disjoint UTC slots",()=>{
 const base=sec("2026-07-01");
 for(const asset of ["ETH","BTC"] as const){
  const ms=Array.from({length:48},(_,i)=>{
   const open=base+i*1800;
   return {ticker:"KX"+asset+"15M-"+i,open,close:open+900} as Market;
  });
  const p=openings(ms,asset,d=>Array.from({length:1440},(_,i)=>{
   const t=sec(d)+i*60;
   return [t,95,100,90,100,t%3600>=24*60&&t%3600<29*60?2.5:1];
  }));
  assert.equal(p.eligible,asset==="BTC"?20:24);
  assert.equal(p.plans[0].at,base+1920);
  assert.equal(p.plans[0].signal.burstX,.08);
  assert.equal(p.plans[0].signal.x,-.08);
  assert.ok(p.plans.every(r=>asset==="ETH"||r.m.open%21600!==5400));
 }
});
test("daily t uses actual daily sums on active days and requires two positive periods",()=>{
 const a=[{date:"A",net:.1},{date:"A",net:.2},{date:"C",net:.1}] as Bet[];
 assert.deepEqual(daily(a),{mean:20,se:10,n:2,t:2});
 const b=Array.from({length:50},(_,i)=>({date:date(sec("2026-06-30")+86400*i),net:i%2?.01:.02})) as Bet[];
 assert.ok(decision(b).qualifies);
 assert.ok(!decision(b.slice(0,49)).qualifies);
 b[0].net=0;
 assert.ok(!decision(b).qualifies);
 assert.deepEqual(residualSlope([{x:-1,b:.4,a:.6,y:0},{x:1,b:.4,a:.6,y:1}] as Observation[]),{n:2,slope:.5,intercept:0});
});
