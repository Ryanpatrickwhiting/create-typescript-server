import {list,book,fred} from "./r2-market.js";
import {stress,ranges,termCut} from "../../src/edgesearch/term.js";
import {progress} from "./r2-public.js";
if(process.argv.includes("--collect")||process.argv.includes("--stage")){
 const id="E010";
 const data=stress(await fred(id,"VIXCLS,VXVCLS,SP500"));
 const plans=ranges(await list(id,"KXINX","2022-04-28"),data);
 progress(id+" "+data.training+" calibration days, "+plans.length+" plans");
 const quotes=await book(id,plans);
 if(!process.argv.includes("--stage")){
  const {finish}=await import("./r2-score.js");
  finish(id,termCut,plans,quotes,{training:data.training,scale:data.scale});
 }
}else (await import("./r2-score.js")).replay("E010");
