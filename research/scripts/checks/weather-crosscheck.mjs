// Read-only: compare the archive's METAR rows with api.weather.gov observations for the same station and day.
// Usage: node weather-crosscheck.mjs <data dir> <station e.g. KNYC> <yyyy-mm-dd>
import fs from "node:fs";
import path from "node:path";
const [dir, station, date] = process.argv.slice(2);
const start = `${date}T06:00:00Z`;
const endD = new Date(`${date}T06:00:00Z`); endD.setUTCDate(endD.getUTCDate() + 1);
const url = `https://api.weather.gov/stations/${station}/observations?start=${encodeURIComponent(start)}&end=${encodeURIComponent(endD.toISOString())}&limit=500`;
const r = await fetch(url, { headers: { "user-agent": "research-readonly/1.0", accept: "application/geo+json" } });
if (!r.ok) { console.log("api.weather.gov HTTP", r.status, (await r.text()).slice(0, 200)); process.exit(0); }
const j = await r.json();
const nws = new Map();
for (const f of j.features ?? []) {
  const p = f.properties;
  nws.set(p.timestamp.slice(0, 16), { c: p.temperature?.value, raw: p.rawMessage ?? "" });
}
console.log("api.weather.gov observations:", nws.size);
const rows = fs.readFileSync(path.join(dir, "obs", `${station.slice(1)}.csv`), "utf8").split(/\r?\n/).slice(1).filter(Boolean)
  .map((l) => { const a = l.indexOf(","), b = l.indexOf(",", a + 1); return { valid: l.slice(a + 1, b).replace(" ", "T"), metar: l.slice(b + 1) }; })
  .filter((x) => x.valid >= start.slice(0, 16) && x.valid < endD.toISOString().slice(0, 16));
let both = 0, sameRaw = 0, tempDiff = 0, onlyArchive = 0;
for (const x of rows) {
  const n = nws.get(x.valid);
  if (!n) { onlyArchive++; continue; }
  both++;
  if (n.raw && n.raw.trim() === x.metar.trim()) sameRaw++;
  const t = x.metar.match(/\sT([01])(\d{3})[01]\d{3}/);
  if (t && n.c !== null && n.c !== undefined && Math.abs((t[1] === "1" ? -1 : 1) * Number(t[2]) / 10 - n.c) > 0.051) tempDiff++;
}
const archiveTimes = new Set(rows.map((x) => x.valid));
const onlyNws = [...nws.keys()].filter((k) => !archiveTimes.has(k));
console.log(JSON.stringify({ archiveRows: rows.length, inBoth: both, identicalRawText: sameRaw, temperatureDiffers: tempDiff, onlyInArchive: onlyArchive, onlyInNws: onlyNws.length }));
console.log("only in api.weather.gov (first 8):", onlyNws.sort().slice(0, 8).join(", "));
