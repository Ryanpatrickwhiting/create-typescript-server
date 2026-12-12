import {get,progress} from "./r2-public.js";
// Diagnostic only. Inspect permissions before reading any permitted publication.
const [mode,...urls]=process.argv.slice(2).filter(s=>s!=="--sources");
const plain=(s:string)=>s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]*>/g," ").replace(/\s+/g," ");
for(const u of urls){
 const url="https://"+u+(mode==="robots"||mode==="short"?"/robots.txt":"");
 try{
  const s=await get(url);
  if(mode==="cli")console.log(s.length,s.slice(0,1350),s.slice(2800,3260));
  else if(mode==="help")console.log(u,s.length,plain(s).slice(2900,5700));
  else if(mode==="short")console.log(u,s.replace(/^#.*$/gm,"").split(/user-agent:/i).filter(g=>g.trim().startsWith("*")).join("").replace(/\s+/g," ").slice(0,500),s.length);
  else if(mode==="robots")console.log(u,s,s.length);
  else if(mode==="time")console.log(u,s.match(/.{0,30}(?:datePublished|article:published|pubdate|\d{4}-\d\d-\d\dT\d\d:|\d+:\d+ [ap]\.?m|terms-of-use|termsandconditions|terms-of-service|useragreement|globenewswire.com\/news-release).{0,85}/gi)?.slice(0,15),plain(s).match(/.{0,30}conference call.{0,130}/gi)?.slice(0,2));
  else if(mode==="urls")console.log(u,Array.from(new Set([...s.matchAll(/href="([^"]+)/gi)].map(m=>m[1]).filter(v=>/reports-.+202[56]|quarter.+financial-results|earns-.+202[56]|quarter.+2026|reports.+quarter/i.test(v)))).slice(0,16));
  else if(mode==="inspect")console.log(u,plain(s).match(/.{0,50}(?:For release at|Voting for|implementation note|2:30 p.m.|press conference begins|Media Inquiries|earnings conference call).{0,150}/gi)?.slice(0,8),s.match(/.{0,20}monetary\d{8}a.htm.{0,10}/gi)?.slice(0,18));
  else if(mode==="schema")console.log(u,s.match(/.{0,45}(?:datePublished|dateModified|articleBody|terms of use|website terms|Terms and Conditions|scrap|spider|robots|automated systems|user agreement|earnings release|release-body|news-body|article-body|<article|id="news|ndq-).{0,120}/gi)?.slice(0,18));
  else if(mode==="footer")console.log(u,plain(s).slice(-260),[...s.matchAll(/href=["']([^"']+)/gi)].map(m=>m[1]).slice(-15));
  else if(mode==="links") console.log(u,plain(s).slice(0,200),[...s.matchAll(/href=["']([^"']+)/gi)].map(m=>m[1]).filter(v=>/term|legal|condition|press.release|earnings|results|quarterly/i.test(v)).slice(-30));
  else console.log(u,plain(s).slice(0,150),plain(s).match(/.{0,140}(?:automat(?:ic|ed) (?!AI|clear)|robot\b|data min|scrap|non-?commercial|spider|crawl|systematic|extract|commercial use|commercial purpose).{0,180}/gi)?.slice(-6));
 }catch(e){console.log(u,String(e),(e as any).cause?.code)}
}
progress("source review "+mode+" "+urls.join(",").slice(0,220));
