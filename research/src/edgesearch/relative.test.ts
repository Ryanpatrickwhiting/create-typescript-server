import {strict as assert} from "node:assert";
import test from "node:test";
import {curve,matched,metals,reused} from "./relative.js";
import {sec,date} from "./math.js";
const at=sec("2026-10-30T12:50Z");
const p=(time:number,v:number)=>({time,v,paid:time+60,ticker:"p"});
const terms=(v:number)=>[p(at-300,v),p(at-1200,4)];
const r={date:date(at),event:"e",ticker:"t",at,paid:at+620,close:at+600,open:at-900,t:at,a:.51,b:.49,y:0,x:0,
 signal:{two:terms(4.01),five:terms(4.02),target:101,ticker:"s"}};
test("curve aligns both endpoints, rejects late fixings and locks beta",()=>{
 const future=sec("2026-11-15");
 const out=curve([r,{...r,at:future,date:date(future),signal:{...r.signal,two:terms(4.05)}}]);
 assert.equal(out.training,1);assert(Math.abs(out.beta-.5)<1e-9);assert.equal(out.plans[1].signal.x,-.12);
 assert(!matched({...r,signal:{...r.signal,two:[p(at-60,4),p(at-960,4)]}}));
 assert.throws(()=>reused([{...r,t:at-60}],out.plans));
});
test("metal signal requires two quarter starts and synchronized gold quotes",()=>{
 const silver=(open:number,x:number)=>({event:"e",ticker:"s",open,close:open+900,expected:0,paid:open+930,kind:"greater_or_equal",x,value:"",y:1,rules:""});
 const bars=new Map([[at-300,{b:100,a:100}],[at-2100,{b:100,a:100}]]);
 const earlier=silver(at-2100,100),latest=silver(at-300,101);
 assert.equal(metals([r],[earlier,latest],bars)[0].signal.x,-.10);
 assert.equal(metals([r],[latest],bars).length,0);
 assert.throws(()=>metals([r],[earlier,{...latest,x:100}],bars));
});
