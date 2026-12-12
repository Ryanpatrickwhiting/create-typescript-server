import {start,score} from "./r5-score.js";
import {loadRows} from "./r2-score.js";
import {insurance} from "../../src/edgesearch/calibration.js";
import type {Observation} from "../../src/edgesearch/information.js";
const id="E074";
if(start(id)){
 const source=loadRows<Observation>("E047","-signals.ndjson");
 score(id,"2026-10-01",insurance(source),{source:"E047",total:source.length});
}
