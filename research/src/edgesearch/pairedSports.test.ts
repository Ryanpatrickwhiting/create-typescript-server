import test from "node:test";
import {strict as assert} from "node:assert";
import {sec} from "./math.js";
import {combine,doublePlans,tennisPlans,ordinary,setStrength} from "./pairedSports.js";
const d="2026-11-10",at=sec(d)+36000;
const m={ticker:"KXATPSETWINNER-26NOV10AAABBB-1-AAA",event:"KXATPSETWINNER-26NOV10AAABBB-1",label:"A",open:at-1000,expected:at+14400,paid:at+19000,close:at+16000,y:1,x:.5,kind:"",value:"",old:true,rules:""};
test("best-of-three inversion and dated match join",()=>{
 assert(Math.abs(setStrength(.84375)-.75)<1e-10);
 assert(Math.abs(setStrength(.5)-.5)<1e-10);
 assert.throws(()=>setStrength(-1));
 assert(!ordinary("2026-06-05"));assert(!ordinary("2026-09-01"));
 const a={...m,ticker:"KXATPMATCH-26NOV10AAABBB-AAA",event:"KXATPMATCH-26NOV10AAABBB"};
 assert.equal(tennisPlans([m],[a]).length,1);assert(!tennisPlans([m],[{...a,label:"B"}]).length);
 assert(!tennisPlans([m],[{...a,expected:at}]).length);
});
test("points and boards intersection needs same player and actual quoted legs",()=>{
 const t=at+12*3600;
 const dd={...m,expected:t+15000,paid:t+15200,close:t+15000,ticker:"DD-26NOV10AAABBB-AB1",event:"DD-26NOV10AAABBB",y:0};
 const p={...dd,ticker:"PTS-26NOV10AAABBB-AB1-10",label:"A: 10+",x:9.5,y:1};
 const b={...p,ticker:"REB-26NOV10AAABBB-AB1-10"};
 const plans=doublePlans([dd],[p],[b]);
 assert.equal(plans.length,1);assert(!doublePlans([dd],[p],[{...b,label:"B: 10+"}]).length);
 const q={a:.91,b:.89,t},book=new Map([[p.ticker,q],[b.ticker,q]]);
 assert.equal(combine(plans,book,d).plans.length,0);
 book.set(dd.ticker,{b:.69,a:.71,t});
 const a=combine(plans,book,d);
 assert.equal(a.violations,1);assert(Math.abs(Number(a.plans[0].signal.x)-.1)<1e-9);
});
