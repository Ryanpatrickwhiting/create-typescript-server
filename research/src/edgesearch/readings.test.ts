import test from "node:test";
import assert from "node:assert/strict";
import {day,sec,date,type Market} from "./math.js";
import {mortgage,repo,retail,traffic,line,readings,empirical,released,type Line} from "./readings.js";
const t=sec("2026-11-30");
const data=Array.from({length:16},(_,i)=>({d:date(t+(i-15)*day),v:[i>=8?5:4,i===8?6:0]}));
function print(paid:number,value:string){
 return {paid,value,y:0,kind:"",label:"Above 1,900,000",open:t-3600,close:t+3600,ticker:"A",event:"A-26NOV30"} as Line;
}
test("older subtitles, revision cut and exact hits",()=>{
 const a=print(t+4000,"1.9");
 assert.equal(line(a)?.x,1900000);
 assert(Number.isNaN(released([a],t)));
 assert.equal(released([a],a.paid+1),1.9);
 assert.equal(empirical([0],1,1,true),2/3);
 assert.equal(empirical([0],1,1,false),1/3);
 const r=readings([a],"2026-12-01",0,()=>({project:1900000}),new Map());
 assert.deepEqual(r.errors,[0]);
 assert.equal(r.plans[0].signal.p,1/3);
});
test("as-of windows for mortgage, repo, and traffic scaling",()=>{
 assert.equal(mortgage(t,data)?.project,7);
 assert.equal(mortgage(t,data)?.prev,"2026-11-23");
 assert.equal(repo(t+day,[{d:"2026-11-27",v:[5,4]}])?.project,4.52);
 const v=new Map(data.map(b=>[sec(b.d),b.v[0]]));
 assert.equal(traffic(t,v)?.project,6.25);
 v.delete(t-4*day);
 assert.equal(traffic(t,v),undefined);
});
test("retail survey gap uses paid prices on two Mondays",()=>{
 const h=new Map<string,Market[]>([[date(t-7*day),[print(t-6*day,"3")]], [date(t-14*day),[print(t-13*day,"3")]]]);
 assert.equal(retail(t,data,h)?.project,3.5);
 h.get(date(t-7*day))![0].paid=t;
 assert.equal(retail(t,data,h),undefined);
});
