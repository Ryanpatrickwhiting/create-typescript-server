import test from "node:test";
import assert from "node:assert/strict";
import {sec,day,type Market} from "./math.js";
import {observe,information,take,rest,print,restSummary} from "./information.js";

const approx=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-8,x+" vs "+y);
const d="2026-11-01",at=sec(d)+12*3600;
const m:Market={ticker:"KXRAINNYC-26JUL15-T0",event:"KXRAINNYC-26JUL15",kind:"greater",
 x:0,open:at-600,close:at+3600,expected:at+3600,paid:at+2*day,y:1,rules:"",value:""};
const q={b:.37,a:.43,t:at};
const plan={d,m,at,signal:{p:.50}};
const rows=observe([plan],new Map([[m.ticker,q]]));
const b=take(rows,d).bets[0];
test("information uses only pre-split published labels and measures gain on later mids",()=>{
 const r=rows[0];
 approx(r.x,.10);
 const early={...r,date:"2026-10-30",paid:at-day,at:at-2*day};
 const latePaid={...early,y:0,paid:at};
 const a=information([early,latePaid,r],d);
 assert.equal(a.fit,1);assert.equal(a.weight,1);
 approx(a.raw,.36);approx(a.adjusted,.25);approx(a.gain.mean,.11);
 const z=information([{...early,y:0},r],d);
 assert.equal(z.weight,0);assert.equal(z.gain.mean,0);
 const short=information([{...early,paid:at-14*3600},{...r,at:at-16*3600}],d);
 assert.equal(short.fit,0);
});
test("no duplicate events, future quote or scalar outcome",()=>{
 assert.throws(()=>observe([plan,plan],new Map([[m.ticker,q]])));
 assert.throws(()=>observe([plan],new Map([[m.ticker,{...q,t:at+1}]])));
 assert.equal(observe([{...plan,m:{...m,y:-1}}],new Map([[m.ticker,q]])).length,0);
 assert.equal(observe([plan],new Map()).length,0);
});
test("two cent cutoff, padded ask, integer order fee, NO complement and multi-day carry",()=>{
 const a=take([{...rows[0],x:-.02}],d).bets[0];
 assert.equal(a.side,"NO");assert.equal(a.outcome,0);approx(a.entry,.64);
 approx(a.fee,.0162);approx(a.net,-.6562*(1+.1/365));
 assert.equal(take([{...rows[0],x:.0199}],d).bets.length,0);
 assert.equal(b.entry,.44);approx(b.fee,.0173);
 approx(take(rows,d).peak,45.73);
});
test("parse print precision and reject unknown direction or contract",()=>{
 const data={ticker:m.ticker,trade_id:"a",taker_side:"no",yes_price_dollars:".37",count_fp:"3.5",created_time:d+"T12:00:05.125000Z"};
 assert.equal(print(data,m.ticker).ts,at+5.125);
 assert.throws(()=>print(data,"other"));
 assert.throws(()=>print({...data,taker_side:""},m.ticker));
});
test("maker needs opposing taker strictly inside window and uses first printable size, never quote",()=>{
 const p={id:"1",ts:at+6,yes:.37,size:7.8,taker:"no" as const};
 const missed=rest(b,[{...p,ts:at+5},{...p,yes:.38},{...p,taker:"yes"},{...p,ts:at+1800},{...p,size:.9}]);
 assert.equal(missed.size,0);assert.equal(missed.net,0);
 const hit=rest(b,[{...p,ts:at+7,size:120},p]);
 assert.equal(hit.fee,0);
 assert.deepEqual(JSON.parse(JSON.stringify(hit)),hit);
 assert.equal(hit.size,7);approx(hit.net,1-.37*(1+.1/365));
 const s=restSummary([hit,missed]);approx(s.rate,.5);approx(s.all.mean,7*hit.net/2);
 const no=take([{...rows[0],x:-.1}],d).bets[0];
 assert.equal(rest(no,[p]).size,0);
 const crossed=rest(no,[{...p,yes:.44,size:120,taker:"yes"}],.0175);
 approx(crossed.limit,.57);assert.equal(crossed.size,100);
 approx(crossed.fee,.0043);approx(crossed.net,-.5743*(1+.1/365));
});
