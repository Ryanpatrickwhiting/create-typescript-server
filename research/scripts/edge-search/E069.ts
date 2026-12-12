import {start,score} from "./r5-score.js";
import {cut,words} from "./r5-words.js";
import {calibration,panelRows} from "../../src/edgesearch/calibration.js";
const id="E069";
if(start(id)){
 const {plans,quotes,audit}=await words();
 const res=calibration(panelRows(plans,quotes),cut);
 score(id,cut,res.selected,{...audit,quotes:quotes.size,calibration:res.audit},res.panel);
}
