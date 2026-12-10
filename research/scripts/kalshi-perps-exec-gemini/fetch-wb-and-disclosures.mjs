import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, logProgress, pacedFetch, USER_AGENT } from './http.mjs';

const d = path.join(DATA_DIR, 'part3');

const nt1 = fs.readFileSync(path.join(d, 'nt-disc-1.html'), 'utf8');
const ntPdfs = [...new Set([...nt1.matchAll(/href="([^"]*\.pdf[^"]*)"/gi)].map((m) => m[1]))];
console.log('NT disc PDFs:', ntPdfs);

const wbf = fs.readFileSync('C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\webull-fcm-disclosures-853ed933.html', 'utf8');
const wbPdfs = [...new Set([...wbf.matchAll(/https?:\/\/[^"'\s<>]*\.pdf/gi)].map((m) => m[0]))];
console.log('WB FCM PDFs:', wbPdfs);

const REDIRECTS = [
  ['wb-comm-1', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFEqNqkWMLFf9JzqPskZ7d_eku-39HXljvF68jEd0sgWyRzdqnooBikAgH2wl66CVmGM2prJpxoZ1vtioP500MoDhz4nSHPR8sQhqCd9g1OWtNRk-pKtH5Un0T5Tw=='],
  ['wb-comm-3', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGJRlLiIwT2JZgkMLJC-vI-38j1aW94poLT38taQLQx-Ve4OLORrSfgS9EiRTdFV7Mp3NQ3-0xaiePIBcu7dqyj7-f3u-XTcSXioMSXwcLOHumZByDoehhbpUEKmkf9nsAga70Ni9c3UA=='],
];

async function main() {
  logProgress('fetch-wb-comm', 'started');
  const resolved = {};
  for (const [name, url] of REDIRECTS) {
    await new Promise((r) => setTimeout(r, 1350));
    const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
    const loc = res.headers.get('location');
    resolved[name] = loc;
    console.log(`RESOLVE ${name}: ${res.status} -> ${loc}`);
  }
  const targets = [
    ...Object.entries(resolved).filter(([, u]) => Boolean(u)),
    ['wb-futures-faqs', 'https://www.webull.com/help/faq/10881-Futures-FAQs'],
  ];
  for (const [name, url] of targets) {
    const res = await pacedFetch(url);
    fs.writeFileSync(path.join(d, `${name}.html`), res.text, 'utf8');
    console.log(`FETCH ${name}: ${res.status} (${res.text.length}ch) <- ${url}`);
    // Print commission/interest matches
    const txt = res.text.replace(/<script[\s\S]*?<\/script>/gi, '\n').replace(/<style[\s\S]*?<\/style>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const m of txt.matchAll(/.{0,100}(?:0\.25|0\.70|0\.09|1\.25|Micro|1OZ|MGC|commission|interest|Cash Management|APY|sweep).{0,140}/gi)) {
      if (/0\.25|0\.70|1\.25|commission|interest|APY|sweep/i.test(m[0])) {
        console.log(`  [${name}]`, m[0].trim());
      }
    }
  }
  logProgress('fetch-wb-comm', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
