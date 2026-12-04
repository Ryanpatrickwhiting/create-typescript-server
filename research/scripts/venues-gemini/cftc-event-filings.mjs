// Query CFTC Event-category filings across DCMs (2025-2026) and inspect Gemini Titan fee JSON/PDFs + DK CME fee section.
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const lastByHost = new Map();

const strip = (s) =>
  s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#x27;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

async function get(name, url, saveAs) {
  const host = new URL(url).host;
  const prev = lastByHost.get(host) ?? 0;
  const wait = 1100 - (Date.now() - prev);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastByHost.set(host, Date.now());
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA } });
  const text = await res.text();
  console.log(`[${res.status}] ${name} (${Buffer.byteLength(text)} B)`);
  if (saveAs && res.ok) await fs.writeFile(path.join(OUT_DIR, saveAs), text, 'utf8');
  return { status: res.status, ok: res.ok, text };
}

// 1. Check all DCM org codes in CFTC TradingOrganizationProducts
const cftcTop0 = await fs.readFile(path.join(OUT_DIR, 'cftc-top-p0.html'), 'utf8');
const orgMatch = cftcTop0.match(/<select[^>]*name="Organization"[^>]*>([\s\S]*?)<\/select>/i);
const allOrgs = orgMatch ? [...orgMatch[1].matchAll(/<option[^>]*value="([^"]+)"[^>]*>([^<]+)<\/option>/gi)].map((m) => [m[1], m[2].trim()]) : [];
console.log('CFTC Product-Filing Organizations:', allOrgs.length, allOrgs.map((x) => x[0]).join(', '));

// Check exact form param names in CFTC form
const formMatch = cftcTop0.match(/<form[^>]*TradingOrganizationProducts[^>]*>([\s\S]*?)<\/form>/i) || cftcTop0.match(/<form[^>]*id="views-exposed-form[^"]*"[^>]*>([\s\S]*?)<\/form>/i);
if (formMatch) {
  const inputs = [...formMatch[1].matchAll(/(?:name|id)="([^"]+)"/gi)].map((m) => m[1]);
  console.log('CFTC form fields:', [...new Set(inputs)].slice(0, 30));
}

// Query CFTC Event-category filings for key DCMs directly to see who actually filed Event contracts!
const eventDcmCodes = ['KEX', 'QCEX', 'FEX', 'GMNI', 'CDNA', 'CME', 'CBOT', 'NYMEX', 'COMEX', 'REX', 'ARST', 'PROPHX', 'LEX', 'XVE', 'COIN', 'BTNL', 'SMEX', 'CFE', 'ICE US', 'RTH', 'MIADX', 'LDGX'];
const validCodes = new Set(allOrgs.map((x) => x[0]));
console.log('Matching codes in dropdown:', eventDcmCodes.filter((c) => validCodes.has(c)));
// Find any other 2025-2026 codes in allOrgs not in old legacy set
const legacy = new Set(['ACC','BTEX','CANTOR','CANTR','CCFE','CFFE','CSCE','ELX','FCOM','GREENX','KCBT','MCE','ME','NFX','NODAL','NQLX','NYCE','NYFE','NYLIFFE','OCX']);
const modernOrgs = allOrgs.filter((x) => !legacy.has(x[0]));
console.log('Modern/Relevant CFTC org codes:', modernOrgs.map((x) => `${x[0]}(${x[1]})`).join(', '));

// Query Event category per relevant org (sequential, 1.1s spacing -> ~18 queries = ~20s)
const probeCodes = ['KEX', 'QCEX', 'FEX', 'GMNI', 'CDNA', 'CME', 'CBOT', 'NYMEX', 'COMEX', 'REX', 'ARST', 'PROPHX', 'LEX', 'XVE', 'COIN', 'BTNL', 'CFE', 'ETRON', 'AIEX'];
const presentCodes = probeCodes.filter((c) => validCodes.has(c));
// Also add any remaining modernOrgs not yet in presentCodes
for (const [code] of modernOrgs) {
  if (!presentCodes.includes(code) && !['ICE US', 'FMX', 'CDE', 'MIAX'].includes(code)) presentCodes.push(code);
}
console.log('Querying Event filings for:', presentCodes);

const eventSummary = [];
for (const code of presentCodes) {
  const url = `https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts?Organization=${encodeURIComponent(code)}&Category=Event`;
  const r = await get(`cftc-evt-${code}`, url);
  if (!r.ok) continue;
  const rows = [...r.text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const parsed = [];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => strip(c[1]));
    if (cells.length >= 6) parsed.push(cells);
  }
  const latestDate = parsed[0]?.[4] ?? null;
  const subcats = [...new Set(parsed.map((x) => x[6]).filter(Boolean))];
  const sampleTitle = parsed[0]?.[1]?.slice(0, 80) ?? '';
  const hasNext = r.text.includes('page=1');
  eventSummary.push({ code, countPage0: parsed.length, hasMorePages: hasNext, latestDate, subcats, sampleTitle });
}
await fs.writeFile(path.join(OUT_DIR, 'cftc-event-filings-by-dcm.json'), JSON.stringify({
  fetchedAt: new Date().toISOString(),
  sourceUrl: 'https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts?Category=Event',
  eventSummary,
}, null, 2));
console.log('\n=== CFTC EVENT FILINGS BY DCM ===');
for (const e of eventSummary.filter((x) => x.countPage0 > 0)) {
  console.log(`  ${e.code}: ${e.countPage0}${e.hasMorePages ? '+' : ''} filings | latest=${e.latestDate} | subcats=${e.subcats.join(',')} | sample="${e.sampleTitle}"`);
}
console.log('Zero Event filings:', eventSummary.filter((x) => x.countPage0 === 0).map((x) => x.code));

// 2. Also dump rest of DK fee schedule
const dkFeeText = strip(await fs.readFile(path.join(OUT_DIR, 'dk-fee.html'), 'utf8'));
console.log('\n=== DK FEE DISCLOSURE FULL (first 3000 chars) ===');
console.log(dkFeeText.slice(0, 3000));
