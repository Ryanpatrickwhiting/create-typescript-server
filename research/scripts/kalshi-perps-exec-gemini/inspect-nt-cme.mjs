import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './http.mjs';

const rawDir = path.join(DATA_DIR, 'part3');

// 1. NinjaTrader commissions HTML: inspect where MGC and 1OZ appear
const ntComm = fs.readFileSync(path.join(rawDir, 'nt-commissions.html'), 'utf8');
for (const sym of ['MGC', '1OZ']) {
  const idx = ntComm.indexOf(sym);
  console.log(`\n=== NT COMM ${sym} (first idx ${idx}) ===`);
  let pos = 0;
  let count = 0;
  while ((pos = ntComm.indexOf(sym, pos)) !== -1 && count < 5) {
    console.log(ntComm.slice(Math.max(0, pos - 120), pos + 450));
    console.log('---');
    pos += sym.length;
    count++;
  }
}

// 2. CME clearing-fees links
const cf = fs.readFileSync(path.join(rawDir, 'cme-clearing-fees.html'), 'utf8');
const links = [...new Set([...cf.matchAll(/href="([^"]*(?:fee|nymex|comex|pdf)[^"]*)"/gi)].map((m) => m[1]))];
console.log('\n=== CME clearing-fees links ===');
for (const l of links) console.log(' ', l);

// 3. IBKR margin-futures links/ajax
const ibMarg = fs.readFileSync(path.join(rawDir, 'ibkr-margin-futures.html'), 'utf8');
const comexLinks = [...new Set([...ibMarg.matchAll(/([^"'\s<>]*(?:comex|nymex|margin|futures)[^"'\s<>]*\.(?:php|json|html|csv)[^"'\s<>]*)/gi)].map((m) => m[1]))];
console.log('\n=== IBKR margin links ===');
for (const l of comexLinks.slice(0, 25)) console.log(' ', l);

// 4. IBKR overnight position fees footnote in ibkr-comm-futures.txt
const ibCommTxt = fs.readFileSync(path.join(DATA_DIR, 'part3-txt', 'ibkr-comm-futures.txt'), 'utf8');
const ovIdx = ibCommTxt.indexOf('Overnight Position');
console.log('\n=== IBKR Overnight Position Fee excerpt ===');
for (const m of ibCommTxt.matchAll(/Overnight Position Fee[^\n]{0,300}/gi)) {
  console.log(m[0]);
}
