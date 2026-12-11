import {list,book} from "./r2-market.js";
import {run} from "./r2-score.js";
import {triples,interpolate} from "../../src/edgesearch/ladder.js";
const id="E041";
await run(id,"2026-11-10",async()=>{
 const sets=triples(await list(id,"KX10YRRATEH","2026-10-09"));
 const quotes=await book(id,sets.flat(),1,300);
 return {plans:interpolate(sets,quotes),quotes,audit:{triples:sets.length}};
});
