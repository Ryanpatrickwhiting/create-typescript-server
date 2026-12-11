import test from "node:test";
import assert from "node:assert/strict";
import {sec,day,date,type Market} from "./math.js";
import {creator,viewRate,viewPlans,viewBets} from "./views.js";
import {margin,normal,schedule,spreads,nba,hockey,nhl} from "./sports.js";
import {passengers,projection,tsaPlans,tsaProbability} from "./tsa.js";

const start=sec("2026-10-19");
const base:Market={ticker:"KXYTVIEWSW-YOU26OCT25-9.0M",event:"KXYTVIEWSW-YOU26OCT25",kind:"greater",x:9e6,
 open:start,close:start+8*day,expected:start+10*day,paid:start+9*day,y:0,
 rules:"If NBA YoungBoy has above 9M Global daily views on YouTube at any point during October 19, 2026 - October 25, 2026, then the market resolves to Yes.",value:""};
test("only definite comparisons count, ignoring unsettled weeks and using the last eight",()=>{
 assert.equal(creator(base),"nbayoungboy");
 const future={...base,paid:base.paid+day};
 const state=viewRate([[base],[{...base,x:1e7}],[{...base,y:1}],[future]],base.x,base.paid);
 assert.deepEqual(state,{wins:1,losses:1,ambiguous:1,p:.5});
 assert.equal(viewRate(Array(10).fill([base]),9e6,base.paid).losses,8);
 assert.throws(()=>viewRate([[base,{...base,y:1}]],9e6,base.paid));
});
test("choose one priced threshold per creator and observe Saturday cutoff",()=>{
 const past=["26SEP27","26OCT04","26OCT11"].map(w=>({...base,event:"KXYTVIEWSW-YOU"+w,paid:start-1,close:start-2}));
 const {jobs}=viewPlans([...past,base,{...base,ticker:"second",x:10e6}]);
 assert.equal(jobs.length,2);
 const q={b:.6,a:.65,t:sec("2026-10-24T18:00Z")};
 assert.equal(jobs[0].at,q.t);
 const b=viewBets(jobs,new Map([[base.ticker,q],["second",{...q,b:.63}]]));
 assert.equal(b.length,1);
 assert.equal(b[0].ticker,"second");
 assert.equal(b[0].side,"NO");
});
test("margin converts a win probability into a smaller probability of covering",()=>{
 assert.ok(Math.abs(normal(0)-.5)<1e-6);
 assert.ok(Math.abs(margin(.5,12)-.158655254)<1e-6);
 assert.ok(Math.abs(margin(.841344746,12)-.5)<1e-6);
 assert.throws(()=>margin(1,1));
});
function game(series:string,tag:string,away:string,home:string,tip:number){
 const event=series+"-"+tag+away+home;
 return [away,home].map((team,i)=>({...base,event,ticker:event+"-"+team,kind:"structured",x:NaN,
  open:tip-day,close:tip+9000,expected:tip+10800,paid:tip+9800,y:i}));
}
test("locate actual home ticker even for overlapping codes, enforce pregame gap and agreed line",()=>{
 const tip=sec("2026-10-29T02:30Z");
 const games=game("KXNBAGAME","26OCT28","LAL","LAC",tip);
 const event="KXNBASPREAD-26OCT28LALLAC";
 const lines=["LAL5","LAC5","LAC4"].map(s=>({...games[1],event,ticker:event+"-"+s,kind:"greater",x:+s[3]-.5}));
 const pairs=spreads(games,lines);
 const {game:g,line}=pairs[0];
 assert.equal(line.m.ticker,event+"-LAC5");
 assert.equal(g.at,tip-5400);
 assert.equal(line.at-g.at,900);
 const result=nba(pairs,new Map([[g.m.ticker,{t:g.at,a:.51,b:.49}],[line.m.ticker,{t:line.at,a:.25,b:.2}]]));
 assert.equal(result.matched,1);
 assert.equal(result.bets[0].side,"YES");
 assert.equal(schedule(game("KXNHLGAME","26OCT28","LA","FLA",tip))[0].home,"FLA");
});
test("hockey excludes teams that also played yesterday, late or unsettled prior results",()=>{
 const t=sec("2026-10-29T02:00Z");
 const prev=game("KXNHLGAME","26OCT27","TOR","VAN",t-day);
 const now=game("KXNHLGAME","26OCT28","TOR","SEA",t);
 const rested=hockey([...prev,...now]).at(-1)!;
 assert.equal(rested.signal.eligible,true);
 assert.equal(hockey([...prev.map(x=>({...x,paid:t})),...now]).at(-1)!.signal.eligible,false);
 const other=game("KXNHLGAME","26OCT27","SEA","BOS",t-day);
 assert.equal(hockey([...prev,...other,...now]).at(-1)!.signal.eligible,false);
 assert.equal(hockey(game("KXNHLGAME","26OCT28","TOR","SEA",t-8*3600)).length,0);
 const r=nhl([rested],new Map([[rested.m.ticker,{t:rested.at,a:.58,b:.55}]]));
 assert.equal(r.bets.length,1);
 assert.equal(r.gate,false);
});
test("TSA counts are calendar indexed, weekend observations cannot affect projection",()=>{
 const page="<td>12/31/2024</td><td>2,172,902</td>";
 assert.equal(passengers([page]).get(sec("2024-12-31")),2172902);
 assert.throws(()=>passengers([page,page]));
 const end=sec("2024-09-29"),v=new Map<number,number>();
 for(let i=3;i<=34;i++)v.set(end-i*day,100);
 const pre=projection(end,v)!;
 assert.equal(pre.partial,400);
 assert.equal(pre.project,100);
 v.set(end-2*day,1e6);
 assert.equal(projection(end,v)?.project,100);
 const m={...base,event:"TSAW-24SEP29",x:105,value:"107",open:end-6*day,close:end+day,paid:end+2*day};
 const {plans,errors}=tsaPlans([m],v);
 assert.equal(plans[0].at,sec("2024-09-27T20:00Z"));
 assert.deepEqual(errors,[7]);
 assert.equal(tsaProbability([0,5,10],105,100),2/5);
 v.delete(end-34*day);
 assert.equal(projection(end,v),undefined);
 assert.equal(date(end),"2024-09-29");
});
