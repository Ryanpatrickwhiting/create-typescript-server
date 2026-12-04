// Frozen Dec 3 inputs for the US derivatives comparisons. Existing files are replayed.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { root } from "./capture.mjs";

const dir = join(root, "us");
await mkdir(dir, { recursive: true });
const occ = "https://marketdata.theocc.com";
const swapName = "CFTC_CUMULATIVE_RATES_2026_12_03.zip";
const files = [
  [swapName, "https://pddata.dtcc.com/ppd/api/report/cumulative/cftc/" + swapName],
  ["nyfed-effr.json", "https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=2026-11-25&endDate=2026-12-03&type=rate"],
  ["occ-index-pr-20261203.txt", occ + "/flex-reports?reportType=PR&optionType=I&reportDate=20261203"],
  ["occ-index-oi-20261203.txt", occ + "/flex-reports?reportType=OI&optionType=I&reportDate=20261203"],
  ["occ-vol-XSPBW-20261203.csv", occ + "/volume-query?reportDate=20261203&format=csv&volumeQueryType=O&symbolType=O&symbol=XSPBW&reportType=D&accountType=ALL&productKind=ALL&porc=BOTH"],
];
// Full sessions in the two trading weeks before Dec 4. The half-day Nov 27 and Dec 4's
// then-unpublished OCC marks are excluded. These are reference files, not quote-table data.
for (const date of ["20261123","20261124","20261125","20261130","20261201","20261202","20261203"]) {
  if (date !== "20261203") {
    files.push([`occ-index-pr-${date}.txt`, occ + "/flex-reports?reportType=PR&optionType=I&reportDate=" + date]);
  }
  const xlsx = `cone_options_rpt_flex_executions_late_${date}.xlsx`;
  files.push([xlsx, "https://cdn.cboe.com/resources/us/options/market-statistics/flex-trade-reports/cone/" + xlsx]);
}
const manifest = [];
for (const [name, url] of files) {
  const file = join(dir, name);
  let data;
  try {
    data = await readFile(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await delay(1200);
    const response = await fetch(url, {
      credentials: "omit", redirect: "error",
      headers: { "User-Agent": "research-readonly/1.0" }, signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}; stopped`);
    data = Buffer.from(await response.arrayBuffer());
    if (data.length > 30_000_000) throw new Error("Unexpected download size");
    await writeFile(file, data, { flag: "wx" });
  }
  manifest.push({ name, url, bytes: data.length });
}
await writeFile(join(dir, "download-manifest.json"), JSON.stringify(manifest, null, 2));
console.table(manifest);
