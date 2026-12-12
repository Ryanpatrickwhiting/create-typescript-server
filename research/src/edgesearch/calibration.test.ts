import {test} from "node:test";
import assert from "node:assert/strict";
import {band,calibration,contrast,racing,protection,session,insurance,selectOne,panelRows} from "./calibration.js";
import {day,sec} from "./math.js";
import type {Observation} from "./information.js";
// Arithmetic boundary cases only. No fixtures enter the screen tables.
const cut="2026-04-01",t=sec(cut);
const row:Observation={event:"e",ticker:"q",date:cut,b:.39,a:.41,open:t-180,close:t+720,at:t,t,paid:t+900,y:1,x:0,signal:{}};
const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-9);
test("bands group repeated words within an event before shrinkage and exclude pending labels",()=>{
 assert.equal(band(row),2);
 const first={...row,date:"2026-03-31",at:t-day,paid:t-60};
 const fit=Array.from({length:10},(_,i)=>({...first,event:String(i)}));
 const pending={...first,event:"pending",paid:t};
 const res=calibration([...fit,{...fit[0],y:0},pending,row,{...row,ticker:"s",a:.45,b:.35,y:0}],cut);
 near(res.audit.fit[2].x,(.1+9*.6)/20);
 assert.equal(res.audit.fit[2].events,10);
 assert.equal(res.audit.events,1);
 near(res.audit.raw,.26);
 assert.equal(res.selected.at(-1)?.ticker,"q");
 assert.equal(calibration(fit.slice(1),cut).audit.fit[2].x,0);
});
test("panel preserves event identities, binary prices and assigned signals",()=>{
 const m={...row,expected:t+100,kind:"",value:"",rules:""};
 const ps=["q","s"].map(ticker=>({d:cut,at:t,m:{...m,ticker},signal:{}}));
 const q={b:row.b,a:row.a,t};
 const rows=panelRows(ps,new Map([["q",q],["s",q]]));
 assert.equal(rows.length,2);
 assert.equal(selectOne(rows,r=>r.event).length,1);
 assert.equal(contrast([row,{...row,x:.04,y:0}]).delta,-1);
});
test("race excludes payments not yet available and observations outside a day",()=>{
 const past=Array.from({length:6},(_,i)=>({...row,at:t-(i+1)*3600,paid:t-10}));
 assert.equal(racing([...past.slice(1),{...past[0],paid:t},{...past[0],at:t-day-1},row]).length,0);
 near(racing([...past,row])[0].x,-.08);
});
test("UTC hedging window and New York boundaries including DST",()=>{
 const q={...row,b:.52,a:.58};
 assert.deepEqual(insurance([{...q,at:t+13*3600},{...q,at:t+20*3600},row]).map(r=>r.x),[.04,0]);
 assert.equal(session(sec("2026-01-05T14:30Z"))?.boundary,true);
 assert.equal(session(sec("2026-07-06T14:30Z"))?.boundary,false);
 assert.equal(session(sec("2026-07-05T14:30Z")),undefined);
 const open=sec("2026-07-06T19:00Z");
 assert.equal(protection([{...row,at:open+180,t:open+180,open,close:open+900}])[0].x,.04);
});
