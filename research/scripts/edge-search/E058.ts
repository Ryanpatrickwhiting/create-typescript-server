import {words,issuers,type Word} from "./r4-earn.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {peers,schedule} from "../../src/edgesearch/documents.js";
import {progress} from "./r2-public.js";
const id="E058";
await run(id,"2026-07-01",async()=>{
 const rows:Word[]=[];
 for(const s of issuers())rows.push(...await words(s));
 const plans=peers(rows);
 const audit={terms:rows.length,events:new Set(rows.map(r=>r.event)).size,dated:new Set(rows.filter(r=>Number.isFinite(schedule(r.subtitle))).map(r=>r.event)).size};
 progress(id+" plans "+plans.length+" calls "+audit.events);
 return {plans,quotes:await book(id,plans,60,3600),audit};
});
