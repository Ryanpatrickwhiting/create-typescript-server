import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir } from './http.mjs';

const inDir = path.join(DATA_DIR, 'kalshi-pages');
const outDir = path.join(DATA_DIR, 'kalshi-pages-txt');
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

const files = fs.readdirSync(inDir).filter((f) => f.endsWith('.html'));
for (const f of files) {
  const html = fs.readFileSync(path.join(inDir, f), 'utf8');
  const nm = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  let header = '';
  let body = '';
  if (nm) {
    try {
      const nd = JSON.parse(nm[1]);
      const art = nd?.props?.pageProps?.articleContent;
      if (art) {
        header = `TITLE: ${art.title}\nLAST_UPDATED: ${art.lastUpdatedDate ?? art.lastUpdated ?? ''}\nDESC: ${art.description ?? ''}\n---\n`;
        if (art.markdown) {
          body = art.markdown;
        }
      }
    } catch {}
  }
  if (!body) {
    body = htmlToText(html);
  }
  const outName = f.replace(/\.html$/, '.txt');
  fs.writeFileSync(path.join(outDir, outName), header + body + '\n', 'utf8');
  console.log(`${outName}: ${(header + body).length} chars`);
}
