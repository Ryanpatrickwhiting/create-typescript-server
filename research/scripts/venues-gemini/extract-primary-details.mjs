// Extract primary fee schedules, eligibility, legal entities, and CFTC product filing URLs
// from fetched pages, and fetch CFTC recent event-contract filings + missing primary pages.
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

// 1. Gemini Titan fee schedule & regulatory text
const gemFees = strip(await fs.readFile(path.join(OUT_DIR, 'gemini-fees.html'), 'utf8'));
console.log('=== GEMINI FEES TEXT ===');
console.log(gemFees.slice(0, 3500));

const gemTitan = strip(await fs.readFile(path.join(OUT_DIR, 'gemini-titan.html'), 'utf8'));
console.log('\n=== GEMINI TITAN PAGE TEXT ===');
console.log(gemTitan.slice(0, 2500));

const gemPm = strip(await fs.readFile(path.join(OUT_DIR, 'gemini-pm-page.html'), 'utf8'));
console.log('\n=== GEMINI PREDICTIONS PAGE (states/eligibility snippets) ===');
for (const m of gemPm.matchAll(/.{0,120}(?:states|eligible|jurisdiction|position limit|CFTC|Titan|Olympus|fee|withdraw|deposit|minimum).{0,160}/gi)) {
  console.log(' >', m[0]);
}

// 2. OG.com text & embedded markets check
const ogRaw = await fs.readFile(path.join(OUT_DIR, 'og-home.html'), 'utf8');
const ogText = strip(ogRaw);
console.log('\n=== OG.COM TEXT ===');
console.log(ogText.slice(0, 1500));
const ogFooter = ogText.slice(-1500);
console.log('\n=== OG.COM FOOTER ===');
console.log(ogFooter);

// 3. CFTC IndustryFilings index links
const cftcIdx = await fs.readFile(path.join(OUT_DIR, 'cftc-filings-idx.html'), 'utf8');
const cftcLinks = [...new Set([...cftcIdx.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]))].filter((l) => /IndustryFilings|Contracts|Rules|Filing|Product|DCM|DCO/i.test(l));
console.log('\n=== CFTC INDUSTRY FILINGS LINKS ===');
console.log(cftcLinks.join('\n'));

// 4. Fetch CFTC Contracts / Event-contract filings page + IEM + FanDuel Predicts + DraftKings Predictions + Robinhood + Webull + IBKR + Betfair/Smarkets/Futuur terms
await get('cftc-contracts', 'https://www.cftc.gov/IndustryOversight/IndustryFilings/Contracts', 'cftc-contracts.html');
await get('iem-web-about', 'https://iemweb.biz.uiowa.edu/about/', 'iem-web-about.html');
await get('iem-web-markets', 'https://iemweb.biz.uiowa.edu/markets/', 'iem-web-markets.html');
await get('iem-web-prices', 'https://iemweb.biz.uiowa.edu/pricehistory/PriceHistory_GetData.cfm', 'iem-web-pricehistory.html');
await get('fanduel-predicts', 'https://www.fanduel.com/predicts', 'fanduel-predicts.html');
await get('dk-predictions', 'https://predictions.draftkings.com/', 'dk-predictions.html');
await get('robinhood-ec', 'https://robinhood.com/us/en/support/articles/event-contracts/', 'robinhood-ec.html');
await get('webull-ec', 'https://www.webull.com/prediction-markets', 'webull-ec.html');
await get('ibkr-forecast', 'https://www.interactivebrokers.com/en/trading/products-forecast-contracts.php', 'ibkr-forecast.html');
await get('underdog-predict', 'https://underdogfantasy.com/predict', 'underdog-predict.html');
await get('novig-home', 'https://www.novig.us/', 'novig-home.html');
await get('prophetx-home', 'https://www.prophetx.co/', 'prophetx-home.html');
await get('sporttrade-home', 'https://www.getsporttrade.com/', 'sporttrade-home.html');
await get('manifold-about', 'https://docs.manifold.markets/faq', 'manifold-faq.html');
await get('futuur-terms', 'https://futuur.com/terms', 'futuur-terms.html');
