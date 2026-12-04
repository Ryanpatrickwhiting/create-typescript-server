// Inventory downloaded source bodies. Metadata and derived analyses are not source downloads.
import { readFile, writeFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { root } from "./capture.mjs";

const entries = [], counted = new Set();
const fileName = absolute => path.relative(root, absolute).split(path.sep).join("/");
async function add(relative, url, bytes, bulk) {
  if (counted.has(relative)) throw new Error("Duplicate source in inventory: " + relative);
  if (!/^https:\/\//.test(url) || !Number.isSafeInteger(bytes) || bytes < 0) throw new Error("Invalid source: " + relative);
  counted.add(relative);
  entries.push({ relative, url, bytes, bulk });
}
for (const [folder, file] of [["us", "download-manifest.json"], ["history", "tardis-manifest.json"]]) {
  const list = JSON.parse(await readFile(path.join(root, folder, file), "utf8"));
  for (const item of list) {
    const name = item.name ?? item.file;
    if (!name) continue;
    if ((await stat(path.join(root, folder, name))).size !== item.bytes) throw new Error("Length mismatch: " + name);
    await add(folder + "/" + name, item.url, item.bytes, true);
  }
}
let diskBytes = 0, diskFiles = 0;
async function walk(dir) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) { await walk(file); continue; }
    if (!item.isFile() || item.name === "source-downloads.tsv") continue;
    const bytes = (await stat(file)).size;
    diskBytes += bytes;
    diskFiles++;
    if (path.dirname(file) === path.join(root, "cdna") && /^\d{8}_(dailybulletin|timeandsales|tradingResults)\.pdf$/.test(item.name)) {
      await add(fileName(file), "https://s3.amazonaws.com/market-data-prod.nadex.com/" + item.name, bytes, true);
    } else if (item.name.endsWith(".meta.json")) {
      const data = JSON.parse(await readFile(file, "utf8"));
      if (data.status !== 200) continue;
      const body = file.replace(/\.meta\.json$/, ".json");
      if ((await stat(body)).size !== data.bytes) throw new Error("Length mismatch: " + fileName(body));
      const transfer = data.downloadBytes ?? data.bytes;
      // Include the chain, multi-product catalog and full catalog GETs in the bulk report.
      // Individual paginated trade requests, market records and BBOs still appear in the complete TSV.
      const bulk = transfer >= 1000000 || /\/get_book_summary_by_currency\?|\/prod\/product\/(specs|data)\/|\/stats\/trailing\/all-products|\/markets\/active\?|\/markets\?(.*limit=(89|100)|pagination)/.test(data.url);
      await add(fileName(body), data.url, transfer, bulk);
    }
  }
}
await walk(root);
entries.sort((a,b) => a.relative.localeCompare(b.relative, "en"));
if (process.argv.includes("--index")) {
  const tsv = ["archive_path\tdownload_bytes\turl", ...entries.map(r => [r.relative, r.bytes, r.url].join("\t"))].join("\n") + "\n";
  await writeFile(path.join(root, "source-downloads.tsv"), tsv);
}
if (process.argv.includes("--bulk")) {
  console.log("| Archived source | Download bytes |");
  console.log("|---|---:|");
  for (const r of entries.filter(r => r.bulk)) console.log("| [" + r.relative + "](" + r.url + ") | " + r.bytes.toLocaleString("en-US") + " |");
} else if (process.argv.includes("--all")) {
  for (const r of entries) console.log([r.relative,r.bytes,r.url].join("\t"));
} else {
  console.log({sourceRequests: entries.length, bulkFiles: entries.filter(r=>r.bulk).length,
    sourceBytes: entries.reduce((s,r)=>s+r.bytes,0), evidenceFilesExcludingIndex: diskFiles, archiveBytesExcludingIndex: diskBytes});
}
