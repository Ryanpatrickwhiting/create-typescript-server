import fs from 'node:fs';
const dir = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';

const gem = JSON.parse(fs.readFileSync(dir + '/gemini-pm-events-sample.json', 'utf8'));
console.log('=== GEMINI CONTRACT KEYS & SAMPLE ===');
console.log('pagination:', gem.pagination);
const c0 = gem.data[0].contracts[0];
console.log('contract keys:', Object.keys(c0));
const { description, ...rest } = c0;
console.log('contract (no desc):', JSON.stringify(rest, null, 2));

console.log('\n=== CFTC DCM HTML CHECK ===');
const cftc = fs.readFileSync(dir + '/cftc-sirt-dcm.html', 'utf8');
console.log('cftc len:', cftc.length, 'has Kalshi:', cftc.includes('Kalshi'), 'has ForecastEx:', cftc.includes('ForecastEx'));
const links = [...cftc.matchAll(/href="([^"]*(?:dcm|DCM|Designated|sirt|TradingOrganizations|filings|excel|csv|json|ContractMarket)[^"]*)"/gi)].map((m) => m[1]);
console.log('cftc links:', [...new Set(links)].slice(0, 25));

console.log('\n=== FEDREG DOCS ===');
const fr = JSON.parse(fs.readFileSync(dir + '/fedreg-event-contracts.json', 'utf8'));
for (const d of (fr.results || []).slice(0, 10)) {
  console.log(d.publication_date, '|', d.type, '|', d.title, '|', d.html_url);
}

console.log('\n=== ROTHERA ===');
const rothHtml = fs.readFileSync(dir + '/rothera-home.html', 'utf8');
const rothLinks = [...rothHtml.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]);
console.log('rothera links:', [...new Set(rothLinks)].filter((l) => !l.startsWith('#')).slice(0, 25));
const roth = rothHtml.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
console.log(roth.slice(0, 900));

console.log('\n=== RAILBIRD ===');
const railHtml = fs.readFileSync(dir + '/railbird-home.html', 'utf8');
const railLinks = [...railHtml.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]);
console.log('railbird links:', [...new Set(railLinks)].slice(0, 20));
const rail = railHtml.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
console.log(rail.slice(0, 900));

console.log('\n=== IEM ===');
console.log(fs.readFileSync(dir + '/iem-home.html', 'utf8'));
