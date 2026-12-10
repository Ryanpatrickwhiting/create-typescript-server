import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './http.mjs';

const d = path.join(DATA_DIR, 'part3');

// 1. Check Webull futures-margin-rates, faq, and trading-investing/futures
for (const fname of ['wb-fut-1.html', 'wb-fut-2.html', 'wb-fut-5.html']) {
  const html = fs.readFileSync(path.join(d, fname), 'utf8');
  console.log(`\n=== ${fname} (MGC=${html.includes('MGC')}, 1OZ=${html.includes('1OZ')}) ===`);
  for (const sym of ['1OZ', 'MGC']) {
    const idx = html.indexOf(sym);
    if (idx !== -1) {
      console.log(`  [${sym} raw]:`, html.slice(Math.max(0, idx - 100), idx + 350));
    }
  }
  const txt = html.replace(/<script[\s\S]*?<\/script>/gi, '\n').replace(/<style[\s\S]*?<\/style>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const m of txt.matchAll(/.{0,100}(?:commission|\$0\.25|\$0\.70|0\.25|Micro|1OZ|MGC|interest|Cash Management|intraday margin|initial margin|maintenance).{0,120}/gi)) {
    if (/commission|0\.25|0\.70|MGC|1OZ|interest|Cash Management/i.test(m[0])) {
      console.log('  TXT:', m[0].trim());
    }
  }
}

// 2. Check NinjaTrader risk-disclosure-clearing for interest
const ntRisk = fs.readFileSync(path.join(d, 'nt-disc-3.html'), 'utf8');
const ntRiskTxt = ntRisk.replace(/<script[\s\S]*?<\/script>/gi, '\n').replace(/<style[\s\S]*?<\/style>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
console.log('\n=== nt-disc-3 interest matches ===');
for (const m of ntRiskTxt.matchAll(/.{0,150}interest.{0,150}/gi)) {
  console.log(' ', m[0].trim());
}
