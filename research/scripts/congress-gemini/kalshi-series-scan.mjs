// Read-only Kalshi public series scan for Politics, World, and Economics.
// Observes >= 650 ms pacing between requests and 6 s backoff on HTTP 429.
// Never authenticates, never places orders.
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
fs.mkdirSync(OUT_DIR, { recursive: true });

const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const UA = "research-readonly/1.0";
const MIN_DELAY_MS = 650;
let lastReq = 0;

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function kalshiGet(urlPath) {
  const wait = MIN_DELAY_MS - (Date.now() - lastReq);
  if (wait > 0) await sleep(wait);
  for (let attempt = 1; attempt <= 5; attempt++) {
    lastReq = Date.now();
    const res = await fetch(`${BASE}${urlPath}`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (res.status === 429) {
      console.warn(`HTTP 429 on ${urlPath}, waiting 6000ms (attempt ${attempt})`);
      await sleep(6000);
      continue;
    }
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`HTTP ${res.status} on ${urlPath}: ${txt.slice(0, 200)}`);
    }
    return res.json();
  }
  throw new Error(`Exceeded retries on ${urlPath}`);
}

async function main() {
  const categories = ["Politics", "World", "Economics"];
  const allByCat = {};
  for (const cat of categories) {
    console.log(`Fetching series for category=${cat}...`);
    const data = await kalshiGet(`/series?category=${encodeURIComponent(cat)}&include_volume=true`);
    const list = data.series ?? [];
    allByCat[cat] = list;
    console.log(`  -> ${list.length} series in ${cat}`);
  }
  const cutoff = await kalshiGet("/historical/cutoff");
  const out = {
    fetchedAt: new Date().toISOString(),
    historicalCutoff: cutoff,
    counts: Object.fromEntries(categories.map((c) => [c, allByCat[c].length])),
    series: allByCat,
  };
  const outPath = path.join(OUT_DIR, "kalshi-series-pwe.json");
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2), "utf8");
  console.log(`Saved to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
