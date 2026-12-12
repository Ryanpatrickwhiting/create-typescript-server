import {strict as assert} from "node:assert";
import test from "node:test";
import {word,count,article,statement,peers,contentSignal,contrast,compare,schedule} from "./documents.js";
import {sec,day} from "./math.js";

test("single labels, count whole words including plural and only count outside scripts",()=>{
 assert.equal(word("Robot / Robo"),"");assert.equal(word("10 times"),"");
 assert.equal(count("Chair air AIRs stair","air"),2);assert.equal(count("Supply\n Chain","Supply chain"),1);
 assert.equal(contentSignal(0),-.02);assert(contentSignal(2)>.02);
});
test("publisher clock rounds forward and checks the agenda date",()=>{
 const block='<article class="node node--nir-news--full"><script>ghost</script>conference call at 8:00 AM U.S. Eastern Time</article>';
 const r=article('"datePublished": "2025-03-21T05:31:43-0400"'+block);
 assert.equal(r.t,sec("2025-03-21T09:32Z"));assert.equal(r.call,sec("2025-03-21T12:00Z"));
 assert(!r.body.includes("ghost"));assert.throws(()=>article(block));
 const fed="For release at 2:00 p.m. EST Share voting for For media inquiries more";
 const agenda="2:30 p.m. FOMC Press Conference 12";
 assert.equal(statement(fed,"2026-01-11",agenda),undefined);
 assert.equal(statement(fed,"2026-01-12",agenda)?.t,sec("2026-01-12T19:00Z"));
});
test("one contrast per call, no silent zero for missing term groups",()=>{
 assert.equal(contrast([{n:1,delta:.2}]),undefined);
 const base={event:"one",n:0,mids:[.3,.4,null,null,null],y:1};
 const res=compare([base,{...base,n:1,mids:[.3,.6,null,null,null]}]);
 assert(Math.abs(res[0].diff.mean-.2)<1e-9);
 assert.equal(res[1].diff.n,0);assert(Math.abs(res[0].slope.mean-.2/Math.log(2))<1e-8);
});
test("peer decision sees only latest paid label per other firm and uses subtitle",()=>{
 const at=sec("2026-05-02T12:00Z");
 const m={ticker:"A",series:"A",event:"A",kind:"",rules:"",value:"",open:at-day,paid:at+3*day,close:at+2*day,expected:0,y:1,x:0,subtitle:"On May 4, 2026",label:"Supply chain"};
 const other=(s:string,lag:number,y:number)=>({...m,event:s,ticker:s,series:s,y,paid:at-lag,close:at-lag,open:at-80*day});
 const rows=[m,other("B",30,1),other("B",60,0),other("C",1,1),other("D",0,1),other("E",61*day,1),{...other("A",300,1),event:"prior"}];
 assert.equal(peers(rows).length,0);
 const r=peers([...rows,other("F",20,0)]);
 assert.equal(r.length,1);assert.equal(r[0].at,at);assert.equal(r[0].signal.p,.6);
 assert(Number.isNaN(schedule("Next earnings call")));
});
