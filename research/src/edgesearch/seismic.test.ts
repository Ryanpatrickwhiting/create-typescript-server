import test from "node:test";
import assert from "node:assert/strict";
import {start,vintage,maxima,hazard,catalog,quakeClock} from "./seismic.js";
test("day-month-year ticker, full UTC window and early settlement exclusion",()=>{
 const m={event:"KXBIGGESTQUAKE-07DEC26",kind:"greater_or_equal",x:5.6,open:0,close:2e9,expected:0,paid:0,value:"",ticker:"",y:0,
  rules:"USGS worldwide 12:00:00 AM through 11:59:59 PM UTC is 5.6 or higher"};
 const c=quakeClock(m)!;
 assert.equal(c.d,"2026-12-07");assert.equal(c.at%86400,43200);assert(c.inclusive);
 assert.equal(quakeClock({...m,close:c.at}),undefined);
 assert.throws(()=>quakeClock({...m,kind:"greater"}));
});
test("UTC noon included, exclusive end, late revision excluded, empty days count",()=>{
 const noon=start+12*3600;
 const series=maxima([{time:noon-1,mag:7,updated:noon},{time:noon,mag:5.7,updated:noon},
  {time:noon+3600,mag:6,updated:noon+86400},{time:noon+8,mag:7.1,updated:vintage}],1);
 assert.equal(series.eligible,1);
 assert.equal(series.cells.length,3653);
 assert.equal(series.cells[0],5.7);
 const q={b:.1,a:.12,t:noon};
 assert.equal(hazard(series.cells,5.7,true,q).p,2/3655);
 assert.equal(hazard(series.cells,5.7,false,q).p,1/3655);
 assert.equal(hazard(series.cells,5.7,true,q).x,0);
 assert.throws(()=>hazard(series.cells,4.4,false,q));
 assert.throws(()=>maxima([],13));
});
test("catalogue parser checks location of publication and magnitude fields",()=>{
 assert.throws(()=>catalog("time,mag"));
 const q=catalog("time,latitude,longitude,depth,mag,magType,nst,gap,dmin,rms,net,id,updated,place\n2015-01-01T00:00:00Z,,,,4.5,,,,,,,,2015-01-01T02:00:00Z,\"x, y\"");
 assert.deepEqual(q,[{time:start,mag:4.5,updated:start+7200}]);
});
