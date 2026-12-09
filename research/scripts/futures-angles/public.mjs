// Single request gate shared by all feasibility probes. No automatic redirects or retries.
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const directory = 'C:/Users/Ryanp/Projects/research-ideas-data/futures-angles';
const ledger = path.join(directory, 'http.ndjson');
const lock = path.join(directory, 'request.lock');
const progress = 'C:/Users/Ryanp/Projects/create-typescript-server/.holding/futures-angles-progress.log';
const minBytes = 10n * 1024n ** 3n;
export function step(message) {
  fs.appendFileSync(progress, new Date().toTimeString().slice(0, 8) + ' ' + message + '\n');
}
function disk() {
  const s = fs.statfsSync('C:/', { bigint: true });
  const free = s.bavail * s.bsize;
  step('disk check ' + (Number(free) / 2 ** 30).toFixed(3) + ' GiB');
  if (free < minBytes) {
    fs.writeFileSync(path.join(directory, 'halt'), 'low disk', {flag:'a'});
    throw Error('Disk floor');
  }
}
export async function get(label, input) {
  if (!/^[\w.-]+$/.test(label) || ['http.ndjson','request.lock','halt'].includes(label)) throw Error('Bad evidence label');
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Public HTTPS only');
  let fd;
  while (fd === undefined) {
    try { fd = fs.openSync(lock, 'wx'); }
    catch (e) { if (e.code !== 'EEXIST') throw e; await sleep(320); }
  }
  try {
    if (fs.existsSync(path.join(directory, 'halt'))) throw Error('Run stopped');
    const history = fs.existsSync(ledger) ? fs.readFileSync(ledger,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
    const destination = path.join(directory,label);
    if (fs.existsSync(destination)) throw Error('Evidence label exists: ' + label);
    const id = history.length + 1;
    if (id > 1500) throw Error('Run cap');
    const size = fs.readdirSync(directory,{withFileTypes:true}).filter(x=>x.isFile()).reduce((s,x)=>s+fs.statSync(path.join(directory,x.name)).size,0);
    const allowed = Math.min(9_000_000, 96_000_000 - size);
    if (allowed < 60_000) throw Error('Evidence size limit');
    const prior = history.findLast(x=>new URL(x.url).hostname===url.hostname);
    if (prior) await sleep(Math.max(0,prior.end+(prior.status===429?6100:1150)-Date.now()));
    const row = {id,label,url:url.href,start:Date.now()};
    try {
      const response = await fetch(url,{method:'GET',headers:{'User-Agent':'research-readonly/1.0'},redirect:'manual',signal:AbortSignal.timeout(22000)});
      row.status=response.status;
      row.type=response.headers.get('content-type');
      row.location=response.headers.get('location');
      row.date=response.headers.get('date');
      row.cacheAge=response.headers.get('age');
      let length=0;
      const chunks=[];
      for await (const chunk of response.body) {
        length += chunk.length;
        if(length>allowed) throw Error('Response exceeded evidence cap');
        chunks.push(chunk);
      }
      fs.writeFileSync(destination,Buffer.concat(chunks),{flag:'wx'});
      row.bytes=length;
    } catch(error) { row.error = String(error.cause || error); }
    finally {
      row.end=Date.now();
      fs.appendFileSync(ledger,JSON.stringify(row)+'\n');
      if (id%100===0) disk();
      if (row.status===429) await sleep(6100);
    }
    return row;
  } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
if (process.argv[1] && path.resolve(process.argv[1])===path.resolve(import.meta.filename)) {
  console.log(JSON.stringify(await get(process.argv[2],process.argv[3])));
}
