// Read-only: look at the settlement source page and Kalshi's historical cutoff. No trade tape, no settled outcome.
// Usage: node scripts/weather-lag/probe-source.mjs <out dir>
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2];
const UA = { "user-agent": "research-readonly/1.0" };
for (const [name, url] of [
  ["cutoff.json", "https://api.elections.kalshi.com/trade-api/v2/historical/cutoff"],
  ["weather-kalshi.html", "https://weather.com/kalshi"],
]) {
  try {
    const r = await fetch(url, { headers: UA, redirect: "follow" });
    const text = await r.text();
    fs.writeFileSync(path.join(out, name), text);
    console.log(name, "HTTP", r.status, "bytes", text.length, "final url", r.url);
    if (name.endsWith(".json")) console.log(text.slice(0, 600));
    else {
      const plain = text.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      console.log(plain.slice(0, 3000));
    }
  } catch (e) { console.log(name, "failed:", String(e.message ?? e)); }
}
