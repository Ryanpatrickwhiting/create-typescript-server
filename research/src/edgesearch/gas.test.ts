import test from "node:test";
import assert from "node:assert/strict";
import {gasPlans,gasRate,known,medianDistinct,regress,stateWeights,states} from "./gas.js";
import {sec,day,type Market} from "./math.js";

const d=sec("2026-09-20");
function reading(dd:number,level:string):Market {
 const event="KXAAAGASD-26SEP"+(20+dd);
 return {event,ticker:event+"-3.4",kind:"greater",x:3.4,open:d+(dd-1)*day+14*3600,close:d+dd*day+4*3600,
  paid:d+dd*day+15*3600,expected:d+dd*day+14*3600,y:0,rules:"",value:level};
}
test("pick physical gasoline totals in 2023, same state order and only known releases",()=>{
 const csv=["status,State,MSN,2023,2024",...states.map((a,i)=>"F,"+a+",MGTCP,"+(i+1)+",9")].join("\n");
 assert.deepEqual(stateWeights(csv),[1,2,3,4]);
 assert.throws(()=>stateWeights(csv.replace("2023","2022")));
 assert.equal(medianDistinct([1,1,3,5]),3);
 assert.equal(medianDistinct([1,1,3]),2);
 assert.ok(Number.isNaN(known([reading(0,"3.71")],d)));
 assert.equal(known([reading(0,"$3.71")],d+day),3.71);
});
test("state changes minus national change, target outcome cannot enter predictors",()=>{
 const panel=[0,1,2,3,4].map(i=>[reading(-2,"3"),reading(-1,String(3.01+i*.01)),reading(0,"9.8")]);
 const {sample,plans}=gasPlans(panel,[1,1,1,1]);
 assert.equal(sample.length,0);
 assert.equal(plans.length,1);
 assert.ok(Math.abs(Number(plans[0].signal.diff)-.025)<1e-10);
 const p=plans[0];
 assert.equal(p.at,d-14400);
 const model=regress([{diff:-1,change:-1},{diff:0,change:1},{diff:1,change:3}])!;
 assert.equal(model.slope,2);
 assert.equal(model.intercept,1);
 assert.equal(gasRate(p,model),.8);
 assert.equal(regress([]),undefined);
 panel[1][1].paid=d;
 assert.equal(gasPlans(panel,[1,1,1,1]).plans.length,0);
});
