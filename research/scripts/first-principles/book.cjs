// One bounded, public subscription to the Bitnomial book channel. Requires ws.
// Run with no concurrent downloader. No reconnect, redirects, cookies or account data.
const fs = require("node:fs");
const path = require("node:path");
const WS = require("ws");
const base = 'C:/Users/Ryanp/Projects/research-ideas-data/first-principles';
const log = path.join(base, "requests.jsonl");
const progress = path.resolve(__dirname, "../../../.holding/codex-first-principles-progress.log");
const host = "bitnomial.com";
const url = "wss://bitnomial.com/exchange/ws";
const prior = fs.readFileSync(log,"utf8").trim().split(/\r?\n/).map(s=>JSON.parse(s));
const id = prior.filter(x=>x.start).length+1;
const name = "book-"+id+".jsonl";
const file = path.join(base,name);
const mark = row=>fs.appendFileSync(log,JSON.stringify({id,name,host,url,...row})+"\n");
const last = prior.filter(x=>x.host===host).at(-1);
if (id>3000 || (last && Date.now()/1000-(last.end??last.start)<1.6)) throw Error("wait or stop");
const disk = fs.statfsSync(base);
const free = disk.bavail*disk.bsize;
if(free<10*2**30 || fs.readdirSync(base).reduce((n,p)=>n+fs.statSync(path.join(base,p)).size,0)>260e6) throw Error("storage");
const symbols = ["PBTCURZ50","PETHULZ50"];
if (process.argv.includes("--spot")) symbols.push("XBTUSD","ETHUSD","BTCUSD");
const request = {type:"subscribe",product_codes:[],channels:[{name:"book",product_codes:symbols}]};
mark({start:Date.now()/1000,free,request});
const socket = new WS(url,{headers:{"User-Agent":"research-readonly/1.0"},followRedirects:false,handshakeTimeout:8000,maxPayload:2e6});
let bytes = 0, error = null, books = new Set();
const timer = setTimeout(()=>socket.terminate(),12000);
socket.on("error",e=>{error=e.message;});
socket.on("open",()=>socket.send(JSON.stringify(request)));
socket.on("message",b=>{
  if(bytes+b.length+120>5e6) return socket.terminate();
  const row=JSON.parse(b.toString());
  if(row.type==="book") books.add(row.symbol);
  const out=JSON.stringify({utc:new Date().toISOString(),row})+"\n";
  bytes+=Buffer.byteLength(out);
  fs.appendFileSync(file,out);
  if(books.size===symbols.length) socket.close();
});
socket.on("close",code=>{
  clearTimeout(timer);
  const result = {end:Date.now()/1000,utc:new Date().toISOString(),code,error,books:[...books],bytes};
  mark(result);
  console.log(id,result);
  fs.appendFileSync(progress,new Date().toTimeString().slice(0,8)+" public book probe "+code+" HTTP "+id+"\n");
});
