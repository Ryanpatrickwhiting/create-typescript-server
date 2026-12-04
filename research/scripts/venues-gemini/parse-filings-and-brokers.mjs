// Fetch CFTC DCM Product Filings (TradingOrganizationProducts), extract Gemini Titan & OG.com links,
// and parse primary routing/fee/eligibility facts from saved broker/venue pages.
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

// 1. Extract Gemini Titan links from gemini-titan.html
const gemTitanHtml = await fs.readFile(path.join(OUT_DIR, 'gemini-titan.html'), 'utf8');
const gemLinks = [...new Set([...gemTitanHtml.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]))].filter((l) => /titan|fee|rule|predict|market|data|agreement|term|pdf|cftc|legal|state/i.test(l));
console.log('=== GEMINI TITAN LINKS ===');
console.log(gemLinks.join('\n'));

// 2. Extract OG.com links (especially APIs, legal, CDNA)
const ogHtml = await fs.readFile(path.join(OUT_DIR, 'og-home.html'), 'utf8');
const ogLinks = [...new Set([...ogHtml.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]))].filter((l) => /api|doc|help|fee|legal|term|rule|cdna|nadex|crypto|about|market|econ|pol/i.test(l));
console.log('\n=== OG.COM LINKS ===');
console.log(ogLinks.slice(0, 40).join('\n'));

// 3. Fetch CFTC TradingOrganizationProducts (pages 0..3 to see active event-contract DCM filers!)
const prodRows = [];
for (let p = 0; p < 4; p++) {
  const r = await get(`cftc-top-p${p}`, `https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts?page=${p}`, `cftc-top-p${p}.html`);
  if (!r.ok) break;
  const rows = [...r.text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => strip(c[1]));
    if (cells.length >= 4) prodRows.push(cells);
  }
}
await fs.writeFile(path.join(OUT_DIR, 'cftc-recent-products.json'), JSON.stringify({
  fetchedAt: new Date().toISOString(),
  sourceUrl: 'https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts',
  count: prodRows.length,
  rows: prodRows,
}, null, 2));
console.log(`\nCFTC recent DCM product filings parsed: ${prodRows.length} rows`);
const byOrg = new Map();
for (const r of prodRows) {
  const org = r[0] || r[1];
  byOrg.set(org, (byOrg.get(org) ?? 0) + 1);
}
console.log('Filings by DCM (first 4 pages):', [...byOrg.entries()].sort((a, b) => b[1] - a[1]));
console.log('Sample rows:', prodRows.slice(0, 12));

// 4. Inspect saved broker/venue pages (FanDuel, DraftKings, Webull, Underdog, ProphetX, Sporttrade, IEM, Manifold, Futuur)
function showSnippets(label, fname, regex) {
  return fs.readFile(path.join(OUT_DIR, fname), 'utf8').then((raw) => {
    const t = strip(raw);
    console.log(`\n=== ${label} (${fname}, ${t.length} chars) ===`);
    const matches = [...t.matchAll(regex)].map((m) => m[0]).slice(0, 6);
    if (matches.length) console.log(matches.join('\n  ---\n'));
    else console.log(t.slice(0, 700));
  });
}

await showSnippets('FANDUEL PREDICTS', 'fanduel-predicts.html', /.{0,120}(?:CME|Crypto\.com|CDNA|FCM|CFTC|NFA|fee|\$0\.0|states|eligible).{0,160}/gi);
await showSnippets('DRAFTKINGS PREDICTIONS', 'dk-predictions.html', /.{0,120}(?:GUS|Railbird|DKeX|CME|Crypto\.com|CDNA|FCM|CFTC|NFA|fee|\$0\.0|states|eligible).{0,160}/gi);
await showSnippets('WEBULL', 'webull-ec.html', /.{0,120}(?:Kalshi|ForecastEx|FCM|CFTC|NFA|fee|\$0\.0|commission|eligible).{0,160}/gi);
await showSnippets('UNDERDOG PREDICT', 'underdog-predict.html', /.{0,120}(?:Aristotle|Crypto\.com|CDNA|Kalshi|CFTC|NFA|FCM|fee|states|eligible).{0,160}/gi);
await showSnippets('PROPHETX', 'prophetx-home.html', /.{0,120}(?:CFTC|DCM|DCO|fee|commission|states|eligible|Nevada).{0,160}/gi);
await showSnippets('SPORTTRADE', 'sporttrade-home.html', /.{0,120}(?:CFTC|DCM|DCO|waitlist|states|eligible|fee).{0,160}/gi);
await showSnippets('IEM ABOUT', 'iem-web-about.html', /.{0,120}(?:500|limit|fee|CFTC|no-action|eligible|academic|trader).{0,160}/gi);
await showSnippets('IEM MARKETS', 'iem-web-markets.html', /.{0,120}(?:2026|2027|2028|active|congress|fed|presidential|price|quote).{0,160}/gi);
await showSnippets('MANIFOLD FAQ', 'manifold-faq.html', /.{0,120}(?:play-money|Mana|sweep|real money|legal|US|fee|API).{0,160}/gi);
await showSnippets('FUTUUR TERMS', 'futuur-terms.html', /.{0,120}(?:United States|US|prohibit|restrict|real money|play money|eligible).{0,160}/gi);

// 5. Fetch IBKR ForecastTrader, Robinhood futures/events, Coinbase predictions, PrizePicks predictions, Fanatics Markets
await get('ibkr-ft', 'https://forecasttrader.interactivebrokers.com/en/home.php', 'ibkr-ft.html');
await get('rh-futures', 'https://robinhood.com/us/en/about/futures/', 'rh-futures.html');
await get('cb-predict', 'https://www.coinbase.com/predictions', 'cb-predict.html');
await get('pp-predict', 'https://www.prizepicks.com/predictions', 'pp-predict.html');
await get('fanatics-mkt', 'https://www.fanaticsmarkets.com/', 'fanatics-mkt.html');
