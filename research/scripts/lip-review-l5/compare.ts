import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { eligible, portfolio, snapshot, dayMs, type Row } from "./selection.ts";

type Levels = [string,string][];
interface Book {ticker:string; orderbook_fp:{yes_dollars: Levels; no_dollars: Levels}}
interface Market {ticker:string; status:string; price_level_structure:string; volume_24h_fp:string;
  yes_sub_title:string; floor_strike?:number}
interface Program {market_ticker:string; incentive_type:string; period_reward:number; target_size_fp:string;
  discount_factor_bps:number; start_date:string; end_date:string; max_reward_per_account?:number}
const live: {bookTime:string; markets: Market[]; programs: Program[]; books: Book[];
  event:{event_ticker:string;mutually_exclusive:boolean}} = JSON.parse(readFileSync(new URL("./live.json", import.meta.url), "utf8"));
const now = Date.parse(live.bookTime);
const units = 250;
const sum = (xs:number[]) => xs.reduce((s,x) => s+x,0);
const close = (x:number,y:number) => assert.ok(Math.abs(x-y)<1e-8, `${x} vs ${y}`);
const marketByTicker = new Map(live.markets.map(m=>[m.ticker,m]));
const bookByTicker = new Map(live.books.map(b=>[b.ticker,b.orderbook_fp]));
const value = (r:Row) => r.perDay * (r.shareYes+r.shareNo)/2;
const cash = (yes:number,no:number) => units*(yes+no)/100;
for (const r of eligible) {
  close(value(r),r.rewardDay);
  close(cash(r.refYes,r.refNo),r.collateral);
  close(value(r)/r.collateral,r.yieldDay);
}

// Price in cents; volume in hundredths. Keep the entire level that crosses target.
function side(levels:Levels, target:number, factor:number, ownPrice?:number) {
  const byPrice = new Map<number,number>();
  for (const [dollars,amount] of levels) {
    const p = Math.round(Number(dollars)*100);
    close(p,100*Number(dollars));
    byPrice.set(p,(byPrice.get(p)??0)+Math.round(Number(amount)*100));
  }
  if (ownPrice !== undefined) byPrice.set(ownPrice,(byPrice.get(ownPrice)??0)+units*100);
  const prices = [...byPrice.keys()].sort((a,b)=>b-a);
  const included = [];
  let qty = 0;
  let reference: number|undefined;
  let atOrAbove = 0;
  for (const p of prices) {
    qty += byPrice.get(p)!;
    included.push(p);
    if (reference === undefined && qty*5>=target*100) {
      reference=p;
      atOrAbove=qty/100;
    }
    if (qty>=target*100) break;
  }
  const counts = qty>=target*100;
  const weight = (p:number) => factor ** Math.max(0,reference!-p);
  const raw = counts ? sum(included.map(p=>byPrice.get(p)!/100*weight(p))) : 0;
  const share = raw>0 && ownPrice!==undefined && included.includes(ownPrice) ? units*weight(ownPrice)/raw : 0;
  return {reference, atOrAbove, raw, share, counts, best:prices[0]};
}
function credited(amount:number) {return amount>=1? Math.floor(amount*100)/100:0}
const detail = portfolio.map(r=>{
  const b = bookByTicker.get(r.ticker)!;
  const m = marketByTicker.get(r.ticker)!;
  const ps = live.programs.filter(p=>p.market_ticker===r.ticker && p.incentive_type==="liquidity" &&
    Date.parse(p.start_date)<=now && now<Date.parse(p.end_date));
  assert.equal(ps.length,1,r.ticker);
  const p = ps[0];
  assert.equal(p.max_reward_per_account,undefined);
  assert.equal(m.price_level_structure,"linear_cent");
  const target = Number(p.target_size_fp);
  const discount = p.discount_factor_bps/10_000;
  const end = Date.parse(p.end_date);
  const start = Date.parse(p.start_date);
  const days = (end-start)/dayMs;
  const perDay = p.period_reward/10_000/days;
  close(perDay,r.perDay);
  const yes = side(b.yes_dollars,target,discount);
  const no = side(b.no_dollars,target,discount);
  assert.ok(yes.reference!==undefined && no.reference!==undefined,r.ticker);
  assert.ok(yes.reference+no.reference<100);
  const y = side(b.yes_dollars,target,discount,yes.reference);
  const n = side(b.no_dollars,target,discount,no.reference);
  assert.equal(y.reference,yes.reference);
  assert.equal(n.reference,no.reference);
  const rate = (y:ReturnType<typeof side>,n:ReturnType<typeof side>) =>
    m.status==="active" && y.counts && n.counts ? perDay*(y.share+n.share)/2 : 0;
  const liveReward = rate(y,n);
  const liveCash = cash(yes.reference,no.reference);
  // A stale price crossing the other side cannot newly rest there; its score is zero.
  const crossesYes = r.refYes+no.best>=100;
  const crossesNo = r.refNo+yes.best>=100;
  const oldY = side(b.yes_dollars,target,discount,crossesYes?undefined:r.refYes);
  const oldN = side(b.no_dollars,target,discount,crossesNo?undefined:r.refNo);
  return {ticker:r.ticker,event:r.event,series:r.series,poolDay:perDay,periodDays:days,start:p.start_date,end:p.end_date,
    oldYes:r.refYes,oldNo:r.refNo,newYes:yes.reference,newNo:no.reference,oldYesShare:r.shareYes,oldNoShare:r.shareNo,
    liveYesShare:y.share,liveNoShare:n.share,yesAtOrAbove:yes.atOrAbove,noAtOrAbove:no.atOrAbove,
    thin:Math.min(yes.atOrAbove,no.atOrAbove),thinByRaw:yes.raw<no.raw?yes.atOrAbove:no.atOrAbove,
    countsBefore:yes.counts&&no.counts,oldCash:r.collateral,liveCash,oldReward:value(r),liveReward,
    originalPricesLiveDay:rate(oldY,oldN),crossesYes,crossesNo,oldYield:r.yieldDay,liveYield:liveReward/liveCash,
    nowVol24:Number(m.volume_24h_fp),oldFullCredit:credited(days*value(r)),liveFullCredit:credited(days*liveReward),
    oldRemainingCredit:credited((end-Date.parse(snapshot.takenAt))/dayMs*value(r)),
    liveRemainingCredit:credited((end-now)/dayMs*liveReward)};
});
function distribution(xs:number[]) {
  const sorted=xs.toSorted((a,b)=>a-b);
  const quant=(p:number)=>{
    const i=p*(sorted.length-1), f=i-Math.floor(i);
    return sorted[Math.floor(i)]*(1-f)+sorted[Math.ceil(i)]*f;
  };
  return [0,.25,.5,.75,1].map(quant);
}
const first20 = eligible.slice(0,20).map(r=>detail.find(d=>d.ticker===r.ticker)!);
function compare(ds:typeof detail) {
  const total=(fn:(d:typeof detail[number])=>number)=>sum(ds.map(fn));
  return {oldReward:total(d=>d.oldReward),liveReward:total(d=>d.liveReward),oldCash:total(d=>d.oldCash),
    liveCash:total(d=>d.liveCash),unchangedPricesRate:total(d=>d.originalPricesLiveDay),
    lowerYield:ds.filter(d=>d.liveYield<d.oldYield).length,lowerReward:ds.filter(d=>d.liveReward<d.oldReward).length,
    nonzeroVolume:ds.filter(d=>d.nowVol24>0).length,crosses:ds.filter(d=>d.crossesYes||d.crossesNo).length,
    countsBefore:ds.filter(d=>d.countsBefore).length,thin:distribution(ds.map(d=>d.thin)),
    thinByRaw:distribution(ds.map(d=>d.thinByRaw)),thinBelow250:ds.filter(d=>d.thin<250).length,
    fullPeriodDays:distribution(ds.map(d=>d.periodDays)),belowFullOld:ds.filter(d=>!d.oldFullCredit).map(d=>d.ticker),
    belowFullLive:ds.filter(d=>!d.liveFullCredit).map(d=>d.ticker),belowRemainingOld:ds.filter(d=>!d.oldRemainingCredit).length,
    belowRemainingLive:ds.filter(d=>!d.liveRemainingCredit).length,liveRemainingCredit:total(d=>d.liveRemainingCredit),
    liveAgeHours:distribution(ds.map(d=>(Date.parse(snapshot.takenAt)-Date.parse(d.start))/3.6e6))};
}

// One initial 250-lot per side. For each settlement vector fill only the losing bid.
// Deadlines and threshold markets are monotone. Consider each compatible cut.
function eventStress(rs:Row[]) {
  const loss=(yesWins:(r:Row,i:number)=>boolean)=>sum(rs.map((r,i)=>units*(yesWins(r,i)?r.refNo:r.refYes)/100));
  if (rs.length===1) return Math.max(loss(()=>true),loss(()=>false));
  if (rs[0].event===live.event.event_ticker && live.event.mutually_exclusive)
    return Math.max(loss(()=>false),...rs.map((winner)=>loss(r=>r===winner)));
  const ordered = rs.map(r=>{
    const m=marketByTicker.get(r.ticker)!;
    if (m.yes_sub_title.startsWith("Before ")) return -Date.parse(m.yes_sub_title.slice(7));
    assert.ok(m.floor_strike!==undefined,r.ticker);
    return m.floor_strike;
  });
  assert.ok(ordered.every(Number.isFinite));
  return Math.max(loss(()=>false),...ordered.map(cut=>loss((_r,i)=>ordered[i]<=cut)));
}
function groups(key:"event"|"series") {
  const buckets=Object.groupBy(portfolio,r=>r[key]);
  return Object.entries(buckets).map(([name,rows])=>{
    const rs=rows!;
    return {name,n:rs.length,cash:sum(rs.map(r=>r.collateral)),reward:sum(rs.map(value)),
      stress:key==="event"?eventStress(rs):undefined};
  }).sort((a,b)=>b.n-a.n||b.cash-a.cash);
}
const events=groups("event"), series=groups("series");
const summary={snapshot:snapshot.takenAt,live:live.bookTime,all:{n:eligible.length,reward:sum(eligible.map(value)),
  collateral:sum(eligible.map(r=>cash(r.refYes,r.refNo)))},portfolio:compare(detail),top20:compare(first20),
  events,series,independentMax:sum(portfolio.map(r=>units*Math.max(r.refNo,r.refYes)/100)),
  maxMarket:Math.max(...portfolio.map(r=>units*Math.max(r.refNo,r.refYes)/100)),eventConsistentMax:sum(events.map(e=>e.stress!)),
  travis:detail[0]};
if (process.argv.includes("--save")) {
  writeFileSync(new URL("./computed.json",import.meta.url),JSON.stringify({summary,detail},null,2),{flag:"wx"});
}
console.log(JSON.stringify({...summary,events:events.slice(0,5),seriesCount:series.length,eventCount:events.length,series:undefined},null,2));
