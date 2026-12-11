import {test} from "node:test";
import assert from "node:assert/strict";
import {triples,interpolate,zScore} from "./ladder.js";
import {normal} from "./sports.js";
import {sec,type Market} from "./math.js";
test("linear z across equally spaced strikes, lower central strike, same-hour interior quotes",()=>{
 const t=sec("2026-11-13T18:00Z");
 const ms:Market[]=[4.50,4.51,4.52,4.53].map((x,i)=>({x,ticker:String(i),kind:"greater",event:"rate",open:t,close:t+3540,expected:t+3600,paid:t+7500,rules:"",value:"",y:0}));
 const a=triples(ms);
 assert.equal(a.length,1);assert.equal(a[0][1].m.x,4.51);assert.equal(a[0][1].at,t+1200);
 assert.equal(triples([ms[0],ms[1],ms[3]]).length,0);
 const q=new Map([.8,.65,.2].map((v,i)=>[String(i),{b:v-.01,a:v+.01,t:t+1200}]));
 const p=interpolate(a,q)[0];
 assert.ok(Math.abs(Number(p.signal.p)-.5)<1e-7);
 q.delete("2");
 assert.equal(interpolate(a,q).length,0);
 assert.ok(Math.abs(normal(zScore(.002))-.002)<1e-9);
 assert.throws(()=>zScore(1));
});
