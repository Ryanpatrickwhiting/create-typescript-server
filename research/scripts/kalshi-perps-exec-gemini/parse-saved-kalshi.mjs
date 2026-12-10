import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir } from './http.mjs';

function htmlToText(html) {
  // Try Intercom / Next.js __NEXT_DATA__ first for clean article body if present
  let out = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '\n')
    .replace(/<(h[1-6]|p|div|li|tr|br|hr|section|article|header|footer|blockquote)[^>]*>/gi, '\n')
    .replace(/<(td|th)[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return out;
}

const files = [
  ['kalshi-perps-collection', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\perps-collection.html'],
  ['kalshi-how-margin-works', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\15357594-how-margin-works.html'],
  ['kalshi-perps-fees-explained', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\16071417-perps-fees-explained.html'],
  ['kalshi-perps-promos', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\16071412-perps-promotions-bonuses-credits.html'],
  ['kalshi-how-funding-works', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\how-funding-works.html'],
  ['kalshi-perps-margin-account', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\perps-margin-account.html'],
  ['kalshi-apy-on-kalshi', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\kalshi-apy-on-kalshi-248d7fb6.html'],
  ['kalshi-promos-bonuses-saved', 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\kalshi-promos-bonuses-bcdf25cb.html'],
];

const outDir = path.join(DATA_DIR, 'extracted-text');
ensureDir(outDir);

// Check saved fee-schedule-463d26de.pdf header
const savedPdfPath = 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\kalshi-fee-schedule-463d26de.pdf';
const savedPdfBuf = fs.readFileSync(savedPdfPath);
console.log('saved fee-schedule-463d26de.pdf magic:', JSON.stringify(savedPdfBuf.subarray(0, 120).toString('utf8')));

for (const [name, filePath] of files) {
  const html = fs.readFileSync(filePath, 'utf8');
  const txt = htmlToText(html);
  fs.writeFileSync(path.join(outDir, `${name}.txt`), txt, 'utf8');
  console.log(`${name}: ${txt.length} chars`);

  if (name === 'kalshi-perps-collection') {
    const links = new Set();
    for (const m of html.matchAll(/https:\/\/help\.kalshi\.com\/en\/(?:articles|collections)\/[a-zA-Z0-9_-]+/g)) {
      links.add(m[0]);
    }
    for (const m of html.matchAll(/href="(\/en\/(?:articles|collections)\/[a-zA-Z0-9_-]+)"/g)) {
      links.add(`https://help.kalshi.com${m[1]}`);
    }
    console.log('Links in perps-collection.html:', [...links].sort());
  }
}
