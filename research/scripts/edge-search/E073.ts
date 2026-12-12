import {start,score} from "./r5-score.js";
import {loadRows} from "./r2-score.js";
import {racing} from "../../src/edgesearch/calibration.js";
import type {Observation} from "../../src/edgesearch/information.js";
const id="E073";
if(start(id)){
 const source=loadRows<Observation>("E068","-signals.ndjson");
 score(id,"2026-10-10",racing(source),{source:"E068",total:source.length});
}
