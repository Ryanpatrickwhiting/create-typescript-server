import fs from 'node:fs';

const dir = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const html = fs.readFileSync(dir + '/cftc-sirt-dcm.html', 'utf8');

// Parse table rows from CFTC TradingOrganizations page
const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
console.log('Total <tr> in CFTC page:', rows.length);
const dcms = [];
for (const r of rows) {
  const cells = [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
    c[1].replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim()
  );
  if (cells.length >= 3) {
    const hrefMatch = r[1].match(/href="(\/IndustryOversight\/IndustryFilings\/TradingOrganizations\/\d+)"/);
    dcms.push({ cells, href: hrefMatch ? 'https://www.cftc.gov' + hrefMatch[1] : null });
  }
}
for (const d of dcms) {
  console.log(d.cells.join(' | '), d.href ? `(${d.href})` : '');
}

// Check pagination links in CFTC HTML
const pageLinks = [...html.matchAll(/href="([^"]*page=[^"]*)"/gi)].map((m) => m[1]);
console.log('\nPagination links:', [...new Set(pageLinks)]);

// Check filter form options in CFTC HTML
const options = [...html.matchAll(/<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)].map((m) => `${m[1]}=${m[2].trim()}`);
console.log('\nSelect options:', options.slice(0, 30));

// Check forecastex-data.html for links/endpoints
const fxHtml = fs.readFileSync(dir + '/forecastex-data.html', 'utf8');
const fxLinks = [...fxHtml.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]);
console.log('\nForecastEx data page links:', [...new Set(fxLinks)].slice(0, 35));
const fxApi = [...fxHtml.matchAll(/\/api\/[a-zA-Z0-9_\-/?=&]+/g)].map((m) => m[0]);
console.log('ForecastEx /api/ refs:', [...new Set(fxApi)]);
