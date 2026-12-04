import fs from 'node:fs';
const dir = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';

const strip = (s) => s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&#x27;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

const cftc = JSON.parse(fs.readFileSync(dir + '/cftc-dcms.json', 'utf8'));
console.log('=== DESIGNATED DCMs (34) ===');
for (const d of cftc.dcms.filter((x) => x.status === 'Designated')) {
  console.log(`${d.date} | ${d.organization} | ${d.remarks.slice(0, 120)} | ${d.url}`);
}
console.log('\n=== PENDING DCMs (20) ===');
for (const d of cftc.dcms.filter((x) => x.status === 'Pending')) {
  console.log(`${d.date} | ${d.organization} | ${d.remarks.slice(0, 100)} | ${d.url}`);
}

console.log('\n=== GEMINI BOOK & TRADES ===');
console.log('book:', fs.readFileSync(dir + '/gemini-book-sample.json', 'utf8'));
console.log('trades (first 3):', JSON.stringify(JSON.parse(fs.readFileSync(dir + '/gemini-trades-sample.json', 'utf8')).slice(0, 3), null, 2));

for (const cat of ['econ', 'pol', 'crypto', 'weather']) {
  const j = JSON.parse(fs.readFileSync(`${dir}/gemini-${cat}-events.json`, 'utf8'));
  console.log(`\n=== GEMINI ${cat.toUpperCase()} (total=${j.pagination?.total}) ===`);
  for (const e of (j.data || []).slice(0, 10)) {
    console.log(`  [${e.ticker}] ${e.title} (${e.contracts?.length ?? 0} cts, vol=${e.volume ?? e.contracts?.reduce((a, c) => a + Number(c.volume || 0), 0).toFixed(0)})`);
  }
}

console.log('\n=== PREDICTIT MARKET 8152 ===');
console.log(fs.readFileSync(dir + '/predictit-market-8152.json', 'utf8').slice(0, 1200));

console.log('\n=== FORECASTEX FCMS ===');
console.log(strip(fs.readFileSync(dir + '/fx-fcms.html', 'utf8')).slice(0, 1500));

console.log('\n=== FORECASTEX FAQ ===');
console.log(strip(fs.readFileSync(dir + '/fx-faq.html', 'utf8')).slice(0, 1800));

console.log('\n=== FORECASTEX DATA PORTAL ===');
console.log(fs.readFileSync(dir + '/fx-data-portal.html', 'utf8'));

console.log('\n=== ROTHERA FAQ ===');
console.log(strip(fs.readFileSync(dir + '/rothera-faq.html', 'utf8')).slice(0, 1800));

console.log('\n=== IEM MAIN ===');
console.log(strip(fs.readFileSync(dir + '/iem-main.html', 'utf8')).slice(0, 1500));
