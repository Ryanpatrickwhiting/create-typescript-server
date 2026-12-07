// Usage: node funds.mjs <outside-repo data directory>. Requires unzip on PATH (Git for Windows includes it).
// Opening weights come from the issuer's schedules. They are historical attribution, not tradable filing-day signals.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

assert(process.argv[2], 'Provide a data directory outside the repository');
const dir = resolve(process.argv[2]);
mkdirSync(dir, { recursive: true });
async function cached(name, url) {
  const path = resolve(dir, name);
  if (!existsSync(path)) {
    const response = await fetch(url, { headers: { 'user-agent': 'research-readonly/1.0' }, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw Error(`${url} returned ${response.status}`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
  return path;
}

const categories = {
  XLC: 'Media|Entertainment|Interactive Media & Services|Diversified Telecommunication Services|Wireless Telecommunication Services|Telecommunications',
  XLY: 'Consumer Discretionary Products|Consumer Discretionary Services|Retail & Wholesale - Discretionary|Automobile Components|Automobiles|Broadline Retail|Distributors|Diversified Consumer Services|Hotels, Restaurants & Leisure|Household Durables|Leisure Products|Specialty Retail|Textiles, Apparel & Luxury Goods',
  XLP: 'Consumer Staple Products|Retail & Wholesale - Staples|Beverages|Consumer Staples Distribution & Retail|Food Products|Household Products|Personal Care Products|Tobacco',
  XLE: 'Oil & Gas|Energy Equipment & Services|Oil, Gas & Consumable Fuels',
  XLF: 'Banking|Banks|Capital Markets|Consumer Finance|Financial Services|Insurance|Miscellaneous Intermediation|Mortgage Real Estate Investment Trusts (REITs)|Special Purpose Acquisition Companies|Business Development Companies',
  XLV: 'Health Care|Biotechnology|Health Care Equipment & Supplies|Health Care Providers & Services|Health Care Technology|Life Sciences Tools & Services|Pharmaceuticals',
  XLI: 'Industrial Products|Industrial Services|Aerospace & Defense|Air Freight & Logistics|Building Products|Commercial Services & Supplies|Construction & Engineering|Electrical Equipment|Ground Transportation|Industrial Conglomerates|Machinery|Marine Transportation|Passenger Airlines|Professional Services|Trading Companies & Distributors',
  XLB: 'Materials|Chemicals|Construction Materials|Containers & Packaging|Metals & Mining|Paper & Forest Products',
  XLRE: 'Real Estate|Health Care REITs|Industrial REITs|Office REITs|Real Estate Management & Development|Residential REITs|Retail REITs|Specialized REITs|REAL ESTATE INVESTMENT TRUSTS',
  XLK: 'Software & Tech Services|Tech Hardware & Semiconductors|Communications Equipment|Electronic Equipment, Instruments & Components|IT Services|Semiconductors & Semiconductor Equipment|Software|Technology Hardware, Storage & Peripherals',
  XLU: 'Utilities|Electric Utilities|Gas Utilities|Independent Power & Renewable Elec Producers|Multi-Utilities|Water Utilities',
  BIL: 'Money Market Fund|Money Market Funds|Fixed Income|Other Assets and Liabilities, Net',
  SPY: 'Equity',
};
const mapping = new Map(Object.entries(categories).flatMap(([ticker, labels]) => labels.split('|').map(label => [label, ticker])));
const filings = {
  2023: '1650149/000089853123000485/uwsctetf-ncsra.htm',
  2024: '1650149/000183988224044132/whales-ncsr_93024.htm',
  2025: '1742912/000199937125019807/suw-ncsr_093025.htm',
};
const fundWeights = {};
for (const [year, suffix] of Object.entries(filings)) {
  const path = await cached('secfile' + year.slice(-2) + '.raw', 'https://www.sec.gov/Archives/edgar/data/' + suffix);
  const tables = readFileSync(path, 'utf8').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi);
  const portfolios = [];
  let portfolio;
  for (const row of tables) {
    const value = row[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
      .replaceAll('&#8211;', '-').replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();
    if (/^COMMON STOCKS - [\d.]+%/.test(value)) {
      portfolio = {};
      portfolios.push(portfolio);
    }
    if (/^TOTAL NET ASSETS - /i.test(value)) portfolio = null;
    if (!portfolio) continue;
    const header = /^(.+?) - ([\d.]+)%(?: Shares Value)?$/.exec(value);
    if (!header) continue;
    const [, label, weight] = header;
    if (/^(COMMON STOCKS|TOTAL INVESTMENTS|SHORT-TERM INVESTMENTS?)$/.test(label)) continue;
    if (label === 'EXCHANGE TRADED FUNDS' && year === '2023') continue; // use Equity and Fixed Income subtotals
    if (label === 'CLOSED END FUNDS' && year === '2023') continue; // use Equity and BDC subtotals
    const ticker = label === 'EXCHANGE TRADED FUNDS' && year === '2025' ? 'IBIT'
      : label === 'CLOSED END FUNDS' && year === '2024' ? 'XLF' : mapping.get(label);
    assert(ticker, `Unclassified: ${year} ${label}`);
    portfolio[ticker] = (portfolio[ticker] || 0) + Number(weight);
  }
  assert.equal(portfolios.length, 2);
  fundWeights[year] = portfolios;
}

// Read only the simple shared-string and numeric cells used in State Street's single-sheet workbooks.
function rows(path) {
  const xml = member => execFileSync('unzip', ['-p', path, 'xl/' + member + '.xml'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const strings = Array.from(xml('sharedStrings').matchAll(/<si>([\s\S]*?)<\/si>/g), m => m[1].replace(/<[^>]+>/g, ''));
  return Array.from(xml('worksheets/sheet1').matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g), row => {
    const values = [];
    for (const [, column, type, value] of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?<!\/)><v>([^<]*)<\/v><\/c>/g)) {
      values[column.charCodeAt(0) - 65] = /\bt="s"/.test(type) ? strings[Number(value)] : value;
    }
    return values;
  });
}
const base = 'https://www.ssga.com/library-content/products/fund-data/etfs/us/';
const tickers = Object.keys(categories);
const dividends = Object.fromEntries(tickers.map(ticker => [ticker, new Map()]));
const date = value => new Date(value + ' 12:00:00 GMT').toISOString().slice(0, 10);
for (const [, ticker, , ex, , , income, short, long] of rows(await cached('divs.raw', base + 'spdr-etf-historical-distributions.xlsx'))) {
  if (!tickers.includes(ticker)) continue;
  const key = date(ex);
  dividends[ticker].set(key, (dividends[ticker].get(key) || 0) + Number(income || 0) + Number(short || 0) + Number(long || 0));
}
const dates = ['2023-09-29', '2024-09-30', '2025-09-30', '2026-09-30'];
const returns = {};
for (const ticker of tickers) {
  const file = 'nav-' + ticker.toLowerCase() + '.xlsx';
  const path = await cached(file, base + 'navhist-us-en-' + ticker.toLowerCase() + '.xlsx');
  const nav = new Map(rows(path).filter(([day]) => /^\d{2}-[A-Z][a-z]{2}-202[3456]$/.test(day)).map(([day, price]) => [date(day), Number(price)]));
  returns[ticker] = dates.slice(1).map((end, i) => {
    const start = dates[i];
    assert(nav.has(start) && nav.has(end), `Missing NAV: ${ticker} ${start} ${end}`);
    let shares = start < '2025-12-05' && end >= '2025-12-05' && ['XLB', 'XLE', 'XLK', 'XLU', 'XLY'].includes(ticker) ? 2 : 1;
    for (const [day, amount] of dividends[ticker]) {
      if (day <= start || day > end) continue;
      assert(nav.has(day) && Number.isFinite(amount), `Missing distribution data: ${ticker} ${day}`);
      shares *= 1 + amount / nav.get(day);
    }
    return 100 * (shares * nav.get(end) / nav.get(start) - 1);
  });
}
const iShares = 'https://www.blackrock.com/varnish-api/blk-one01-product-data/product-data/api/v1/get-fund-document?appType=PRODUCT_PAGE&appSubType=ISHARES&targetSite=us-ishares&locale=en_US&portfolioId=333011&component=fundDownload&userType=individual';
const ibit = readFileSync(await cached('ibit.download', iShares), 'utf8').split('<ss:Worksheet ss:Name="Performance">')[1];
const ibitMonths = [...ibit.matchAll(/<ss:Row\b[^>]*>([\s\S]*?)<\/ss:Row>/g)].map(m => [...m[1].matchAll(/<ss:Data[^>]*>([^<]*)<\/ss:Data>/g)].map(v => v[1]))
  .filter(([day]) => day && /^[A-Z][a-z]{2} \d+, 202[56]$/.test(day) && date(day) > dates[2] && date(day) <= dates[3]);
assert.equal(ibitMonths.length, 12);
returns.IBIT = [null, null, 100 * (ibitMonths.reduce((gross, [, r]) => gross * (1 + Number(r) / 100), 1) - 1)];

const fundReturns = { NANC: [40.10, 20.04, 17.24], GOP: [28.39, 16.65, 23.17] }; // issuer FY2026 financial highlights
const results = [];
for (const [i, start] of dates.slice(0, -1).entries()) {
  for (const [f, name] of ['NANC', 'GOP'].entries()) {
    const weights = fundWeights[start.slice(0, 4)][f];
    const sum = Object.values(weights).reduce((a, b) => a + b, 0);
    assert(Math.abs(sum - 100) < 0.5, `Sector weight total: ${name} ${start} ${sum}`);
    const matched = Object.entries(weights).reduce((total, [ticker, weight]) => total + weight / sum * returns[ticker][i], 0);
    results.push({ name, start, end: dates[i + 1], fund: fundReturns[name][i], matched, excess: fundReturns[name][i] - matched, weightSum: sum, weights });
  }
}
console.log(JSON.stringify({ returns, results }, null, 2));
