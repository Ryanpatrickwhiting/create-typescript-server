// From research/: node scripts/ideas-codex/fetch-spot.mjs [--holdout] [--inventory]
// The inventory prints one line per cached Kraken public GET, with URL, bytes and SHA-256.
// Exported JSONL: one [epoch milliseconds, USD price] per execution, in exchange order.
// Includes the first execution strictly after the requested end, proving coverage through the end.
// Numeric timestamps retain the sub-millisecond precision returned by the public JSON parser.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const flags = process.argv.slice(2);
assert(flags.every(f => f === "--inventory" || f === "--holdout"), "unexpected argument");
const holdout = flags.includes("--holdout");
const dataDir = process.env.IDEAS_DATA ?? resolve(import.meta.dirname, "../../../../research-ideas-data/codex");
const spotDir = resolve(dataDir, "spot");
const root = holdout ? join(spotDir, "holdout") : spotDir;
const pagesDir = join(root, "pages");
const manifestPath = join(root, "manifest.json");
const start = Date.parse(holdout ? "2026-12-02T20:00:00Z" : "2026-12-01T21:30:00Z");
const through = Date.parse(holdout ? "2026-12-03T21:15:00Z" : "2026-12-02T21:15:00Z");
const endpoint = "https://api.kraken.com/0/public/Trades";
const pairs = [
  { asset: "BTC", pair: "XBTUSD", key: "XXBTZUSD" },
  { asset: "ETH", pair: "ETHUSD", key: "XETHZUSD" },
];
if (flags.includes("--inventory")) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const series of manifest.series) {
    for (const page of series.pages) console.log(page.url, page.bytes, page.sha256);
    console.log(series.asset, JSON.stringify(series.summary));
  }
  process.exit(0);
}

mkdirSync(pagesDir, { recursive: true });
function diskBytes(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((n, file) => {
    const path = join(dir, file.name);
    return n + (file.isDirectory() ? diskBytes(path) : statSync(path).size);
  }, 0);
}
function save(path, data) {
  const bytes = Buffer.byteLength(data);
  if (existsSync(path) && readFileSync(path).equals(Buffer.from(data))) return;
  assert(diskBytes(spotDir) + bytes < 1_000_000_000, "spot cache budget reached");
  writeFileSync(path + ".part", data);
  renameSync(path + ".part", path);
}

async function fetchPage(url, key, cursor) {
  const path = join(pagesDir, key + "-" + cursor + ".json");
  if (existsSync(path)) return readFileSync(path);
  for (let attempt = 0; attempt < 6; attempt++) {
    await delay(1_150);
    try {
      const response = await fetch(url, {
        headers: { "user-agent": "research-readonly/1.0" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const body = Buffer.from(await response.arrayBuffer());
      const parsed = JSON.parse(body);
      if (parsed.error?.length) throw new Error(parsed.error.join(", "));
      assert(Array.isArray(parsed.result?.[key]), "missing pair result");
      save(path, body);
      return body;
    } catch (error) {
      if (attempt === 5) throw error;
      console.error("Retrying Kraken GET", error.message);
      await delay(5_000 * (attempt + 1));
    }
  }
}

// Measure how old the last available price was at each whole second during the sampled markets.
// Within the closing average also count the seconds whose price was carried more than five seconds.
function windowFreshness(trades, asset) {
  const firstOpen = Date.parse(holdout ? "2026-12-03T00:00:00Z" : "2026-12-01T22:00:00Z");
  const hoursBetween = asset === "BTC" ? 1 : 2;
  const step = 3_600_000 * hoursBetween * (holdout ? 3 : 1);
  const ages = [];
  let i = 0;
  let windows = 0;
  let closingSeconds = 0;
  let staleClosingSeconds = 0;
  for (let open = firstOpen; open + 900_000 <= through; open += step) {
    windows++;
    for (let sample = open; sample < open + 900_000; sample += 1_000) {
      while (i + 1 < trades.length && trades[i + 1][0] <= sample) i++;
      const age = sample - trades[i][0];
      assert(age >= 0);
      ages.push(age);
      if (sample >= open + 840_000) {
        closingSeconds++;
        if (age > 5_000) staleClosingSeconds++;
      }
    }
  }
  ages.sort((a, b) => a - b);
  const q = p => ages[Math.ceil(p * ages.length) - 1] / 1_000;
  return {
    windows, seconds: ages.length, medianAgeS: q(0.5), p95AgeS: q(0.95), maxAgeS: q(1),
    secondsOlderThan5s: ages.filter(age => age > 5_000).length, closingSeconds, closingSecondsOlderThan5s: staleClosingSeconds,
  };
}

function verifyOverlap(trades, asset) {
  const discoveryFile = join(spotDir, asset + "-USD.jsonl");
  if (!existsSync(discoveryFile)) return null;
  // The overlap warms up the first holdout model. No selected Dec 3 contract trades in it.
  const end = Date.parse("2026-12-02T21:15:00Z");
  const inOverlap = ([ts]) => ts >= start && ts <= end;
  const discovery = readFileSync(discoveryFile, "utf8").trim().split("\n").map(line => JSON.parse(line));
  const earlier = discovery.filter(inOverlap);
  const later = trades.filter(inOverlap);
  assert(later.length > 0);
  assert.deepEqual(later, earlier, "different executions in overlapping exports");
  return { from: new Date(start).toISOString(), through: new Date(end).toISOString(), identicalTrades: later.length };
}

async function collect({ asset, pair, key }) {
  let cursor = String(BigInt(start) * 1_000_000n);
  let lastId = null;
  let previousTs = null;
  let previousPrice = null;
  let overlapping = 0;
  let missingIds = 0;
  let maxGapMs = 0;
  const pages = [];
  const trades = [];
  do {
    const url = endpoint + "?pair=" + pair + "&since=" + cursor;
    const buffer = await fetchPage(url, key, cursor);
    const { result } = JSON.parse(buffer);
    const rows = result[key];
    const next = result.last;
    assert(typeof next === "string" && BigInt(next) > BigInt(cursor) && rows.length > 0, "cursor stalled");
    pages.push({
      url, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex"),
      rows: rows.length, firstId: rows[0][6], lastId: rows.at(-1)[6],
    });
    for (const row of rows) {
      const price = Number(row[0]);
      const ts = row[2] * 1_000;
      const id = row[6];
      assert(Number.isFinite(price) && price > 0 && Number.isFinite(ts) && Number.isSafeInteger(id), "invalid trade");
      if (id === lastId) {
        assert.equal(ts, previousTs, "overlapping ID has conflicting time");
        assert.equal(price, previousPrice, "overlapping ID has conflicting price");
        overlapping++;
        continue;
      }
      if (lastId !== null) {
        assert(id > lastId && ts >= previousTs, "nonmonotonic Kraken tape");
        missingIds += id - lastId - 1;
      }
      const includeWitness = trades.length > 0 && trades.at(-1)[0] <= through;
      if (ts >= start && (ts <= through || includeWitness)) {
        if (trades.length) maxGapMs = Math.max(maxGapMs, ts - trades.at(-1)[0]);
        trades.push([ts, price]);
      }
      lastId = id;
      previousTs = ts;
      previousPrice = price;
    }
    cursor = next;
    if (pages.length % 25 === 0) console.log(asset, pages.length, new Date(previousTs).toISOString());
  } while (previousTs <= through);
  assert(trades.length >= 2 && trades[0][0] < start + 60_000, "unexpected start of coverage");
  assert(trades.at(-2)[0] <= through && trades.at(-1)[0] > through, "missing coverage witness beyond final fixing");
  assert.equal(missingIds, 0, "noncontiguous exchange trade IDs");
  const output = join(root, asset + "-USD.jsonl");
  save(output, trades.map(pair => JSON.stringify(pair)).join("\n") + "\n");
  const summary = {
    trades: trades.length, from: new Date(trades[0][0]).toISOString(), to: new Date(trades.at(-1)[0]).toISOString(),
    through: new Date(through).toISOString(), firstTradeAfterThroughMs: trades.at(-1)[0],
    maxGapMs, missingIds, duplicateBoundaryRowsExcluded: overlapping,
    pages: pages.length, responseBytes: pages.reduce((n, p) => n + p.bytes, 0), outputBytes: statSync(output).size,
    windowFreshness: windowFreshness(trades, asset),
  };
  if (holdout) summary.overlapWithDiscovery = verifyOverlap(trades, asset);
  console.log(asset, JSON.stringify(summary));
  return { asset, pair, summary, pages };
}

const manifest = {
  requestedFrom: new Date(start).toISOString(), requestedThrough: new Date(through).toISOString(),
  source: endpoint, schema: "[unixTimeMs, priceUsd] per Kraken trade; inclusive requested range plus first trade strictly after cutoff; ascending time and pair-local trade ID",
  series: [],
};
for (const pair of pairs) manifest.series.push(await collect(pair));
save(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
