// Probe public endpoints and primary sites for US event-contract venues, brokers, and forecasting platforms.
// Read-only, sequential, <= 1 req/s per host, User-Agent: research-readonly/1.0
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';

async function probe(name, url, opts = {}) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15000),
      headers: {
        'User-Agent': UA,
        'Accept': opts.accept ?? 'application/json, text/html, text/csv, */*',
      },
    });
    const ct = res.headers.get('content-type') ?? '';
    const cc = res.headers.get('cache-control') ?? '';
    const lm = res.headers.get('last-modified') ?? '';
    const text = await res.text();
    const ms = Date.now() - t0;
    const preview = text.slice(0, 400).replace(/\s+/g, ' ').trim();
    const rec = {
      name,
      url,
      finalUrl: res.url,
      status: res.status,
      ok: res.ok,
      ms,
      bytes: Buffer.byteLength(text, 'utf8'),
      contentType: ct,
      cacheControl: cc,
      lastModified: lm,
      preview,
    };
    if (opts.saveAs && res.ok) {
      await fs.writeFile(path.join(OUT_DIR, opts.saveAs), text, 'utf8');
    }
    console.log(`[${res.status}] ${name} (${rec.bytes} B, ${ms} ms) -> ${res.url}`);
    return rec;
  } catch (err) {
    const ms = Date.now() - t0;
    console.log(`[ERR] ${name} (${ms} ms): ${err.message}`);
    return { name, url, status: 0, ok: false, ms, error: err.message };
  }
}

await fs.mkdir(OUT_DIR, { recursive: true });

const targets = [
  // Regulator / Federal Register
  ['cftc-sirt-dcm', 'https://sirt.cftc.gov/sirt/sirt.aspx?Topic=TradingOrganizations&implicit=true&type=DCM&CustomColumnDisplay=TTTTTTTT', { saveAs: 'cftc-sirt-dcm.html' }],
  ['cftc-dcm-page', 'https://www.cftc.gov/IndustryOversight/TradingOrganizations/DCMs/index.htm', {}],
  ['fedreg-event-contracts', 'https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=commodity-futures-trading-commission&conditions%5Bterm%5D=%22event+contracts%22&per_page=10', { saveAs: 'fedreg-event-contracts.json' }],

  // Gemini Titan (DCM)
  ['gemini-pm-events', 'https://api.gemini.com/v1/prediction-markets/events?status=active&limit=5', { saveAs: 'gemini-pm-events-sample.json' }],
  ['gemini-pm-categories', 'https://api.gemini.com/v1/prediction-markets/categories', { saveAs: 'gemini-pm-categories.json' }],
  ['gemini-docs-pm', 'https://docs.gemini.com/prediction-markets/', {}],

  // PredictIt
  ['predictit-all', 'https://www.predictit.org/api/marketdata/all/', { saveAs: 'predictit-all.json' }],
  ['predictit-fees-page', 'https://www.predictit.org/support/how-to-trade-on-predictit', {}],

  // ForecastEx (DCM/DCO)
  ['forecastex-home', 'https://www.forecastex.com/', {}],
  ['forecastex-data-page', 'https://www.forecastex.com/data', { saveAs: 'forecastex-data.html' }],
  ['forecastex-summary-20261204', 'https://www.forecastex.com/api/download?type=summary&date=20261204', { saveAs: 'forecastex-summary-20261204.csv' }],
  ['forecastex-summary-20261203', 'https://www.forecastex.com/api/download?type=summary&date=20261203', { saveAs: 'forecastex-summary-20261203.csv' }],
  ['forecastex-prices-20261203', 'https://www.forecastex.com/api/download?type=prices&date=20261203', { saveAs: 'forecastex-prices-20261203.csv' }],
  ['forecastex-pairs-20261204', 'https://www.forecastex.com/api/download?type=pairs&date=20261204', { saveAs: 'forecastex-pairs-20261204.csv' }],

  // Rothera (formerly MIAXdx)
  ['rothera-home', 'https://www.rothera.io/', { saveAs: 'rothera-home.html' }],

  // Railbird / DKeX
  ['railbird-home', 'https://www.railbirdexchange.com/', { saveAs: 'railbird-home.html' }],

  // Crypto.com / CDNA / Nadex / OG.com
  ['cdna-nadex-home', 'https://www.nadex.com/', {}],
  ['og-home', 'https://www.og.com/', {}],
  ['cryptocom-predict', 'https://crypto.com/us/derivatives', {}],

  // CME Group Event Contracts
  ['cme-event-contracts', 'https://www.cmegroup.com/markets/event-contracts.html', {}],

  // Iowa Electronic Markets (IEM)
  ['iem-home', 'https://iem.uiowa.edu/', { saveAs: 'iem-home.html' }],
  ['iem-prices', 'https://iemweb.biz.uiowa.edu/quotes/', { saveAs: 'iem-quotes.html' }],

  // Play-money & forecasting platforms
  ['manifold-markets', 'https://api.manifold.markets/v0/markets?limit=5', { saveAs: 'manifold-sample.json' }],
  ['metaculus-questions', 'https://www.metaculus.com/api2/questions/?limit=5&status=open', { saveAs: 'metaculus-sample.json' }],
  ['gjopen-home', 'https://www.gjopen.com/', {}],
  ['futuur-api', 'https://api.futuur.com/api/v1/markets/?limit=5', { saveAs: 'futuur-sample.json' }],
];

const results = [];
const lastByHost = new Map();
for (const [name, url, opts] of targets) {
  const host = new URL(url).host;
  const prev = lastByHost.get(host) ?? 0;
  const wait = 1100 - (Date.now() - prev);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastByHost.set(host, Date.now());
  results.push(await probe(name, url, opts));
}

await fs.writeFile(path.join(OUT_DIR, 'probe-results.json'), JSON.stringify({
  fetchedAt: new Date().toISOString(),
  results,
}, null, 2));
console.log(`Saved ${results.length} probe results.`);
