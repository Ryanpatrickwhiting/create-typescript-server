// Exploratory summaries only. Run offline, against the original request IDs.
import { readFileSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { displayedCost } from "../../src/firstprinciples/depth.js";

const base = "C:/Users/Ryanp/Projects/research-ideas-data/first-principles";
const file = (name: string) => readFileSync(join(base,name),"utf8");
const json = (name: string) => JSON.parse(file(name));
const lines = (name: string) => file(name).trim().split(/\r?\n/).map(x=>JSON.parse(x));
const requests = lines("requests.jsonl");
const starts = requests.filter(x => x.start);
const end = requests.filter(x => x.end);
const gaps = starts.flatMap((r,i) => {
  const last = starts.slice(0,i).findLast(x=>x.host===r.host);
  return last ? [r.start-last.start] : [];
});
console.log("requests / completed, shortest host interval, minimum GiB, bytes",
  starts.length,end.length,Math.min(...gaps),Math.min(...starts.map(x=>x.free))/2**30,
  readdirSync(base).reduce((s,f)=>s+statSync(join(base,f)).size,0));
if (process.argv.includes("--sources")) {
  for (const r of end) console.log(r.id,r.name,r.utc,r.status??r.code,r.url);
}
const ids = [107,128,129,130,131,132,133];
for (const [name, spec] of [["BTC","spec87"],["ETH","spec82"],["Kalshi ETH","kalmkt"]]) {
  const k = name.startsWith("Kalshi");
  const {price_increment,contract_size,symbol} = k ? {} : json(spec);
  const totalBp = [];
  for (const id of k ? [177] : ids) {
    const book = k ? json("kal1").orderbooks[0].orderbook :
      lines("book-"+id+".jsonl").find(x => x.row.type==="book" && x.row.symbol===symbol).row;
    const levels = (side: string): [number,number][] => book[side].map(([p,q]:[number,number])=>
      [Number(p)*(k ? 1 : price_increment*contract_size), Number(q)]);
    const asks = levels("asks"), bids = levels("bids");
    const mid = (Math.min(...asks.map(l=>l[0]))+Math.max(...bids.map(l=>l[0])))/2;
    const qty = Math.floor(10_000/mid);
    const a = displayedCost(asks,"asks",qty), b = displayedCost(bids,"bids",qty);
    if (a===null || b===null) throw Error("insufficient displayed depth");
    const width = 1e4*(a-b)/(qty*mid), fee = k ? 24 : 2*.001/mid*1e4;
    totalBp.push(width+fee);
    console.log(name,id,"units, dollars/unit, width bp, round trip fee bp",qty,mid,width,fee);
  }
  totalBp.sort((a,b)=>a-b);
  console.log("width plus fees bp (min, median, max)",totalBp[0],totalBp[(totalBp.length-1)/2],totalBp.at(-1));
}
for (const n of ["btrates","btethrates"]) {
  const r = json(n).data;
  console.log(n,r.length,r.at(-1).interval_end,new Set(r.map((x:any)=>x.funding_rate)));
}
const hits = ["sech1","sech2"].flatMap(n=>json(n).hits.hits.map((x:any)=>x._source));
console.log("SEC exhibits and filings",hits.length,new Set(hits.map(r=>r.adsh)).size);
for(const f of ["SC TO-I","SC TO-I/A"]) {
  const r = hits.filter(x=>x.form===f);
  console.log(f,r.length,new Set(r.map(x=>x.adsh)).size,new Set(r.map(x=>x.ciks.join())).size);
}
const day = (n:string,d:string) => {
  const c=json(n).chart.result[0];
  const i = c.timestamp.findIndex((t:number)=>new Date(t*1000).toISOString().slice(0,10)===d);
  const open = c.indicators.quote[0].open[i];
  if (i<0 || !open) throw Error(n+" "+d);
  return Math.round(open*100)/100;
};
const rate=json("nyfed").refRates[0].percentRate/100;
for (const [name,d,price] of [["priceyext","2026-03-10",5.75],["mpr","2026-12-02",4.30]] as const) {
  const open=day(name,d), gross=99*(price-open), drag=99*open*rate*21/365;
  console.log(name,d,open,gross,drag,"less 2c and 21 days",gross-1.98-drag,"less time",gross-1.98-drag-12.5);
}
const entry=day("mdtprice","2026-10-01");
for (const d of ["2026-10-15","2026-10-16","2026-10-22"]) {
  const mm=day("yprices",d);
  console.log("MDT",entry,d,mm,"gross for 99 incl fractional mark",99*(mm*4.5939-entry));
}
const notices=json("bidraw");
const days=notices.map((r:any)=>(Date.parse(r.due_date.slice(0,10))-Date.parse(r.start_date.slice(0,10)))/86400000).sort((a:number,b:number)=>a-b);
console.log("Nov NYC",days.length,"median lead",(days[23]+days[24])/2,"unique PIN",
  new Set(notices.map((x:any)=>x.pin).filter(Boolean)).size,"missing",notices.filter((x:any)=>!x.pin).length,
  "construction",notices.filter((x:any)=>x.category_description.startsWith("Construction")).length);
for(const [name,bonus,days] of [["Chase",400,105],["Wells",325,120]] as const) {
  const cost=1500*rate*days/365;
  console.log(name,"cash drag, less time, taxed sensitivity",cost,bonus-25-cost,bonus*.75-25-cost);
}
console.log("one bill",json("bondapi")[0].highPrice,100-json("bondapi")[0].highPrice);
