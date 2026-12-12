import test from "node:test";
import assert from "node:assert/strict";
import {feeMetal,normal,flows,side,settleFlows,slope,type Metal} from "./metalFlow.js";
import {sec} from "./math.js";
const h=sec("2026-11-02T12:00Z");
const bar=(t:number,b:number,w=.0002)=>({t,b,a:b+w});
const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-8);
test("metals cent fee per execution, outward tick pad and collateral drag",()=>{
 assert.equal(feeMetal(4,500),.15);
 assert.equal(feeMetal(1.25,1000),.09);
 assert.equal(feeMetal(1.2501,1000),.10);
 const r=side(bar(h,4),bar(h+1800,4.01),500,true);
 near(r.entry,4.0007);near(r.exit,4.0095);near(r.fee,.30);
 near(r.net,4.4-.30-500*r.entry*.05/365/48);
});
test("restored width requires complete prehistory and precise gap",()=>{
 const input=Array.from({length:40},(_,i)=>bar(h+(i-39)*60,4,i===31?.001:.0002));
 assert.ok(normal(input,bar(h+120,4)).restored);
 assert.ok(!normal(input,bar(h+120,4,.0005)).restored);
 assert.throws(()=>normal(input,bar(h+180,4)));
 const bars=[...input,bar(h+120,4),bar(h+1020,4)];
 const r=flows("E078",[{ticker:"gold",payments:[],map:new Map(bars.map(b=>[b.t,b]))}]);
 assert.equal(r.rows.length,0); // even hour
});
test("two opposite quantities, missing exits and funding veto",()=>{
 const input=(v:number):Metal=>{
  const a=[bar(h-1800,1),bar(h,v),bar(h+300,1),bar(h+2100,v)];
  return {ticker:"test",map:new Map(a.map(b=>[b.t,b])),payments:[]};
 };
 const a=input(.99),b=input(1.01);
 const res=flows("E077",[a,b]);
 assert.ok(res.rows[0].x>0);
 const bets=settleFlows("E077",res.rows).bets;
 assert.deepEqual(bets[0].fills.map(f=>f.long),[true,false]);
 assert.equal(bets[0].fills[0].n,1499);
 assert.ok(bets[0].net<0);
 b.map.delete(h+2100);
 assert.equal(flows("E077",[a,b]).audit.missingActiveExit,1);
 a.payments.push({at:h+600,rate:.001});
 assert.equal(flows("E077",[a,b]).audit.eligible,0);
});
test("payment direction requires opposite pre-move, clustered linear slope",()=>{
 const a=[bar(h-1800,4.1),bar(h,4),bar(h+600,4),bar(h+2400,4.1)];
 const m={ticker:"gold",map:new Map(a.map(b=>[b.t,b])),payments:[{at:h,rate:.00005}]};
 const s=flows("E076",[m]);
 near(s.rows[0].x,.5);
 assert.ok(settleFlows("E076",s.rows).late.mean>0);
 m.payments[0].rate*=-1;
 assert.equal(flows("E076",[m]).rows.length,0);
 const f=slope([1,2,3,4].map(x=>({date:String(x%2),x,outcome:1+2*x})));
 near(f.slope,2);near(f.se,0);
});
