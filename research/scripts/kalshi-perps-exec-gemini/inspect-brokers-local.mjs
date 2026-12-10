import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './http.mjs';

function htmlToText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<(h[1-6]|p|div|li|tr|br|hr|section|article)[^>]*>/gi, '\n')
    .replace(/<(td|th)[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const part3 = path.join(DATA_DIR, 'part3');

// 1. NinjaTrader pricing + margin details for 1OZ and MGC
for (const fname of ['nt-pricing.html', 'nt-margin-1oz.html', 'nt-margin-mgc.html']) {
  const txt = htmlToText(fs.readFileSync(path.join(part3, fname), 'utf8'));
  fs.writeFileSync(path.join(DATA_DIR, 'part3-txt', fname.replace('.html', '.txt')), txt, 'utf8');
  console.log(`\n=== ${fname} (${txt.length} ch) ===`);
  const lines = txt.split('\n').filter((l) => /0\.09|0\.29|0\.39|Free|Monthly|Lifetime|1OZ|MGC|Margin|Maintenance|Initial|Intraday|Day|NFA|Exchange|Interest/i.test(l));
  console.log(lines.slice(0, 25).join('\n'));
}

// 2. Saved tastytrade commissions & fees from promos-gemini
const ttSaved = 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\tastytrade-commissions-fees-708cf59a.html';
const ttTxt = htmlToText(fs.readFileSync(ttSaved, 'utf8'));
const ttLines = ttTxt.split('\n').filter((l) => /Micro|Nano|Futures|0\.75|1\.00|1OZ|MGC|interest|sweep|margin/i.test(l));
console.log(`\n=== tastytrade-commissions-fees-708cf59a (${ttTxt.length} ch) ===`);
console.log(ttLines.slice(0, 30).join('\n'));

// 3. Saved Webull pricing & cash management
const wbPrice = 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\webull-pricing-046864ed.html';
const wbTxt = htmlToText(fs.readFileSync(wbPrice, 'utf8'));
const wbLines = wbTxt.split('\n').filter((l) => /Futures|Micro|0\.25|0\.70|MGC|1OZ|COMEX|interest|margin/i.test(l));
console.log(`\n=== webull-pricing (${wbTxt.length} ch) ===`);
console.log(wbLines.slice(0, 25).join('\n'));
