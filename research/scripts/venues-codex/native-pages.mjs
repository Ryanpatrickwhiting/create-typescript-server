// Extract the public, server-rendered text. The page does not display executable books.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
const dir = path.resolve("C:/Users/Ryanp/Projects/research-ideas-data/codex-venues/native");
const [kind, label, when] = process.argv.slice(2);
const sources = {
  fed: "https://predict.fun/market/fed-decision-in-december-20260729232808632",
  about: "https://predict.fun/about",
  outcome: "https://outcome.xyz",
};
if (!Object.hasOwn(sources, kind) || !/^[\w-]+$/.test(label ?? "")) throw new Error("Use fed|about|outcome <tag> [UTC time]");
if (when) {
  const ms = Date.parse(when);
  if (!Number.isFinite(ms)) throw new Error("Invalid UTC time");
  await sleep(Math.max(ms - Date.now(), 0));
}
const url = sources[kind];
const started = new Date().toISOString();
const response = await fetch(url, { headers: { "user-agent": "research-readonly/1.0" },
  redirect: "error", signal: AbortSignal.timeout(25000) });
if (!response.ok) throw new Error(`Reading stopped at ${response.status}`);
const body = await response.text();
const ended = new Date().toISOString();
const visible = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
let result;
if (kind === "fed") {
  const table = visible.match(/Fed Decision in December\? Total Vol ([\s\S]*?)Order Book Chart/)?.[0];
  if (!table) throw new Error("Page table not found");
  const rows = [...table.matchAll(/(50\+ bps decrease|25 bps decrease|No change|25 bps increase|50\+ bps increase) Total Vol \$([\d,]+) \d+ \/hr (\d+(?:\.\d+)?) %/g)]
    .map(([, outcome, volume, percent]) => ({ outcome, volume: Number(volume.replaceAll(",", "")), percent: Number(percent) }));
  if (rows.length !== 5) throw new Error("Missing displayed outcome");
  result = { eventVolume: Number(table.match(/Total Vol \$([\d,]+)/)[1].replaceAll(",", "")), rows,
    executableQuote: visible.match(/Price Shares Total Last : [^ ]+ Spread : [^ ]+/)?.[0] ?? null };
} else if (kind === "outcome") {
  const titleToVolume = {};
  for (const [name, pattern] of [["NBA", /2026\/2027 NBA winner.{0,180}?\$(\d+(?:\.\d+)?[MK]) Vol\./],
    ["UEFA", /2026\/2027 UEFA Champions League winner.{0,180}?\$(\d+(?:\.\d+)?[MK]) Vol\./]]) {
    const matched = visible.match(pattern);
    if (!matched) throw new Error("Missing tournament volume for " + name);
    titleToVolume[name] = matched[1];
  }
  result = { faceVolume: titleToVolume };
} else {
  const stats = visible.match(/\$([\d,]+) Total volume \$([\d,]+) 30d volume/i);
  if (!stats) throw new Error("Public totals not found");
  result = { totalVolume: Number(stats[1].replaceAll(",", "")), rolling30DayVolume: Number(stats[2].replaceAll(",", "")) };
}
const data = JSON.stringify(result, null, 2);
const name = kind === "outcome" ? `outcome-${label}` : `predict-${kind}-${label}`;
await mkdir(dir, { recursive: true });
const meta = { url, started, ended, status: response.status, downloadBytes: Buffer.byteLength(body),
  bytes: Buffer.byteLength(data), headers: Object.fromEntries(["date", "age", "cache-control", "x-vercel-cache", "last-modified"].map((k) => [k, response.headers.get(k)])) };
await writeFile(path.join(dir, name + ".json"), data, { flag: "wx" });
await writeFile(path.join(dir, name + ".meta.json"), JSON.stringify(meta, null, 2), { flag: "wx" });
console.log(meta, result);
