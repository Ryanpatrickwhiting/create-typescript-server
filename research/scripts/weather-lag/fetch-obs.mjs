// Read-only: routine METAR and SPECI reports for the sample's stations from the Iowa Environmental Mesonet archive.
// Usage: node scripts/weather-lag/fetch-obs.mjs <data dir> <first date> <last date>
// Reads <data dir>/series.json and writes <data dir>/obs/<station>.csv (columns: station, valid (UTC), metar).
// report_type 3 is the routine hourly report and 4 is a special; five-minute data (type 1) is not requested.
import fs from "node:fs";
import path from "node:path";

const [dir, first, last] = process.argv.slice(2);
if (!dir || !first || !last) throw new Error("usage: fetch-obs.mjs <data dir> <first date> <last date>");
fs.mkdirSync(path.join(dir, "obs"), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stations = [...new Set(JSON.parse(fs.readFileSync(path.join(dir, "series.json"), "utf8"))
  .filter((s) => s.event).map((s) => (s.rules_primary ?? "").match(/\(CLI([A-Z]{3})\)/)?.[1]).filter(Boolean))].sort();
const a = new Date(`${first}T00:00:00Z`); a.setUTCDate(a.getUTCDate() - 1);
const b = new Date(`${last}T00:00:00Z`); b.setUTCDate(b.getUTCDate() + 2);
const q = (d, n) => `year${n}=${d.getUTCFullYear()}&month${n}=${d.getUTCMonth() + 1}&day${n}=${d.getUTCDate()}`;
console.log("stations", stations.length, stations.join(" "));
for (const st of stations) {
  const file = path.join(dir, "obs", `${st}.csv`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) { console.log(st, "cached"); continue; }
  const url = `https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=${st}&data=metar&${q(a, 1)}&${q(b, 2)}&tz=Etc%2FUTC&format=onlycomma&latlon=no&elev=no&missing=M&trace=T&direct=no&report_type=3&report_type=4`;
  let done = false;
  for (let attempt = 0; attempt < 4 && !done; attempt++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "research-readonly/1.0" } });
      const text = await r.text();
      if (!r.ok || !text.startsWith("station,")) { console.log(st, "HTTP", r.status, text.slice(0, 120).replace(/\s+/g, " ")); await sleep(15_000); continue; }
      fs.writeFileSync(file, text);
      console.log(st, "rows", text.trim().split("\n").length - 1);
      done = true;
    } catch (e) { console.log(st, "error", String(e.message ?? e)); await sleep(15_000); }
  }
  if (!done) console.log(st, "FAILED; skipped");
  await sleep(3000);
}
