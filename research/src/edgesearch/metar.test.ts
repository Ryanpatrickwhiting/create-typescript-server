import test from "node:test";
import assert from "node:assert/strict";
import {hourly,rain,transport} from "./metar.js";
import {sec,type Market} from "./math.js";
import {common,shock,pin,tapePlans} from "./tape.js";

const d="2026-10-15",t=sec(d)+43200;
const m:Market={ticker:"KXTEMPNYCHS-26OCT1509-T65.99",event:"KXTEMPNYCHS-26OCT1509",kind:"greater",x:65.99,
 open:t,close:t+3600,expected:t+3600,paid:t+7200,y:1,rules:"",value:"66"};
const h="station,valid,tmpf,dwpf,p01i,drct,sknt\n";
test("METAR CSV preserves the last routine report, rejects stale upstream data and reversals of wind",()=>{
 const a=hourly(h+"NYC,"+d+" 11:51,66,60,0,180,5\nNYC,"+d+" 11:41,64,60,0,180,5","NYC");
 const b=hourly(h+"EWR,"+d+" 11:55,68,60,0,270,9","EWR");
 assert.equal(a.get(t)!.tmp,66);
 const p=transport([m],a,b);
 assert.equal(p.length,1);assert.equal(p[0].at,t+600);assert.equal(p[0].signal.x,.06);
 assert.equal(transport([m],a,a).length,0);
 assert.equal(transport([m],a,new Map([[t,{...b.get(t)!,stamp:t-1801}]])).length,0);
 assert.throws(()=>hourly("station,valid","NYC"));
});
test("morning dryness requires five reports, numeric zeros and a low last dew-point depression",()=>{
 const a={...m,event:"KXRAINNYC-26OCT15",x:0};
 const text=h+[5,6,7,8,9,10].map(i=>"NYC,"+d+" "+String(i).padStart(2,"0")+":51,55,51,0,180,5").join("\n");
 const obs=hourly(text,"NYC");
 assert.equal(rain([a],obs).plans[0].signal.quarter,3);
 assert.equal(rain([a],hourly(text.replace(",0,",",M,"),"NYC")).plans.length,0);
 assert.equal(rain([a],hourly(text.replace(",0,",",T,"),"NYC")).plans.length,0);
 obs.delete(t-3600);obs.delete(t-7200);
 assert.equal(rain([a],obs).plans.length,0);
});
test("shock normalizes over prior sixty, requires complete lags and a three-minute gap to entry",()=>{
 const a=new Map<number,number>();
 for(let i=0;i<=65;i++)a.set(t-60-i*60,i%2?100:101);
 const b=new Map(a);a.set(t-60,105);
 const r=shock(a,t-60)!;
 assert.ok(Math.abs(r.rms-Math.log(1.01))<1e-8);
 assert.ok(common(a,b,t-60)!.x>0);
 assert.equal(common(a,a,t-60),undefined);
 const p=tapePlans([{...m,close:t+900}],a,b)[0];
 assert.equal(p.signal.through,t-60);assert.equal(p.at,t+120);
 a.delete(t-60-65*60);
 assert.equal(shock(a,t-60),undefined);
});
test("pin requires a prior crossing, ignores touches and buys toward the grid",()=>{
 const a=new Map<number,number>();
 for(let i=0;i<30;i++)a.set(t-i*60,50025);
 assert.equal(pin(a,t),undefined);
 a.set(t-60,50000);a.set(t-120,49975);
 const r=pin(a,t)!;
 assert.equal(r.grid,50000);assert.equal(r.flips,2);assert.equal(r.x,-.04);
 a.set(t,50001);assert.equal(pin(a,t),undefined);
});
