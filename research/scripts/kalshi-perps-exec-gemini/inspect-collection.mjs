import fs from 'node:fs';

const col = fs.readFileSync('C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\perps-collection.html', 'utf8');
const m = col.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
if (m) {
  const d = JSON.parse(m[1]);
  const colData = d?.props?.pageProps?.collection;
  const articles = colData?.articles ?? [];
  console.log('Perps collection articles:', articles.length);
  for (const a of articles) {
    console.log(`- ${a.id} | ${a.title} | ${a.url}`);
  }
  const sections = colData?.sections ?? [];
  for (const s of sections) {
    console.log('Section:', s.name, s.articles?.length);
    for (const a of s.articles ?? []) {
      console.log(`  - ${a.id} | ${a.title} | ${a.url}`);
    }
  }
}

const fees = fs.readFileSync('C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps\\docs\\16071417-perps-fees-explained.html', 'utf8');
const fm = fees.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
if (fm) {
  const fd = JSON.parse(fm[1]);
  const body = JSON.stringify(fd?.props?.pageProps?.articleContent ?? {});
  const urls = [...new Set([...body.matchAll(/https?:\/\/[^"\\]+/g)].map((x) => x[0]))];
  console.log('Links in Perps Fees Explained:', urls);
}

const apy = fs.readFileSync('C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\kalshi-apy-on-kalshi-248d7fb6.html', 'utf8');
const am = apy.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
if (am) {
  const ad = JSON.parse(am[1]);
  const art = ad?.props?.pageProps?.articleContent ?? {};
  console.log('APY article meta:', {
    id: art.id,
    title: art.title,
    updatedAt: art.updatedAt,
    createdAt: art.createdAt,
    updated_at: art.updated_at,
  });
  console.log('APY keys:', Object.keys(art));
}

const fakePdf = fs.readFileSync('C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini\\pages\\kalshi-fee-schedule-463d26de.pdf', 'utf8');
const titleMatch = fakePdf.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
console.log('Saved kalshi-fee-schedule-463d26de.pdf HTML title:', titleMatch?.[1]);
console.log('Saved kalshi-fee-schedule-463d26de.pdf text preview:', fakePdf.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400));
