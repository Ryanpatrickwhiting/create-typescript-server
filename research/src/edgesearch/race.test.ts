import {strict as assert} from "node:assert";
import test from "node:test";
import {factor,orthant,vector,windows} from "./race.js";
import {sec} from "./math.js";
test("orthant quadrature matches independent and correlated analytic probabilities",()=>{
 const l=factor([[1,0],[0,1]])!;
 assert.deepEqual(l,[[1,0],[0,1]]);
 assert(Math.abs(orthant([0,0],l)-.25)<1e-6);
 assert(Math.abs(orthant([0,0],[[1,0],[.5,Math.sqrt(.75)]])-1/3)<.001);
 assert.equal(factor([[1,1],[1,1]]),undefined);
 assert.throws(()=>orthant([],[]));
});
test("competitor changes relative to BTC, no stale returns",()=>{
 const panel=[1,2,3,4,5].map(v=>new Map([[0,1],[300,v]]));
 assert.deepEqual(vector(panel,300),[1,2,3,5].map(v=>Math.log(v)-Math.log(4)));
 assert.equal(vector(panel,600),undefined);
});
test("five common windows, not related tickers with mismatched start",()=>{
 const open=sec("2026-11-11");
 const lines=["BTC","ETH","SOL","XRP","HYPE"].map(coin=>({event:"e",ticker:"e-"+coin,open,close:open+900,x:0,expected:0,paid:0,kind:"",rules:"",value:"",y:0}));
 assert.equal(windows(lines).length,1);
 assert(!windows(lines.slice(0,4)).length);
 lines[1].open++;
 assert(!windows(lines).length);
});
