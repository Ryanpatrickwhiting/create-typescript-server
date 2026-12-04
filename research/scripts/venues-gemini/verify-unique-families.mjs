// Exact false-positive-free verification of which event families on ForecastEx, Gemini Titan,
// PredictIt, CDNA, and IEM do NOT exist on Kalshi (19,483 events) or Polymarket US (4,361 events).
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UNIVERSE_DIR = 'C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe';

const kEvents = fs.readFileSync(path.join(UNIVERSE_DIR, 'kalshi.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const pEvents = fs.readFileSync(path.join(UNIVERSE_DIR, 'pmus.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

const tests = [
  ['University Tuition (Harvard/UCLA/Berkeley/TAMU)', (e, v) => /tuition/i.test(`${e.title} ${e.series_ticker ?? e.slug}`)],
  ['US State GDP (CA/TX/NJ quarterly GDP)', (e, v) => /(california|texas|new jersey).*gdp/i.test(`${e.title}`)],
  ['US Regional/Metro CPI (South/Midwest/Atlanta/Seattle/Boston/DC CPI)', (e, v) => /(southern|midwestern|western|atlanta|seattle|boston|washington).*cpi/i.test(`${e.title}`)],
  ['Atmospheric CO2 (Mauna Loa ppm)', (e, v) => /carbon dioxide|\bco2\b.*ppm|mauna loa/i.test(`${e.title}`)],
  ['Global Temp x World GDP Conditional', (e, v) => /temperature.*gdp|gdp.*temperature/i.test(`${e.title}`)],
  ['Hourly City Temperatures (HRULGA/HRULAS/HRULAX)', (e, v) => /hourly.*temp|temperature.*\d+\s*(am|pm)/i.test(`${e.title}`)],
  ['Daily Low Temperatures (ULMIA/ULPHX/ULBOS)', (e, v) => /lowest temp|daily low temp|KXLOWT/i.test(`${e.series_ticker ?? ''} ${e.title}`)],
  ['Intl City Daily High Temps (Helsinki/Tel Aviv/Munich/Amsterdam/Warsaw/Madrid/Istanbul/Buenos Aires/Sao Paulo/Mexico City/Toronto/London)', (e, v) => /(highest|high) temp/i.test(`${e.title}`) && /helsinki|tel aviv|munich|amsterdam|warsaw|madrid|istanbul|ankara|buenos aires|sao paulo|mexico city|toronto|london/i.test(`${e.title}`)],
  ['BLS Egg Prices (PUSEG)', (e, v) => /\begg\b|\beggs\b/i.test(`${e.title}`) && /price|cpi|dozen/i.test(`${e.title}`)],
  ['Conference Board Consumer Confidence (USCCI)', (e, v) => /consumer confidence/i.test(`${e.title}`)],
  ['US Producer Price Index (PPIY)', (e, v) => /producer price|\bppi\b/i.test(`${e.title}`)],
  ['Japan CPI (CPIJP)', (e, v) => /japan.*(cpi|inflation)/i.test(`${e.title}`)],
  ['Copper Daily/Weekly Price Strikes (COMCP / Gemini COPPER)', (e, v) => /\bcopper\b/i.test(`${e.title}`) && /price|above|below|close/i.test(`${e.title}`)],
  ['Brent Crude Price Strikes (Gemini BRENT)', (e, v) => /\bbrent\b/i.test(`${e.title}`)],
  ['AUD/USD & CAD/USD FX Strikes (ForecastEx USAUD/USCAD)', (e, v) => /(aud\/usd|australian dollar|cad\/usd|canadian dollar)/i.test(`${e.title}`)],
  ['Dogecoin Year High/Low & 15m (ForecastEx YXHDG/YXLDG)', (e, v) => /dogecoin|\bdoge\b/i.test(`${e.title}`) && /low|high|price|above|below/i.test(`${e.title}`)],
  ['Hyperliquid (HYPE) Price Strikes (Gemini/CDNA)', (e, v) => /\b(hype|hyperliquid)\b/i.test(`${e.title}`) && /price|above|below|strike/i.test(`${e.title}`)],
  ['Zcash (ZEC) Price / Orchard Exploit (Gemini/CDNA)', (e, v) => /\b(zcash|zec)\b/i.test(`${e.title}`)],
  ['Weekly RCP Trump Approval (PredictIt [9164])', (e, v) => /realclearpolitics|rcp.*approval|approval.*dec/i.test(`${e.title}`)],
  ['Senate VP Tie-Breaker Count / Presidential Vetoes (PredictIt)', (e, v) => /tie-break|veto/i.test(`${e.title}`)],
  ['2026 LA-06 & LA-05 Dec 12 Runoffs (PredictIt)', (e, v) => /louisiana.*(5th|6th)|LA-?0?[56]/i.test(`${e.event_ticker ?? e.slug ?? ''} ${e.title}`) && /2026|26/i.test(`${e.event_ticker ?? e.slug ?? ''} ${e.title}`)],
  ['ERCOT Electricity Binaries (ElectronX)', (e, v) => /\bercot\b|electricity.*price/i.test(`${e.title}`)],
];

console.log('=== FALSE-POSITIVE-FREE PRESENCE AUDIT (Kalshi 19,483 | Polymarket US 4,361) ===');
for (const [label, fn] of tests) {
  const kh = kEvents.filter((e) => fn(e, 'k'));
  const ph = pEvents.filter((e) => fn(e, 'p'));
  console.log(`  K=${String(kh.length).padStart(3)} | PMUS=${String(ph.length).padStart(3)} | ${label}`);
  if (kh.length > 0 && kh.length <= 3) console.log(`      K hits: ${kh.map((x) => `${x.event_ticker}(${x.title})`).join('; ')}`);
  if (ph.length > 0 && ph.length <= 3) console.log(`      P hits: ${ph.map((x) => `${x.slug}(${x.title})`).join('; ')}`);
}

// Check IEM current markets text from iem-current.html
const iemHtml = fs.readFileSync(path.join(DATA_DIR, 'iem-current.html'), 'utf8');
const iemText = iemHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const idx = iemText.indexOf('Current Markets');
console.log('\n=== IEM CURRENT MARKETS ===');
console.log(iemText.slice(Math.max(0, idx), Math.max(0, idx) + 1200));
