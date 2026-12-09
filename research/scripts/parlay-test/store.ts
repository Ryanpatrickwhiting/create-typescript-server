import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";

export const root = "C:/Users/Ryanp/Projects/research-ideas-data/parlay-test";
export const progressFile = "C:/Users/Ryanp/Projects/create-typescript-server/.holding/parlay-test-progress.log";
export function log(step: string, status: string) {
  appendFileSync(progressFile, new Date().toTimeString().slice(0,8) + " " + step + " " + status + "\n");
}
export async function disk(step: string) {
  const fs = await statfs("C:/", {bigint: true});
  const bytes = fs.bavail * fs.bsize;
  log(step, "free_bytes=" + bytes);
  if (bytes < 10n * 1024n ** 3n) throw Error("C: below 10.0 GiB: " + bytes);
  return String(bytes);
}
export const file = (name: string) => join(root, name);
export const has = (name: string) => existsSync(file(name));
export const names = (dir: string) => existsSync(file(dir)) ? readdirSync(file(dir)).sort() : [];
export function read<T>(name: string): T {
  const data = readFileSync(file(name));
  return JSON.parse((name.endsWith(".gz") ? gunzipSync(data) : data).toString("utf8")) as T;
}
export function lines<T>(name: string): T[] {
  return has(name) ? readFileSync(file(name), "utf8").split("\n").filter(Boolean).map(s => JSON.parse(s) as T) : [];
}
export function size(dir = root): number {
  return existsSync(dir) ? readdirSync(dir, {withFileTypes:true}).reduce((n,e) => {
    const path = join(dir,e.name);
    return n + (e.isDirectory() ? size(path) : statSync(path).size);
  }, 0) : 0;
}
let bytes: number | undefined;
function reserve(n: number) {
  bytes ??= size();
  if (bytes + n >= 200_000_000) throw Error("Data limit of 200 MB");
  bytes += n;
}
export function save(name: string, value: unknown) {
  const path = file(name);
  const json = Buffer.from(JSON.stringify(value) + "\n");
  const buf = name.endsWith(".gz") ? gzipSync(json) : json;
  const previous = existsSync(path) ? statSync(path).size : 0;
  reserve(buf.length);
  mkdirSync(join(path, ".."), {recursive:true});
  writeFileSync(path + ".tmp", buf, {flush:true});
  renameSync(path + ".tmp", path);
  bytes! -= previous;
}
export function append(name: string, value: unknown) {
  const record = JSON.stringify(value) + "\n";
  reserve(Buffer.byteLength(record));
  appendFileSync(file(name), record, {flush:true});
}
