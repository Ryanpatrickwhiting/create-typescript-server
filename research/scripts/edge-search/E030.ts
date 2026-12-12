import {markets} from "./r3-data.js";
import {run} from "./r2-score.js";
import {book} from "./r2-market.js";
import {matches,priceDraws,hockeyCut} from "../../src/edgesearch/hockeyOdds.js";
const id="E030";
await run(id,hockeyCut,async()=>{
 const [period,ot,old,total]=await markets(id);
 const triples=matches(period,[...ot,...old],total);
 const quotes=await book(id,triples.flat(),60,3600);
 const {plans,...audit}=priceDraws(triples,quotes);
 return {plans,quotes,audit:{triples:triples.length,...audit}};
});
