// Inspect saved HTML links & fetch CFTC IndustryFilings index, ForecastEx S3 listing,
// Gemini fee/legal docs, OG.com / Nadex / CME / IEM market pages, and broker routing pages.
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const lastByHost = new Map();

async function get(name, url, saveAs) {
  const host = new URL(url).host;
  const prev = lastByHost.get(host) ?? 0;
  const wait = 1100 - (Date.now() - prev);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastByHost.set(host, Date.now());
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(18000),
      headers: { 'User-Agent': UA, Accept: '*/*' },
    });
    const text = await res.text();
    console.log(`[${res.status}] ${name} (${Buffer.byteLength(text)} B) -> ${res.url}`);
    if (saveAs && res.ok) await fs.writeFile(path.join(OUT_DIR, saveAs), text, 'utf8');
    return { status: res.status, ok: res.ok, url: res.url, text };
  } catch (e) {
    console.log(`[ERR] ${name}: ${e.message}`);
    return { status: 0, ok: false, error: e.message, text: '' };
  }
}

// 1. Inspect saved HTMLs for embedded links / JSON / PDFs
for (const fname of ['fx-fcms.html', 'fx-regulatory.html', 'fx-how.html', 'rothera-notices.html', 'rothera-legal.html', 'dkex-reg.html', 'iem-main.html']) {
  const html = await fs.readFile(path.join(OUT_DIR, fname), 'utf8');
  const hrefs = [...html.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]);
  const interesting = [...new Set(hrefs)].filter((h) => /pdf|fee|rule|fcm|broker|ibkr|robinhood|quote|graph|market|price|api|s3|aws|cftc|product|contract/i.test(h));
  console.log(`\n--- ${fname} interesting links (${interesting.length}) ---`);
  console.log(interesting.slice(0, 20).join('\n'));
}

// 2. Fetch CFTC IndustryFilings index & ForecastEx S3 listing & IEM quotes/graphs & OG.com
const cftcIdx = await get('cftc-filings-idx', 'https://www.cftc.gov/IndustryOversight/IndustryFilings/index.htm', 'cftc-filings-idx.html');
if (cftcIdx.ok) {
  const links = [...new Set([...cftcIdx.text.matchAll(/href="([^"]*IndustryFilings[^"]*)"/gi)].map((m) => m[1]))];
  console.log('\nCFTC IndustryFilings links:', links);
}

const fxS3 = await get('fx-s3-list', 'https://forecastex-public-data.s3.amazonaws.com/?list-type=2&max-keys=40', 'fx-s3-list.xml');
if (fxS3.ok) {
  const keys = [...fxS3.text.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
  console.log('\nForecastEx S3 sample keys:', keys.slice(0, 25));
}

// Check Gemini Titan regulatory / fee / terms pages
await get('gemini-pm-page', 'https://www.gemini.com/predictions', 'gemini-pm-page.html');
await get('gemini-titan-reg', 'https://www.gemini.com/titan', 'gemini-titan.html');
await get('gemini-fees', 'https://www.gemini.com/fees/predictions-fee-schedule', 'gemini-fees.html');
await get('gemini-support-pm', 'https://support.gemini.com/hc/en-us/sections/32578283428379', 'gemini-support.html');

// Check OG.com & Crypto.com / Nadex
const og = await get('og-home', 'https://og.com/', 'og-home.html');
if (og.ok) {
  const apiRefs = [...new Set([...og.text.matchAll(/https?:\/\/[a-zA-Z0-9._-]+(?:og\.com|crypto\.com|cdna)[a-zA-Z0-9._\-/?=&]*/g)].map((m) => m[0]))];
  console.log('\nOG.com URLs:', apiRefs.slice(0, 25));
}

// Check IEM graphs/prices
const iemHtml = await fs.readFile(path.join(OUT_DIR, 'iem-main.html'), 'utf8');
const iemLinks = [...new Set([...iemHtml.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]))];
console.log('\nIEM all links:', iemLinks);
for (const l of iemLinks.filter((x) => /price|quote|market|prospectus|faq|trader/i.test(x)).slice(0, 5)) {
  const full = l.startsWith('http') ? l : new URL(l, 'https://iem.uiowa.edu/iem/').href;
  await get('iem-' + l.replace(/\W+/g, '_').slice(0, 20), full, 'iem-' + l.replace(/\W+/g, '_').slice(0, 20) + '.html');
}

// Check PredictIt Help / FAQ / Zendesk
await get('predictit-faq', 'https://predictit.freshdesk.com/support/solutions', 'predictit-freshdesk.html');
await get('predictit-zendesk', 'https://predictit.zendesk.com/hc/en-us', 'predictit-zendesk.html');
