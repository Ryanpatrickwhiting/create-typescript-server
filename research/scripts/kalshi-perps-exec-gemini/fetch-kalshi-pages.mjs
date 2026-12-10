import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch } from './http.mjs';

const col = fs.readFileSync('C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\perps-collection.html', 'utf8');
const urls = [...new Set([...col.matchAll(/https:\/\/help\.kalshi\.com\/en\/articles\/[0-9]+-[a-z0-9-]+/g)].map((m) => m[0]))];
// Filter to those actually inside the collection's main list (from __NEXT_DATA__)
const m = col.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
const colArticles = [];
if (m) {
  const d = JSON.parse(m[1]);
  const s = JSON.stringify(d.props?.pageProps ?? {});
  // Inspect collection structure
  const walk = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      for (const item of obj) walk(item);
      return;
    }
    if (typeof obj.url === 'string' && obj.url.includes('/en/articles/') && typeof obj.title === 'string') {
      colArticles.push({ id: obj.id, title: obj.title, url: obj.url });
    }
    for (const v of Object.values(obj)) walk(v);
  };
  walk(d.props?.pageProps?.collection);
}

// Also inspect APY lastUpdatedDate
const apy = fs.readFileSync('C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\kalshi-apy-on-kalshi-248d7fb6.html', 'utf8');
const am = apy.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
if (am) {
  const ad = JSON.parse(am[1]);
  const art = ad?.props?.pageProps?.articleContent ?? {};
  console.log('APY lastUpdated:', art.lastUpdated, 'lastUpdatedDate:', art.lastUpdatedDate);
}

const uniqueArticles = new Map();
for (const a of colArticles) {
  uniqueArticles.set(a.url, a);
}
console.log('Found Perps collection articles:', uniqueArticles.size);
for (const a of uniqueArticles.values()) {
  console.log(`  - ${a.title} -> ${a.url}`);
}

const outDir = path.join(DATA_DIR, 'kalshi-pages');
ensureDir(outDir);

// Also fetch general Fees article, kalshi.com/fee-schedule, and kalshi.com/docs/kalshi-fee-schedule.pdf
const extraTargets = [
  { slug: '13823805-fees', url: 'https://help.kalshi.com/en/articles/13823805-fees' },
  { slug: 'kalshi-fee-schedule-page', url: 'https://kalshi.com/fee-schedule' },
  { slug: 'kalshi-fee-schedule-pdf', url: 'https://kalshi.com/docs/kalshi-fee-schedule.pdf' },
  { slug: 'kalshi-regulatory', url: 'https://kalshi.com/regulatory' },
];

// Articles from the perps collection that we want to fetch fresh
const targetUrls = [...uniqueArticles.values()].map((a) => ({
  slug: a.url.split('/').pop(),
  url: a.url,
}));

async function main() {
  logProgress('fetch-kalshi-pages', 'started');
  const allTargets = [...targetUrls, ...extraTargets];
  for (const t of allTargets) {
    const res = await pacedFetch(t.url);
    const ext = t.url.endsWith('.pdf') && res.contentType.includes('pdf') ? '.pdf' : '.html';
    const rawFile = path.join(outDir, `${t.slug}${ext}`);
    fs.writeFileSync(rawFile, res.text, 'utf8');

    let summary = `${res.status} ${res.contentType} (${res.text.length} chars)`;
    if (res.ok && res.text.includes('__NEXT_DATA__')) {
      const nm = res.text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (nm) {
        try {
          const nd = JSON.parse(nm[1]);
          const art = nd?.props?.pageProps?.articleContent;
          if (art?.markdown) {
            const md = `# ${art.title}\n\nURL: ${t.url}\nFetched UTC: ${res.timeUtc}\nLast Updated: ${art.lastUpdatedDate ?? art.lastUpdated ?? 'unknown'}\n\n${art.markdown}\n`;
            fs.writeFileSync(path.join(outDir, `${t.slug}.md`), md, 'utf8');
            summary += ` | md=${art.markdown.length}ch | updated=${art.lastUpdatedDate ?? art.lastUpdated}`;
          }
        } catch {}
      }
    } else if (res.text.includes('Vercel Security Checkpoint')) {
      summary += ' | BLOCKED: Vercel Security Checkpoint';
    }
    console.log(`${t.slug}: ${summary}`);
  }
  logProgress('fetch-kalshi-pages', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
