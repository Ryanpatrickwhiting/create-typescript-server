import zlib from "node:zlib";
import fs from "node:fs";
const dir = process.argv[2];
const t = zlib.gunzipSync(fs.readFileSync(dir + "/sweeps.jsonl.gz")).toString("utf8");
const lines = t.split("\n").filter(Boolean);
const s = JSON.parse(lines[40]);
const e = s.entries[5];
const shallow = {};
for (const [k, v] of Object.entries(e)) {
  shallow[k] = typeof v === "object" && v !== null ? JSON.stringify(v).slice(0, 700) : v;
}
console.log(shallow);
const p = JSON.parse(fs.readFileSync(dir + "/pairs.json", "utf8"));
console.log(Object.keys(p));
for (const k of Object.keys(p)) {
  const v = p[k];
  if (Array.isArray(v)) console.log(k, "array", v.length);
  else if (typeof v !== "object") console.log(k, v);
}
const arr = p.pairs ?? p.paired ?? [];
const one = arr.find((x) => JSON.stringify(x).includes("NJITFDU")) ?? arr[0];
console.log(JSON.stringify(one, null, 1).slice(0, 6000));
