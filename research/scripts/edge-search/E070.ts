import {start,score} from "./r5-score.js";
import {cached,k,progress,hash} from "./r2-public.js";
import {book,type M} from "./r2-market.js";
import {groups,sec,openAt,type Plan} from "../../src/edgesearch/math.js";
import {gameCombo,combinePrices} from "../../src/edgesearch/demand.js";
import {dated} from "../../src/edgesearch/calendar.js";
import {observe} from "../../src/edgesearch/information.js";
import {save,lines} from "./r2-score.js";

const id="E070",cut="2026-07-01";
type Candidate={m:M;a:string;b:string;game:string;d:string;at:number};
function read(m:any,old:boolean):M{
 return {ticker:m.ticker,event:m.event_ticker,old,open:sec(m.open_time),close:sec(m.close_time),paid:sec(m.settlement_ts),
  expected:sec(m.expected_expiration_time),kind:m.strike_type,x:m.floor_strike,cap:m.cap_strike,label:m.yes_sub_title,
  y:m.result==="yes"?1:m.result==="no"?0:-1,title:"",rules:"",value:""};
}
async function lookup(ticker:string){
 for(const prefix of ["","/historical"]){
  const u=prefix+"/markets/"+ticker;
  const m=await cached(id,u,async()=>{
   try{return read((await k(u)).market,!!prefix)}
   catch(e){if(/HTTP 404\b/.test(String(e)))return null;throw e}
  });
  if(m&&m.ticker===ticker)return m;
 }
}
if(start(id)){
 const candidates=new Map<string,Candidate>();
 const audit=[];
 for(const old of [false,true]){
  let cursor="";
  for(let i=0;i<(old?2:10);i++){
   const u=(old?"/historical/markets?":"/markets?status=settled&")+"series_ticker=KXMVENBASINGLEGAME&limit=1000"+
    (old?"":"&mve_filter=only")+(cursor?"&cursor="+encodeURIComponent(cursor):"");
   const data:{cursor:string;count?:number;paired?:number;matches:Candidate[];first?:string;last?:string;error?:string}=await cached(id,u,async()=>{
    let j;
    try{j=await k(u)}
    catch(e){if(old&&/HTTP 400\b/.test(String(e)))return {error:"unsupported archive",matches:[],cursor:""};throw e}
    const matches:Candidate[]=[];
    let paired=0;
    for(const m of j.markets){
     if(!m.ticker.startsWith("KXMVENBASINGLEGAME-"))throw Error("series mismatch");
     const pair=gameCombo(m.mve_selected_legs??[]);
     if(!pair||Number(m.allowed_leg_misses??0)!==0||m.mve_collection_ticker!=="KXMVENBASINGLEGAME-"+pair.game)continue;
     paired++;
     const d=dated("S-"+pair.game),at=sec(d)+22*3600;
     const market=read(m,old);
     if(d&&d<="2026-12-10"&&openAt(market,at))matches.push({...pair,d,at,m:market});
    }
    return {matches,cursor:j.cursor,count:j.markets.length,paired,first:j.markets[0]?.open_time,last:j.markets.at(-1)?.open_time};
   });
   const {matches,cursor:next,...covered}=data;
   audit.push({old,...covered,open:matches.length,more:!!next});
   for(const c of matches)candidates.set(c.m.ticker,c);
   cursor=next;
   if(!cursor)break;
  }
 }
 const events=[...groups([...candidates.values()],r=>r.game)].sort(([a],[b])=>hash(a).localeCompare(hash(b)));
 const trios:Plan[][]=[],left=[100,100];
 progress(id+" home and over open "+candidates.size+" games "+events.length);
 for(const [,cs] of events){
  const side=Number(cs[0].d>=cut);
  if(left[side]<=0)continue;
  for(const c of cs.sort((a,b)=>a.m.open-b.m.open||a.m.ticker.localeCompare(b.m.ticker))){
   const {at,d}=c;
   const a=await lookup(c.a),b=await lookup(c.b);
   if(!a||!b||![a,b].every(m=>openAt(m,at)&&m.expected>=at+4*3600))continue;
   left[side]--;
   trios.push([c.m,a,b].map(m=>({m,at,d,signal:{game:c.game}})));
   break;
  }
 }
 const q=await book(id,trios.flat(),60,3600);
 const {plans,...fit}=combinePrices(trios,q,cut);
 save(id,"-coverage.ndjson",lines(trios.map(ps=>ps.map(p=>({ticker:p.m.ticker,at:p.at,open:p.m.open,expected:p.m.expected,quote:q.get(p.m.ticker)})))));
 score(id,cut,observe(plans,q),{pages:audit,open:candidates.size,games:events.length,sets:trios.length,
  combos:trios.filter(ps=>q.has(ps[0].m.ticker)).length,quotes:q.size,...fit});
}
