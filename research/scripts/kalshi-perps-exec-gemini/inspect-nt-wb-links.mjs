import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './http.mjs';

const d = path.join(DATA_DIR, 'part3');

// 1. NinjaTrader CFTC 1.55 disclosure PDF interest clauses
const nt2 = fs.readFileSync(path.join(d, 'nt-disc-2.txt'), 'utf8');
console.log('=== NinjaTrader CFTC 1.55 (2026-05-06) interest mentions ===');
for (const m of nt2.matchAll(/.{0,180}(?:interest|1\.25|retain).{0,220}/gi)) {
  const s = m[0].replace(/\s+/g, ' ').trim();
  if (/interest|retain/i.test(s)) console.log(' ', s);
}

// 2. Webull futures commission link in wb-fut-5.html
const wb5 = fs.readFileSync(path.join(d, 'wb-fut-5.html'), 'utf8');
const wbLinks = [...new Set([...wb5.matchAll(/href="([^"]*(?:fee|comm|pric|margin|futures|help|disclos)[^"]*)"/gi)].map((m) => m[1]))];
console.log('\n=== Webull futures links ===');
for (const l of wbLinks) console.log(' ', l);
