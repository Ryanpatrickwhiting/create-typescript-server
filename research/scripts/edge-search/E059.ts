import {run,loadRows} from "./r2-score.js";
import {curve,spreadCut,reused} from "../../src/edgesearch/relative.js";
import type {Observation} from "../../src/edgesearch/information.js";
await run("E059",spreadCut,async()=>{
 const rows=loadRows<Observation>("E046","-signals.ndjson");
 const {plans,...audit}=curve(rows);
 return {plans,quotes:reused(rows,plans),audit};
});
