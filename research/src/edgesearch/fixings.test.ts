import test from "node:test";
import assert from "node:assert/strict";
import {quiet,metals,implication,pairPlans} from "./fixings.js";
import {sec,type Market} from "./math.js";
const at=sec("2026-11-01T13:00Z");
function line(ticker:string,close:number,x:number,value:string):Market{
 return {ticker,close,open:close-900,kind:"greater_or_equal",value,x,y:Number(value)>=x?1:0,paid:close+10,event:ticker,expected:close,rules:""};
}
test("yield window allows prior paid values only and treats exact threshold as flat",()=>{
 const a=[line("a",at-900,4,"4.001"),line("b",at,4,"4"),line("c",at+900,4,"4.05")];
 assert.equal(quiet(a,a)[0].signal.x,.06);
 a[1].x=4.001;
 a[0].value="4.002";
 assert.equal(quiet(a,a)[0].signal.x,.01);
 a[0].paid=at+181;
 assert.equal(quiet(a,a).length,0);
});
test("adjacent mill lines identical, greater strike implies inclusive line, payoff conflict counted",()=>{
 assert.equal(implication(42.349,42.35),0);
 assert.equal(implication(42.35,42.35),1);
 assert.equal(implication(42.348,42.35),-1);
 const h={...line("h",at,42.35,"43"),kind:"greater"};
 const q=line("q",at,42.35,"42");
 const ps=metals([h],[q]);
 const r=pairPlans(ps,new Map([["h",{a:.8,b:.7,t:at-600}],["q",{a:.3,b:.2,t:at-600}]]));
 assert.equal(r.failures,1);
 assert.equal(r.plans[0].signal.x,-.5);
});
