// Fetch complete CFTC DCM directory + recent product filings, and probe primary pages/APIs
// for Gemini Titan, PredictIt, ForecastEx, Rothera, DKeX, IEM, and OG.com.
// Read-only, sequential per host (>= 1.1s spacing), User-Agent: research-readonly/1.0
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

  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
      headers: { 'User-Agent': UA, Accept: 'application/json, text/html, */*' },
    });
    const text = await res.text();
    const bytes = Buffer.byteLength(text, 'utf8');
    console.log(`[${res.status}] ${name} (${bytes} B, ${Date.now() - t0} ms) -> ${res.url}`);
    if (saveAs && res.ok) {
      await fs.writeFile(path.join(OUT_DIR, saveAs), text, 'utf8');
    }
    return { name, url, finalUrl: res.url, status: res.status, ok: res.ok, bytes, text };
  } catch (err) {
    console.log(`[ERR] ${name}: ${err.message}`);
    return { name, url, status: 0, ok: false, error: err.message, text: '' };
  }
}

function parseCftcTable(html) {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const items = [];
  for (const r of rows) {
    const cells = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
      c[1].replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim()
    );
    if (cells.length >= 4) {
      const hrefMatch = r[1].match(/href="(\/IndustryOversight\/IndustryFilings\/[^"]+)"/);
      items.push({
        organization: cells[0],
        status: cells[1],
        date: cells[2],
        remarks: cells[3],
        documents: cells[4] ?? '',
        url: hrefMatch ? 'https://www.cftc.gov' + hrefMatch[1] : null,
      });
    }
  }
  return items;
}

// 1. Complete CFTC DCM directory (page 0 already saved, fetch page 1 & check page 2)
const p0Html = await fs.readFile(path.join(OUT_DIR, 'cftc-sirt-dcm.html'), 'utf8');
const p1 = await get('cftc-dcm-p1', 'https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizations?page=1', 'cftc-dcm-p1.html');
const p2 = await get('cftc-dcm-p2', 'https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizations?page=2', 'cftc-dcm-p2.html');

const allDcms = [
  ...parseCftcTable(p0Html),
  ...(p1.ok ? parseCftcTable(p1.text) : []),
  ...(p2.ok ? parseCftcTable(p2.text) : []),
];
const seen = new Set();
const uniqueDcms = allDcms.filter((d) => {
  const k = `${d.organization}|${d.date}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});
await fs.writeFile(path.join(OUT_DIR, 'cftc-dcms.json'), JSON.stringify({
  fetchedAt: new Date().toISOString(),
  sourceUrl: 'https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizations',
  count: uniqueDcms.length,
  designatedCount: uniqueDcms.filter((d) => d.status === 'Designated').length,
  pendingCount: uniqueDcms.filter((d) => d.status === 'Pending').length,
  dcms: uniqueDcms,
}, null, 2));
console.log(`CFTC DCMs parsed: total=${uniqueDcms.length}, Designated=${uniqueDcms.filter((d) => d.status === 'Designated').length}, Pending=${uniqueDcms.filter((d) => d.status === 'Pending').length}`);

// 2. CFTC recent product filings (to see which DCMs are actively filing event contracts)
await get('cftc-products-p0', 'https://www.cftc.gov/IndustryOversight/IndustryFilings/Products', 'cftc-products-p0.html');
await get('cftc-products-p1', 'https://www.cftc.gov/IndustryOversight/IndustryFilings/Products?page=1', 'cftc-products-p1.html');

// 3. Gemini Titan order book + trades + non-sports events + docs
await get('gemini-book-sample', 'https://api.gemini.com/v1/book/GEMI-NBA-2612050000-PHI-ATL-M-PHI', 'gemini-book-sample.json');
await get('gemini-trades-sample', 'https://api.gemini.com/v1/trades/GEMI-NBA-2612050000-PHI-ATL-M-PHI?limit_trades=20', 'gemini-trades-sample.json');
await get('gemini-econ-events', 'https://api.gemini.com/v1/prediction-markets/events?status=active&category=Economics&limit=20', 'gemini-econ-events.json');
await get('gemini-pol-events', 'https://api.gemini.com/v1/prediction-markets/events?status=active&category=Politics&limit=20', 'gemini-pol-events.json');
await get('gemini-crypto-events', 'https://api.gemini.com/v1/prediction-markets/events?status=active&category=Crypto&limit=20', 'gemini-crypto-events.json');
await get('gemini-weather-events', 'https://api.gemini.com/v1/prediction-markets/events?status=active&category=Weather&limit=20', 'gemini-weather-events.json');

// 4. PredictIt market detail + orderbook check + terms
await get('predictit-market-8152', 'https://www.predictit.org/api/Market/8152', 'predictit-market-8152.json');
await get('predictit-offers-31925', 'https://www.predictit.org/api/Trade/31925', 'predictit-offers-31925.json');
await get('predictit-terms', 'https://www.predictit.org/terms-and-conditions', 'predictit-terms.html');
await get('predictit-fees-support', 'https://www.predictit.org/support/how-to-trade-on-predictit', 'predictit-support.html');

// 5. ForecastEx primary pages
await get('fx-fcms', 'https://www.forecastex.com/members/fcms', 'fx-fcms.html');
await get('fx-faq', 'https://www.forecastex.com/faq', 'fx-faq.html');
await get('fx-regulatory', 'https://www.forecastex.com/regulatory', 'fx-regulatory.html');
await get('fx-how', 'https://www.forecastex.com/about/how-forecast-contracts-work', 'fx-how.html');
await get('fx-markets', 'https://www.forecastex.com/markets', 'fx-markets.html');
await get('fx-data-portal', 'https://data.forecastex.com/', 'fx-data-portal.html');

// 6. Rothera, DKeX, IEM
await get('rothera-venue', 'https://www.rothera.io/venue', 'rothera-venue.html');
await get('rothera-faq', 'https://www.rothera.io/faq', 'rothera-faq.html');
await get('rothera-notices', 'https://www.rothera.io/regulatory-notices', 'rothera-notices.html');
await get('rothera-legal', 'https://www.rothera.io/legal', 'rothera-legal.html');
await get('dkex-reg', 'https://www.railbirdexchange.com/regulatory-compliance', 'dkex-reg.html');
await get('iem-main', 'https://iem.uiowa.edu/iem/', 'iem-main.html');
