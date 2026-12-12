import test from "node:test";
import {strict as assert} from "node:assert";
import {editions,rainPlans} from "./cli.js";
import {reset,rank,onePerDate} from "./reset.js";
import {sec,day} from "./math.js";
const m={ticker:"t",event:"KXRAINCHIM-26JAN",open:sec("2026-01-01"),expected:0,close:sec("2026-02-01"),paid:sec("2026-02-02"),kind:"greater",value:"",y:1,x:1,rules:""};
test("first complete CLI report normalizes trace and rejects intra-day and corrected copies",()=>{
 const text="\x01\n472 \nCDUS43 KLOT 220923\nCLIORD\nCLIMATE SUMMARY FOR JANUARY 21 2024...\nPRECIPITATION (IN)\n YESTERDAY T  0.5\n MONTH TO DATE 1.52  2.33\n";
 assert.equal(editions(text.replace("YESTERDAY","TODAY"),"CLIORD").length,0);
 assert.equal(editions(text.replace("220923","220923 CCA"),"CLIORD").length,0);
 assert.deepEqual(editions(text.replace("0923","1100").replace("1.52","1.96")+text,"CLIORD"),[{d:"2024-01-21",when:sec("2024-01-22T09:23Z"),wet:false,total:152}]);
});
test("one hundredth revision reserve and deadline are strict",()=>{
 const reports=[2019,2020,2021,2022,2023,2026].flatMap(y=>[21,31].map(i=>({d:y+"-01-"+i,when:sec(y+"-01-"+i)+day,total:i===21?80:101,wet:false})));
 assert.equal(rainPlans(reports,[m]).plans[0].signal.p,1/7);
 reports[10].when+=19*3600;
 assert(!rainPlans(reports,[m]).plans.length);
});
test("state shares require 20 published outcomes and one economic choice per day",()=>{
 const labels=["Large decrease","Small decrease","No change","Small increase","Large increase"];
 const rows=Array.from({length:20},(_,i)=>[23,24].flatMap(j=>labels.map((label,k)=>({...m,label,event:"STATE"+i+"-26NOV"+j,ticker:"STATE"+i+"-26NOV"+j+"-"+k,y:Number(k===3),paid:sec("2026-11-"+j)+11*3600,close:sec("2026-11-"+j)+10*3600}))));
 assert.equal(rank(rows[0][0]),-2);
 assert.equal(rank({...rows[0][0],label:"Minimal change"}),0);
 assert(!reset(rows.slice(1).flat()).plans.length);
 const {plans,cells}=reset(rows.flat());
 assert.deepEqual(cells[0],{cell:0,n:20,hits:0});
 assert.equal(plans[0].signal.p,1/22);
 const late=rows.flat().map(r=>r.event.endsWith("24")?{...r,paid:sec("2026-11-25")}:r);
 assert.equal(reset(late).training,0);
 assert.equal(plans.length,20);assert.equal(plans[0].signal.med,1);
 const q=new Map(plans.map(p=>[p.m.ticker,{b:.4,a:.5,t:p.at}]));
 q.set(plans[1].m.ticker,{b:.8,a:.85,t:plans[1].at});
 assert.deepEqual(onePerDate(plans,q),[plans[1]]);
});
