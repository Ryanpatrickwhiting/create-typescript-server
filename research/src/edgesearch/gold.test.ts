import test from "node:test";
import assert from "node:assert/strict";
import {sec,type Market} from "./math.js";
import {gold,trade,execution,commission,goldScore,goldInfo} from "./gold.js";
test("outward ticks, whole-order fees, both directions",()=>{
 const q={b:3.9999,a:4},e={b:4.01,a:4.0101};
 assert.equal(execution(q,true),4.0004);
 assert.equal(execution(e,false),4.0095);
 assert.equal(commission(4.0004),.15);
 assert.equal(commission(5),.18);
 const t=trade(q,e,true);
 assert.ok(Math.abs(t.net-(.0091*500-.3-t.cash))<1e-9);
 assert.equal(trade(e,q,false).gross,t.gross);
});
test("gold requires both paid fixings, no funding crossing, exits priced separately",()=>{
 const t=sec("2026-11-04T16:00Z");
 const rows=[0,-1800].map((i)=>({open:t+i-900,close:t+i,paid:t+i+120,y:1,value:"4000"} as Market));
 const books=new Map([0,-1800,300,1200].map(i=>[t+i,{b:i===0?4.01:4,a:i===0?4.0101:4.0001}]));
 const r=gold(rows,books,[]);
 assert.equal(r.rows.length,1);
 assert.equal(goldInfo(r.rows).n,1);
 assert.equal(goldScore(r.rows).bets[0].side,"short");
 assert.equal(gold(rows,books,[t+360]).rows.length,0);
 books.delete(t+1200);
 assert.equal(gold(rows,books,[]).missingExit,1);
 rows[0].paid=t+301;
 assert.equal(gold(rows,books,[]).paid,0);
});
