import {groups,mid} from "./math.js";
import {information,type Observation} from "./information.js";

// Cluster paired Brier differences by calendar date, keeping equal quote weights.
export function paired(rows:Observation[],cut:string){
 const {weight,gain}=information(rows,cut);
 const byDate=groups(rows.filter(r=>r.date>=cut),r=>r.date);
 const sw=[...byDate.values()].map(xs=>xs.reduce((s,r)=>{
  const yhat=Math.min(1,Math.max(0,mid(r)+weight*r.x));
  return s+(r.y-mid(r))**2-(r.y-yhat)**2-gain.mean;
 },0));
 const se=sw.length>1?Math.sqrt(sw.reduce((s,d)=>s+d*d,0)*sw.length/(sw.length-1))/gain.n:NaN;
 return {dates:byDate.size,se};
}
