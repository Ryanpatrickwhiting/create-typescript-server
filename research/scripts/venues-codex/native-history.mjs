// One complete UTC day chosen before inspecting outcomes. Match open and close to the second.
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const dir = path.resolve("C:/Users/Ryanp/Projects/research-ideas-data/codex-venues/native");
const kalshiDir = "C:/Users/Ryanp/Projects/create-typescript-server/research/data/kalshi-15m";
const start = Date.parse("2026-12-02T00:00:00Z") / 1000;
const collector = fileURLToPath(new URL("./native.mjs", import.meta.url));
const mode = process.argv[2] ?? "replay";
if (!["fetch", "replay"].includes(mode)) throw new Error("Use fetch or replay");
for (const asset of ["btc", "eth"]) {
  const series = "KX" + asset.toUpperCase() + "15M";
  const rows = readFileSync(path.join(kalshiDir, series + ".jsonl"), "utf8").trim().split(/\r?\n/).map(JSON.parse);
  const byOpen = new Map(rows.map((row) => [row.open, row]));
  const results = { scheduled: 96, joined: 0, kalshiUpOnly: 0, limitlessUpOnly: 0, bothUp: 0, bothDown: 0, volume: 0 };
  const settlementSources = {};
  const mismatches = [];
  for (let t = start; t < start + 86400; t += 900) {
    const slug = `${asset}-up-or-down-15-min-${t}`;
    const name = `history-${asset}-${t}`;
    const file = path.join(dir, name + ".json");
    if (mode === "fetch" && !existsSync(file)) {
      const child = spawnSync(process.execPath, [collector, "fetch", "limitless", "/markets/" + slug, name], { encoding: "utf8" });
      if (child.status !== 0) throw new Error("Capture stopped: " + slug + ": " + child.stderr);
      await sleep(1100);
    }
    if (!existsSync(file)) continue;
    const venue = JSON.parse(readFileSync(file, "utf8"));
    const kalshi = byOpen.get(t);
    if (!kalshi || kalshi.close !== t + 900 || !["yes", "no"].includes(kalshi.result)) continue;
    const payouts = venue.payoutNumerators?.join(",");
    if (venue.slug !== slug || Date.parse(venue.startAt) !== t * 1000 || venue.expirationTimestamp !== (t + 900) * 1000 ||
        venue.status !== "RESOLVED" || !["1,0", "0,1"].includes(payouts)) continue;
    if (!venue.description.includes('resolve to "Up"') || !venue.description.includes("60-second TWAP") ||
        !venue.description.includes("greater than or equal to")) throw new Error("Unexpected rule " + slug);
    const nativeUp = payouts === "1,0";
    if (venue.winningOutcomeIndex !== (nativeUp ? 0 : 1)) throw new Error("Payout mismatch " + slug);
    const kUp = kalshi.result === "yes";
    const source = venue.metadata?.chainlinkTwapResolution?.source ?? "unspecified";
    settlementSources[source] = (settlementSources[source] ?? 0) + 1;
    results.joined++;
    results.volume += Number(venue.volumeFormatted);
    if (nativeUp !== kUp) {
      results[kUp ? "kalshiUpOnly" : "limitlessUpOnly"]++;
      mismatches.push({ slug, ticker: kalshi.ticker, limitlessUp: nativeUp, kalshiUp: kUp,
        limitlessOpen: venue.metadata.openPrice, limitlessSettle: venue.metadata.resolvePrice,
        kalshiOpen: kalshi.strike, kalshiSettle: kalshi.settle });
    } else {
      results[kUp ? "bothUp" : "bothDown"]++;
    }
  }
  console.log(asset, results, settlementSources, mismatches);
}
