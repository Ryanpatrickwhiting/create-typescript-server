// Capture the anonymous, public market-data endpoints used in the venue comparison.
// Run from research/. Supply a fresh capture name for every book sample.
import { mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

const folder = path.resolve("C:/Users/Ryanp/Projects/research-ideas-data/codex-venues/native");
const origins = {
  limitless: "https://api.limitless.exchange",
  myriad: "https://api-v2.myriadprotocol.com",
};
const [action, venue, endpoint, name] = process.argv.slice(2);
if (action === "fetch") {
  if (!origins[venue] || !/^\/markets(?:[/?]|$)/.test(endpoint) || !/^[\w-]+$/.test(name)) {
    throw new Error("Usage: fetch <limitless|myriad> /markets/... <capture-name>");
  }
  const url = new URL(endpoint, origins[venue]);
  if (url.origin !== origins[venue]) throw new Error("Unknown venue origin");
  await mkdir(folder, { recursive: true });
  const started = new Date().toISOString();
  const response = await fetch(url, {
    headers: { "user-agent": "research-readonly/1.0", accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(25000),
  });
  const body = await response.text();
  const ended = new Date().toISOString();
  const meta = {
    url: url.href, started, ended, status: response.status,
    headers: Object.fromEntries(["date", "age", "cache-control", "last-modified", "cf-cache-status"]
      .map((key) => [key, response.headers.get(key)])),
    bytes: Buffer.byteLength(body),
  };
  console.log(meta);
  if (!response.ok) throw new Error(`HTTP ${response.status}: reading stopped`);
  JSON.parse(body);
  await writeFile(path.join(folder, name + ".json"), body, { flag: "wx" });
  await writeFile(path.join(folder, name + ".meta.json"), JSON.stringify(meta, null, 2), { flag: "wx" });
} else if (action === "manifest") {
  let total = 0;
  let downloaded = 0;
  for (const file of (await readdir(folder)).filter((n) => n.endsWith(".meta.json")).sort()) {
    const meta = JSON.parse(await readFile(path.join(folder, file), "utf8"));
    const raw = file.replace(".meta.json", ".json");
    const size = (await stat(path.join(folder, raw))).size;
    if (size !== meta.bytes) throw new Error("Size changed: " + raw);
    total += size;
    downloaded += meta.downloadBytes ?? size;
    console.log(raw, "archived", size, "downloaded", meta.downloadBytes ?? size, meta.ended, meta.url);
  }
  console.log("total archived body bytes", total, "total downloaded body bytes", downloaded);
} else {
  throw new Error("Use fetch or manifest");
}
