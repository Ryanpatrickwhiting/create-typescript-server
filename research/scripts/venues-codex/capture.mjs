// Save the original response and timing metadata separately for offline replay.
// Only public GET market-data paths are allowed.
import { createWriteStream } from "node:fs";
import { link, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const root = process.env.VENUE_DATA_DIR ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex-venues";
export const kalshi = "https://api.elections.kalshi.com/trade-api/v2";
export const deribit = "https://www.deribit.com/api/v2/public";
const allow = [
  /^https:\/\/api\.elections\.kalshi\.com\/trade-api\/v2\/(markets|series|events)(?:[/?]|$)/,
  /^https:\/\/www\.deribit\.com\/api\/v2\/public\/get_(book_summary_by_currency|order_book|instrument|index_price|delivery_prices)\?/,
  /^https:\/\/markets\.newyorkfed\.org\/api\/rates\/secured\/sofr\/last\/1\.json$/,
  /^https:\/\/bitnomial\.com\/exchange\/api\/(v1\/prod\/product\/(specs|data)\/\?active=true|web\/market\/stats\/trailing\/all-products)$/,
  /^https:\/\/api\.gemini\.com\/v1\/prediction-markets\/events(?:[/?]|$)/,
  /^https:\/\/api\.gemini\.com\/v1\/book\/GEMI-FED261211-[A-Z0-9]+\?limit_bids=10&limit_asks=10$/,
];
const last = new Map();

// Publish a complete market report once. A failed transfer leaves an earlier
// archive intact, and concurrent replays can share the published copy.
export async function cdnaReport(target, url) {
  const filename = path.basename(target);
  if (!/^\d{8}_(dailybulletin|timeandsales|tradingResults)\.pdf$/.test(filename) ||
      url !== "https://s3.amazonaws.com/market-data-prod.nadex.com/" + filename) {
    throw new Error("Unknown CDNA market report");
  }
  try {
    await stat(target);
    return;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await delay(1200);
  const response = await fetch(url, { headers: { "User-Agent": "research-readonly/1.0" },
    credentials: "omit", redirect: "error", signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(filename + " HTTP " + response.status);
  const temp = target + "." + randomUUID() + ".part";
  try {
    await pipeline(response.body, createWriteStream(temp, { flags: "wx" }));
    try {
      await link(temp, target);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  } finally {
    await rm(temp, { force: true });
  }
}

export async function capture(dir, name, url) {
  if (!allow.some(pattern => pattern.test(url))) throw new Error("Unexpected data endpoint");
  const host = new URL(url).hostname;
  const interval = host.includes("kalshi") ? 650 : 1100;
  await mkdir(dir, { recursive: true });
  for (let attempt = 0; attempt <= 1; attempt++) {
    await delay(Math.max(0, (last.get(host) ?? 0) + interval - Date.now()));
    const start = Date.now();
    const response = await fetch(url, {
      headers: { "User-Agent": "research-readonly/1.0" },
      signal: AbortSignal.timeout(20000), redirect: "error", credentials: "omit",
    });
    const body = Buffer.from(await response.arrayBuffer());
    last.set(host, Date.now());
    const meta = {
      name, url, request: new Date(start).toISOString(), received: new Date().toISOString(),
      status: response.status, bytes: body.length, date: response.headers.get("date"),
      age: response.headers.get("age"), cache: response.headers.get("cache-control"),
      lastModified: response.headers.get("last-modified"),
    };
    const file = path.join(dir, name + (attempt === 0 && response.status === 429 ? "-limited" : ""));
    await writeFile(file + ".meta.json", JSON.stringify(meta, null, 2), { flag: "wx" });
    if (response.ok) {
      await writeFile(file + ".json", body, { flag: "wx" });
      return { body: JSON.parse(body), meta };
    }
    if (response.status === 429 && attempt === 0) {
      await delay(Math.max(6000, Number(response.headers.get("retry-after") ?? 0) * 1000));
    } else {
      throw new Error(`${name} HTTP ${response.status}`);
    }
  }
}
