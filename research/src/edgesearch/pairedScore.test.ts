import {strict as assert} from "node:assert";
import test from "node:test";
import {paired} from "./pairedScore.js";
import {sec} from "./math.js";
import {information} from "./information.js";

test("paired score clusters repeated observations and clips probability",()=>{
 const cut="2026-01-01";
 const obs=(date:string,y:number)=>({
  date,y,x:.2,b:.89,a:.91,t:sec(date),at:sec(date),open:sec(date)-5,paid:sec(date)+10,
  close:sec(date)+5,signal:{},ticker:"A",event:"E"
 });
 const fit={...obs("2025-12-31",1),b:.49,a:.51};
 const a=obs(cut,1),b=obs("2026-01-02",0);
 const rows=[fit,a,a,b,b];
 assert.equal(information(rows,cut).weight,1);
 // Gains +.01 and -.19 on separate dates. Four rows still supply two dates.
 assert.equal(paired(rows,cut).dates,2);
 assert(Math.abs(paired(rows,cut).se-.1)<1e-10);
 assert(Math.abs(paired([fit,a,b],cut).se-information([fit,a,b],cut).gain.se)<1e-10);
 assert(Number.isNaN(paired([fit,a,a],cut).se));
});
