import test from "node:test";
import assert from "node:assert/strict";
import {contains,polls,solve,temperatures,peak} from "./states.js";
import {sec,day} from "./math.js";
import type {Line} from "./readings.js";
test("RCP tails exclude boundary and matching label requires two prior payments",()=>{
 const t=sec("2026-10-07");
 const rows=[0,1,2,3].map(i=>({ticker:"A"+i,event:"A-26OCT"+String(7+i).padStart(2,"0"),
  kind:"between",x:45,cap:45,value:"45.0",open:t+i*day,close:t+i*day+64800,paid:t+i*day+68000,y:1} as Line));
 assert.equal(contains({...rows[0],kind:"greater"},45),false);
 assert.equal(contains({...rows[0],kind:"less"},45),false);
 assert.equal(polls(rows).length,2);
 assert.equal(polls(rows)[0].signal.p,2/3);
 rows[1].paid=t+10*day;
 assert.equal(polls(rows).length,0);
});
test("load fit recovers a line and rejects singular inputs",()=>{
 const v=solve([0,1,2].map(x=>({a:[1,x],y:1+2*x})));
 assert.ok(Math.abs(v[0]-1)<1e-10&&Math.abs(v[1]-2)<1e-10);
 assert.throws(()=>solve([{a:[1,0],y:1}]));
 assert.throws(()=>peak([],new Map(),new Map()));
});
test("hourly archive uses observation clock and allows no post-19 input",()=>{
 const obs=new Map(Array.from({length:15},(_,i)=>[i,{stamp:3600*(6+i)+1,tmp:i,dew:0,precip:0,dir:0,speed:0}]));
 assert.deepEqual(temperatures(obs,0),{t:18*3600+1,T:12,D:0,L:0,n:8});
});
