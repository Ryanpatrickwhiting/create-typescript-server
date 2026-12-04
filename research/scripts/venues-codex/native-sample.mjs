import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

// Bracket one coordinated Kalshi snapshot. A duplicate tag fails instead of overwriting.
const [iso, tag, mode = "long"] = process.argv.slice(2);
const anchor = Date.parse(iso);
if (!Number.isFinite(anchor) || !/^[\w-]+$/.test(tag ?? "") || anchor - 8000 < Date.now()) {
  throw new Error("Usage: native-sample.mjs <future-UTC-at-least-8s-ahead> <unique-tag>");
}
const collector = fileURLToPath(new URL("./native.mjs", import.meta.url));
async function capture(venue, endpoint, name) {
  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [collector, "fetch", venue, endpoint, name], { stdio: "inherit" });
    p.on("error", reject);
    p.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`capture failed ${name}`)));
  });
}
async function pauseUntil(ms) {
  await sleep(Math.max(0, ms - Date.now()));
}
async function myriad() {
  for (const [round, offset] of [["pre", -7500], ["post", 300]]) {
    await pauseUntil(anchor + offset);
    for (const [team, id] of [["cin", 2962], ["clt", 2960]]) {
      for (const [side, idSide] of [["yes", 0], ["no", 1]]) {
        await capture("myriad", `/markets/${id}/orderbook?network_id=56&outcome=${idSide}`,
          `myriad-${team}-${side}-${tag}-${round}`);
        await sleep(1100);
      }
    }
  }
}
async function limitless() {
  for (const [round, offset] of [["pre", -1500], ["post", 1300]]) {
    await pauseUntil(anchor + offset);
    await capture("limitless", "/markets/will-trump-acquire-greenland-before-2027-1768930762585/orderbook",
      `limitless-greenland-${tag}-${round}`);
    await sleep(1100);
  }
}
async function crypto() {
  const openSeconds = Math.floor(anchor / 900000) * 900;
  for (const [round, offset] of [["pre", -3500], ["post", 200]]) {
    await pauseUntil(anchor + offset);
    for (const asset of ["btc", "eth"]) {
      const slug = `${asset}-up-or-down-15-min-${openSeconds}`;
      await capture("limitless", `/markets/${slug}/orderbook`, `limitless-${asset}-${tag}-${round}`);
      await sleep(1100);
    }
  }
}
if (!["long", "crypto"].includes(mode)) throw new Error("Unknown sample mode");
const results = await Promise.allSettled(mode === "crypto" ? [crypto()] : [myriad(), limitless()]);
for (const result of results) {
  if (result.status === "rejected") {
    console.error(result.reason);
    process.exitCode = 1;
  }
}
