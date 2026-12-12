import {run} from "./r2-score.js";
import {list} from "./r2-market.js";
import {climate} from "./r4-cli.js";
import {panel} from "./r4-panel.js";
import {cities,rainPlans} from "../../src/edgesearch/cli.js";
import type {Plan} from "../../src/edgesearch/math.js";
const id="E053",cut="2026-01-01";
await run(id,cut,async()=>{
 const plans:Plan[]=[],stations=[];
 for(const [city,st] of Object.entries(cities)){
  const pil="CLI"+st;
  const all=await list(id,"KXRAIN"+city+"M","2021-01-01");
  const ms=all.filter(m=>m.rules.includes(pil));
  const a=await climate(pil);
  const result=rainPlans(a,ms);
  plans.push(...result.plans);
  stations.push({city,pil,all:all.length,matched:ms.length,climate:a.length,training:result.training,plans:result.plans.length});
 }
 return panel(id,plans,cut,{stations});
});
