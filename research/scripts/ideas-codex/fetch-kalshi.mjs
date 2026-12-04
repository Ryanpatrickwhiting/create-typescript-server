// Public inputs for the Dec 2 trade-date tape. Run once from research/, then replay offline.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { api, publicGet } from "./public-kalshi.mjs";

const dir = process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex";
const first = Date.parse("2026-12-01T22:00:00Z") / 1000;
const last = Date.parse("2026-12-02T22:00:00Z") / 1000;
mkdirSync(dir, { recursive: true });
const sources = {};

async function get(file, endpoint) {
  const path = join(dir, file);
  if (!existsSync(path)) {
    const data = await publicGet(endpoint);
    JSON.parse(data.toString());
    writeFileSync(path + ".part", data);
    renameSync(path + ".part", path);
  }
  const data = readFileSync(path);
  sources[api + endpoint] = data.length;
  console.log(file, data.length, api + endpoint);
  return JSON.parse(data);
}

for (const series of ["KXBTC15M", "KXETH15M"]) {
  const { series: s } = await get(`series-${series}.json`, `/series/${series}`);
  console.log(s.ticker, s.fee_type, s.fee_multiplier);
}
for (const series of ["KXBTC15M", "KXETH15M"]) {
  const markets = await get(`markets-${series}.json`,
    `/markets?series_ticker=${series}&status=settled&min_close_ts=${first}&max_close_ts=${last}&limit=1000`);
  if (markets.cursor) throw new Error("Incomplete market listing");
  console.log(series, markets.markets.length, "settled markets");
  const changes = await get(`series-fees-${series}.json`,
    `/series/fee_changes?series_ticker=${series}&show_historical=true`);
  console.log(series, "series fee history", JSON.stringify(changes.series_fee_change_arr));
  if (changes.series_fee_change_arr?.length !== 0) throw new Error("Review historical series fees before pricing");
}
const events = await get("event-fees.json", "/events/fee_changes?show_historical=true");
console.log("event fee history entries", events.event_fee_changes.length);
if (events.cursor || events.event_fee_changes.length) throw new Error("Review event overrides before pricing");
writeFileSync(join(dir, "kalshi-meta-sources.json"), JSON.stringify(sources, null, 2));
