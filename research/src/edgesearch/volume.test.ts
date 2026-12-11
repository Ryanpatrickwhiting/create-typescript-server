import test from "node:test";
import assert from "node:assert/strict";
import {burst,pressure} from "./volume.js";
import {sec,type Market} from "./math.js";
test("exact volume blocks, high versus low, no later minute or missing minute",()=>{
 const open=sec("2026-11-01T01:30Z"),end=open-60;
 const m:Market={ticker:"A",event:"A",open,close:open+900,expected:open+900,paid:open+1200,y:0,kind:"",value:"",x:0,rules:""};
 const rows=Array.from({length:65},(_,i)=>[end-(65-i)*60,99,100,90,100,i<60?1:2.5]);
 const p=pressure([m],()=>rows)[0];
 assert.equal(p.at,open+120);assert.equal(p.signal.median,5);
 assert.equal(p.signal.volume,12.5);assert.equal(p.signal.x,.08);
 rows[64][4]=90;
 assert.equal(burst([...rows,[end,111,222,2,22,1]],end)!.x,-.08);
 assert.equal(burst(rows.slice(1),end),undefined);
 rows[64][5]=2.49;
 assert.equal(burst(rows,end),undefined);
});
