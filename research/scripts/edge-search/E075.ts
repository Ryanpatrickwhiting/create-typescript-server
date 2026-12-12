import {start,score} from "./r5-score.js";
import {list,book} from "./r2-market.js";
import {hash,progress} from "./r2-public.js";
import {date} from "../../src/edgesearch/math.js";
import {session,protection} from "../../src/edgesearch/calibration.js";
import {observe} from "../../src/edgesearch/information.js";
const id="E075";
if(start(id)){
 const ms=await list(id,"KXINX15M","2021-01-01");
 const valid=ms.filter(m=>m.close-m.open===900&&session(m.open)&&date(m.open)<="2026-12-10");
 const old=valid.filter(m=>m.old).sort((a,b)=>hash(a.ticker).localeCompare(hash(b.ticker)));
 const plans=[...old.slice(0,250),...valid.filter(m=>!m.old)].map(m=>({m,d:date(m.open),at:m.open+180,signal:{x:0}}));
 progress(id+" all "+ms.length+" regular "+valid.length+" archive "+old.length+" sampled "+plans.length);
 if(!plans.length)throw Error("verify hours");
 const q=await book(id,plans,1,60);
 const a=observe(plans,q);
 score(id,"2026-11-10",protection(a),{series:ms.length,regular:valid.length,archive:old.length,plans:plans.length,quotes:q.size,binary:a.length});
}
