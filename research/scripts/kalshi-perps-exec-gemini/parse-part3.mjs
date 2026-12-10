import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir } from './http.mjs';

const inDir = path.join(DATA_DIR, 'part3');
const outDir = path.join(DATA_DIR, 'part3-txt');
ensureDir(outDir);

function htmlToText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '\n')
    .replace(/<(h[1-6]|p|div|li|tr|br|hr|section|article|blockquote)[^>]*>/gi, '\n')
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
}

for (const f of fs.readdirSync(inDir).filter((x) => x.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(inDir, f), 'utf8');
  const txt = htmlToText(html);
  fs.writeFileSync(path.join(outDir, f.replace(/\.html$/, '.txt')), txt, 'utf8');
  // Check for productId or PDF links in CME files
  const extras = [];
  if (f.startsWith('cme-')) {
    const pid = html.match(/productId['":\s=]+(\d+)/i);
    if (pid) extras.push(`productId=${pid[1]}`);
    const pdfs = [...new Set([...html.matchAll(/https?:\/\/[^"'\s]*fee[^"'\s]*\.pdf/gi)].map((x) => x[0]))];
    if (pdfs.length) extras.push(`feePdfs=${pdfs.slice(0, 5).join(', ')}`);
  }
  console.log(`${f}: ${txt.length} ch ${extras.join(' | ')}`);
}
