// Inspect Kalshi series schema & rank top-volume Politics/World/Economics series by federal source.
// Also check ACWI vs SAGP and inspect OIRA/House LDA/House FD PTR lag.
import fs from "node:fs";
import path from "node:path";

const DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
const k = JSON.parse(fs.readFileSync(path.join(DIR, "kalshi-series-pwe.json"), "utf8"));

const all = [
  ...(k.series.Politics || []),
  ...(k.series.World || []),
  ...(k.series.Economics || []),
];
console.log("Sample raw series keys:", Object.keys(all[0]));
console.log("Sample raw series:", JSON.stringify(all[0], null, 2));

const volOf = (s) => Number(s.volume_fp ?? s.volume ?? 0);

// Top 30 overall by volume across P/W/E
const sorted = [...all].sort((a, b) => volOf(b) - volOf(a));
console.log("\n=== TOP 35 SERIES BY VOLUME (Politics / World / Economics) ===");
for (const s of sorted.slice(0, 35)) {
  const srcs = (s.settlement_sources || []).map((x) => x.name).slice(0, 3).join("; ");
  console.log(`${s.category.padEnd(10)} ${s.ticker.padEnd(28)} vol=${String(Math.round(volOf(s))).padStart(12)} | ${s.title.slice(0, 58)} | ${srcs}`);
}

// Bucket by exact official government source domain/name
const govBuckets = {
  "U.S. Senate (Confirmations & Roll Calls)": (s) =>
    /senate\.gov|u\.s\. senate/i.test(JSON.stringify(s.settlement_sources)) || /confirm|nominee|kxvot|kxsenate|kxnom|kxchair/i.test(`${s.ticker} ${s.title}`),
  "Congress / House / Bills & Shutdowns": (s) =>
    /congress\.gov|house\.gov|library of congress|omb|office of management/i.test(JSON.stringify(s.settlement_sources)) || /shutdown|bill|pass.*house|pass.*senate|ndaa|reconciliation|continuing resolution|debt.*ceiling/i.test(`${s.ticker} ${s.title}`),
  "White House / Federal Register / EOs & Tariffs": (s) =>
    /whitehouse\.gov|federalregister\.gov|ustr\.gov|ofac/i.test(JSON.stringify(s.settlement_sources)) || /executive order|tariff|sanction|pardon|national emergency/i.test(`${s.ticker} ${s.title}`),
  "Regulatory Agencies (FDA / SEC / FCC / FTC / DOJ / EPA)": (s) =>
    /fda\.gov|sec\.gov|fcc\.gov|ftc\.gov|justice\.gov|epa\.gov|antitrust/i.test(JSON.stringify(s.settlement_sources)) || /\bfda\b|\bsec\b|\bfcc\b|\bftc\b|antitrust|drug approv|schedule iii/i.test(`${s.ticker} ${s.title}`),
  "Federal Reserve / BLS / BEA / Treasury Macro": (s) =>
    /federalreserve\.gov|bls\.gov|bea\.gov|treasury\.gov/i.test(JSON.stringify(s.settlement_sources)),
  "Supreme Court / Federal Courts (SCOTUS / PACER / CourtListener)": (s) =>
    /supremecourt\.gov|courtlistener|pacer/i.test(JSON.stringify(s.settlement_sources)) || /scotus|supreme court|indict|convict|ruling/i.test(`${s.ticker} ${s.title}`),
  "Federal Contracts & Procurement (DoD / FAA / NASA / HHS)": (s) =>
    /defense\.gov|war\.gov|usaspending|fpds|sam\.gov/i.test(JSON.stringify(s.settlement_sources)) || /\bcontract\b|pentagon.*award|starlink.*faa|l3harris|moderna.*contract|nasa.*contract/i.test(`${s.ticker} ${s.title}`),
};

const mapped = {};
for (const [label, fn] of Object.entries(govBuckets)) {
  const hits = all.filter(fn).sort((a, b) => volOf(b) - volOf(a));
  const withVol = hits.filter((x) => volOf(x) > 0);
  const totalVol = hits.reduce((acc, x) => acc + volOf(x), 0);
  mapped[label] = {
    totalSeries: hits.length,
    seriesWithVolume: withVol.length,
    totalVolume: Math.round(totalVol),
    top12: hits.slice(0, 12).map((s) => ({
      ticker: s.ticker,
      category: s.category,
      title: s.title,
      volume: Math.round(volOf(s)),
      sources: (s.settlement_sources || []).map((x) => x.name),
    })),
  };
  console.log(`\n=== ${label} (${hits.length} series, ${withVol.length} w/ vol, sum=${Math.round(totalVol).toLocaleString()}) ===`);
  for (const r of mapped[label].top12.slice(0, 10)) {
    console.log(`  [${r.category.slice(0,4)}] ${r.ticker.padEnd(28)} vol=${String(r.volume).padStart(11)} | ${r.title.slice(0, 56)} | ${r.sources.slice(0,2).join(", ")}`);
  }
}

fs.writeFileSync(path.join(DIR, "kalshi-gov-source-map.json"), JSON.stringify(mapped, null, 2), "utf8");
