// Extract remaining primary routing/fee/eligibility facts and check CFTC Event product filings,
// Gemini Titan fee/rulebook links, OG.com API/economics, Fanatics, IBKR, Robinhood, IEM current markets.
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const lastByHost = new Map();

const strip = (s) =>
  s
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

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

// 1. Check CFTC TradingOrganizationProducts form filters
const cftcTop0 = await fs.readFile(path.join(OUT_DIR, 'cftc-top-p0.html'), 'utf8');
const selects = [...cftcTop0.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)];
console.log('=== CFTC PRODUCTS FILTER FIELDS ===');
for (const s of selects) {
  const opts = [...s[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)].map((o) => `${o[1]}=${o[2].trim()}`);
  console.log(`  ${s[1]}: ${opts.slice(0, 40).join(', ')}`);
}

// 2. Check IBKR, Robinhood, Fanatics, DraftKings, IEM saved pages
for (const [lbl, fn, rx] of [
  ['IBKR FORECASTTRADER', 'ibkr-ft.html', /.{0,120}(?:ForecastEx|Kalshi|CME|fee|\$0\.0|coupon|interest|commission|states|US|eligible).{0,160}/gi],
  ['ROBINHOOD FUTURES', 'rh-futures.html', /.{0,120}(?:Kalshi|ForecastEx|Rothera|CME|Derivatives|fee|\$0\.0|commission|event contract|eligible).{0,160}/gi],
  ['FANATICS MARKETS', 'fanatics-mkt.html', /.{0,120}(?:CDNA|Crypto\.com|Morton|FCM|CFTC|NFA|Paragon|Kalshi|fee|states|eligible|event contract).{0,160}/gi],
]) {
  const raw = await fs.readFile(path.join(OUT_DIR, fn), 'utf8');
  const t = strip(raw);
  console.log(`\n=== ${lbl} (${t.length} chars) ===`);
  const ms = [...t.matchAll(rx)].map((m) => m[0]).slice(0, 8);
  console.log(ms.length ? ms.join('\n  ---\n') : t.slice(0, 800));
}

// Check links inside dk-predictions.html, iem-web-markets.html, og-home.html (for APIs link)
const dkRaw = await fs.readFile(path.join(OUT_DIR, 'dk-predictions.html'), 'utf8');
console.log('\nDK legal/fee links:', [...new Set([...dkRaw.matchAll(/href="([^"]*(?:fee|rule|disclos|legal|help|support)[^"]*)"/gi)].map((m) => m[1]))].slice(0, 20));

const ogRaw = await fs.readFile(path.join(OUT_DIR, 'og-home.html'), 'utf8');
console.log('\nOG API/help/legal links:', [...new Set([...ogRaw.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]))].filter((h) => !h.startsWith('/markets/') && !h.includes('_next')).slice(0, 35));

const iemMktsRaw = await fs.readFile(path.join(OUT_DIR, 'iem-web-markets.html'), 'utf8');
const iemSubLinks = [...new Set([...iemMktsRaw.matchAll(/href="([^"]*(?:market|current|price|quote|faq|manual)[^"]*)"/gi)].map((m) => m[1]))];
console.log('\nIEM market sublinks:', iemSubLinks.slice(0, 20));

// 3. Fetch Gemini Titan fee/rulebook/agreements + OG economics/politics + IEM current markets
await get('gemini-fees-pred', 'https://www.gemini.com/fees/predictions', 'gemini-fees-pred.html');
await get('gemini-titan-rulebook', 'https://www.gemini.com/titan/rulebook', 'gemini-titan-rulebook.html');
await get('gemini-titan-agreements', 'https://www.gemini.com/titan/agreements', 'gemini-titan-agreements.html');
await get('gemini-titan-data', 'https://www.gemini.com/titan/trade-and-market-data', 'gemini-titan-data.html');
await get('og-economics', 'https://og.com/economics', 'og-economics.html');
await get('og-politics', 'https://og.com/politics', 'og-politics.html');
await get('iem-current', 'https://iemweb.biz.uiowa.edu/markets/current-markets/', 'iem-current.html');
await get('iem-faq', 'https://iemweb.biz.uiowa.edu/about-iem/frequently-asked-questions/', 'iem-faq.html');
// Also check PredictIt full market 8152 JSON keys & check if PredictIt has a fees/terms API or static content
const pi8152 = JSON.parse(await fs.readFile(path.join(OUT_DIR, 'predictit-market-8152.json'), 'utf8'));
console.log('\nPredictIt /api/Market/8152 keys:', Object.keys(pi8152));
if (pi8152.contracts?.[0]) console.log('PredictIt contract keys:', Object.keys(pi8152.contracts[0]), pi8152.contracts[0]);
