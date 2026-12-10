import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './http.mjs';

const rawDir = path.join(DATA_DIR, 'part3');
const txtDir = path.join(DATA_DIR, 'part3-txt');

// 1. CME clearing-fees PDF links
const cf = fs.readFileSync(path.join(rawDir, 'cme-clearing-fees.html'), 'utf8');
const pdfLinks = [...new Set([...cf.matchAll(/href="([^"]*\.pdf[^"]*)"/gi)].map((m) => m[1]))];
console.log('CME clearing-fees PDFs:', pdfLinks);

// 2. CME 1oz / mgc HTML scripts/meta
const ozHtml = fs.readFileSync(path.join(rawDir, 'cme-1oz-specs.html'), 'utf8');
console.log('CME 1oz meta/scripts:', [...ozHtml.matchAll(/(productId|CmeWS|api|code)[^"'<>]{0,80}/gi)].slice(0, 10).map((m) => m[0]));

// 3. NinjaTrader commissions & margins JSON/script links
const ntComm = fs.readFileSync(path.join(rawDir, 'nt-commissions.html'), 'utf8');
const ntCommJson = [...new Set([...ntComm.matchAll(/https?:\/\/[^"'\s<>]+\.(?:json|csv|pdf)|\/api\/[^"'\s<>]+|\/_next\/[^"'\s<>]+|commissions[^"'\s<>]{0,60}/gi)].map((m) => m[0]))];
console.log('NT comm URLs/hints:', ntCommJson.slice(0, 20));
console.log('NT comm has MGC?', ntComm.includes('MGC'), 'has 1OZ?', ntComm.includes('1OZ'));

const ntMarg = fs.readFileSync(path.join(rawDir, 'nt-margins.html'), 'utf8');
console.log('NT margins has MGC?', ntMarg.includes('MGC'), 'has 1OZ?', ntMarg.includes('1OZ'));
if (ntMarg.includes('MGC')) {
  const m = ntMarg.match(/.{0,250}MGC.{0,250}/g);
  console.log('NT margins MGC matches:', m?.slice(0, 3));
}
if (ntMarg.includes('1OZ')) {
  const m = ntMarg.match(/.{0,250}1OZ.{0,250}/g);
  console.log('NT margins 1OZ matches:', m?.slice(0, 3));
}

// 4. IBKR key excerpts
for (const fname of ['ibkr-comm-futures.txt', 'ibkr-micro-futures.txt', 'ibkr-margin-futures.txt', 'ibkr-interest-rates.txt', 'ibkr-interest-compare.txt']) {
  const txt = fs.readFileSync(path.join(txtDir, fname), 'utf8');
  const lines = txt.split('\n');
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    if (/\b(MGC|1OZ|1-Ounce|Micro Gold|COMEX|commodities segment|first USD 10,000|0\.25|0\.85)\b/i.test(lines[i])) {
      hits.push(`L${i + 1}: ${lines[i].slice(0, 160)}`);
    }
  }
  console.log(`\n=== ${fname} (${hits.length} hits) ===`);
  console.log(hits.slice(0, 15).join('\n'));
}
