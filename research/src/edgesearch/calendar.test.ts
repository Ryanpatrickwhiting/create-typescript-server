import {test} from "node:test";
import assert from "node:assert/strict";
import {day,sec,type Market} from "./math.js";
import {dated,strictShare,millPlans,topic,mentionPlans,auctions,auctionPlan} from "./calendar.js";
import {stress,ranges,volFactor} from "./term.js";
import {coupled,bound} from "./hourly.js";

const approx=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8);
const d="2026-10-22",t=sec(d)+18*3600;
const m:Market={ticker:"KX10YRRATEH-22OCT2615-T469",event:"KX10YRRATEH-22OCT2615",kind:"greater",x:4.69,
 open:t,close:t+3540,expected:t+3600,paid:t+7200,y:1,rules:"",value:"4.8"};
test("front variance equals constant variance on a flat curve and fits without future days",()=>{
 approx(volFactor(20,20),.2/Math.sqrt(252));
 assert.ok(volFactor(21,20)>volFactor(21,21));
 const fit=stress([{d:"2024-12-27",v:[20,20,100]},{d:"2024-12-30",v:[21,21,101]},{d:"2025-01-02",v:[70,70,200]}]);
 assert.equal(fit.training,1);approx(fit.scale,Math.log(1.01)/volFactor(20,20));
 assert.equal(fit.set.get("2025-01-02")!.S,101);
 assert.equal(fit.set.get("2025-01-02")!.stamp,"2024-12-30");
 const close=sec("2025-01-02T21:00Z");
 const a={...m,open:close-22000,close,kind:"between",x:100,cap:102};
 const plans=ranges([{...a,x:110,cap:112},{...a,x:102,cap:100},a],fit);
 assert.equal(plans.length,1);assert.equal(plans[0].at,close-21600);
 assert.equal(plans[0].m.x,100);assert.ok(Number(plans[0].signal.p)>.6);
});
test("auction eligibility and dated announcement, amount times original maturity, settlement lag",()=>{
 const a={security_type:"Note",floating_rate:"No",inflation_index_security:"No",original_security_term:"10-Year",offering_amt:"50000000000",announcemt_date:"2026-10-20",auction_date:d};
 const s=auctions([a,{...a,floating_rate:"Yes"},{...a,announcemt_date:d},{...a,inflation_index_security:"Yes"}]);
 assert.equal(s.get(d),500);
 const prev={...m,event:"KX10YRRATEH-22OCT2614",close:t-60,paid:t+599};
 const p=auctionPlan([m,prev],d,500,0)!;
 assert.equal(p.at,t+600);approx(p.signal.x,-.05);
 assert.equal(auctionPlan([m,{...prev,paid:t+601}],d,500,0),undefined);
});
test("gas changes use integer mills and exclude ties on strict thresholds",()=>{
 approx(strictShare([-1,0,1],3490,3490.0000000001),2/5);
 assert.equal(dated("AAAGASD-23SEP18-US"),"2023-09-18");
 assert.equal(dated("KXAAAGASD-invalid"),"");
 const at=sec("2026-06-30T20:00Z");
 const target={...m,event:"KXAAAGASD-26JUL01",open:at-600,close:at+600,x:3.49};
 const lag={...m,event:"KXAAAGASD-26JUN30",paid:at-1,value:"3.490"};
 const prev={...lag,event:"KXAAAGASD-26JUN29",paid:at-day,value:"3.491"};
 assert.equal(millPlans([target,lag,prev]).plans[0].signal.cell,"weekday-1");
 assert.equal(millPlans([target,{...lag,paid:at+1},prev]).plans.length,0);
});
test("one word per event, comparable binary history only and same-context shrinkage",()=>{
 assert.notEqual(topic("Fox News interview"),topic("campaign remarks"));
 assert.equal(topic("Press conference"),topic("conference"));
 const title="campaign",label="Word",at=sec(d)+54000;
 const a={...m,title,label,open:at-300,event:"KXTRUMPMENTION-26OCT22"};
 const prior=[1,2,3,4,5].map(i=>({...a,event:"KXTRUMPMENTION-26OCT0"+i,open:at-5*day,close:at-day,paid:at-1,title:i<=2?title:"interview",y:i===1?1:0}));
 const rows=mentionPlans([...prior,{...a,label:"word",ticker:"a"},a,{...prior[0],paid:at+1}]);
 assert.equal(rows.length,1);assert.equal(rows[0].signal.same,2);approx(Number(rows[0].signal.p),2/7);
});
test("strict integer comparison, smoothed miss probability, positive-part bound",()=>{
 const h={...m,event:"KXTEMPNYCHS-26OCT2214",x:67.99,close:t+3600};
 const a={...m,event:"KXHIGHNY-26OCT22",x:67,y:0};
 assert.equal(coupled([h],[{...a,x:68}]).pairs.length,0);
 const p=coupled([h],[a]);
 assert.equal(p.pairs.length,1);assert.equal(p.misses,1);approx(p.rate,2/3);
 approx(bound({b:.7,a:.8,t},{b:.4,a:.5,t},.1),.2);
 assert.equal(bound({b:.4,a:.5,t},{b:.7,a:.8,t},.1),0);
});
