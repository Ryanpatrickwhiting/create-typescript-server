import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { freeBytes } from "../lib/durable.js";
import { save, verifiedManifest, type Manifest, type Pair } from "./matcher.js";
import { catalog, newlyListed } from "./catalog.js";
import { snapshot } from "./books.js";
import { ROOT, K, U, PublicData, Stop, bytes, iso } from "./public.js";

export function minimumInterval(pairs: Pair[]) {
  return 1000 * Math.max(1, new Set(pairs.map(p => p.slug)).size, Math.ceil(new Set(pairs.map(p => p.ticker)).size / 99));
}

export function budgetInterval(pairs: Pair[], duration: number, remaining: number) {
  const hours = Math.max(0, Math.ceil(duration / 3600000) - 1);
  const tickers = new Set(pairs.map(p => p.ticker)).size, slugs = new Set(pairs.map(p => p.slug)).size;
  // The one-hour discovery check used fourteen public requests. Actual pagination can vary.
  // Allow a first future game when launching a multi-hour run with an empty opening universe.
  const calls = Math.max(Math.ceil(tickers / 99) + slugs, hours ? 2 : 0);
  const available = remaining - hours * 14 - tickers - Math.ceil(duration / 86400000) - 1;
  if (available <= 0)
    throw new Stop("Insufficient request budget for discovery and scoring");
  return Math.max(minimumInterval(pairs), Math.ceil(duration * calls / available));
}

async function stillListed(h: PublicData, p: Pair) {
  const { body: k } = await h.json<{
    market?: {
      ticker: string;
      status: string;
      rules_primary: string;
      rules_secondary: string;
    };
  }>(K + "/markets/" + encodeURIComponent(p.ticker));
  const { body: u } = await h.json<{
    markets?: {
      slug: string;
      status: string;
      description: string;
      gameStartTime: string;
    }[];
  }>(U + "/v1/markets?slug=" + encodeURIComponent(p.slug));
  return k.market?.ticker === p.ticker && k.market.status === "active" && k.market.rules_primary === p.evidence.kalshiPrimary &&
    k.market.rules_secondary === p.evidence.kalshiSecondary && u.markets?.some(m => m.slug === p.slug && m.status === "MARKET_STATUS_OPEN" &&
    m.description === p.evidence.pmusDescription && Date.parse(m.gameStartTime) === Date.parse(p.scheduledStart));
}

export async function main() {
  const { values } = parseArgs({ options: { out: { type: "string", default: ROOT }, pairs: { type: "string" }, ledger: { type: "string" },
      duration: { type: "string", default: "259200" }, "min-free-gb": { type: "string", default: "9" }, every: { type: "string" } } });
  const out = path.resolve(values.out!), duration = Number(values.duration) * 1000, floor = Number(values["min-free-gb"]) * 1e9;
  if (!(duration > 0 && Number.isFinite(duration) && floor >= 0 && Number.isFinite(floor)))
    throw Error("Invalid duration or disk floor");
  mkdirSync(out, { recursive: true });
  const header = path.join(out, "run.json"), lock = path.join(ROOT, "recorder.lock");
  // A stale lock requires manual inspection. Never unlink a lock another instance may just have acquired.
  writeFileSync(lock, String(process.pid), { flag: "wx" });
  try {
    if (existsSync(header))
      throw Error("Recording already exists in --out");
    const h = new PublicData(values.ledger ?? path.join(out, "requests.log"));
    function checkSpace() { if (freeBytes(out) < floor || bytes(ROOT) >= 299000000)
      throw Error("Disk floor or 300 MB project cap reached"); }
    checkSpace();
    let source = values.pairs ? undefined : await catalog(h);
    const manifest: Manifest = source ? await verifiedManifest(h, source) : JSON.parse(readFileSync(values.pairs!, "utf8"));
    if (!Array.isArray(manifest.pairs) || !Array.isArray(manifest.seenUS) || !Array.isArray(manifest.seenKalshi))
      throw Error("Incomplete opening pairs manifest");
    if (!values.pairs)
      save(path.join(out, "pairs.json"), manifest);
    const pairs = [...manifest.pairs], keys = new Set(pairs.map(p => p.ticker + "|" + p.slug));
    const us = new Set(manifest.seenUS), ks = new Set(manifest.seenKalshi);
    const every = values.every === undefined ? budgetInterval(pairs, duration, h.remaining) : Number(values.every) * 1000;
    if (!Number.isSafeInteger(every) || every < minimumInterval(pairs))
      throw Error("Cadence exceeds per-venue request capacity");
    let stopped = false;
    const stop = () => { stopped = true; };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    const started = Date.now(), end = started + duration;
    const write = (row: Record<string, unknown>) => {
      const contents = JSON.stringify(row) + "\n";
      if (bytes(ROOT) + Buffer.byteLength(contents) > 299000000)
        throw new Stop("300 MB data cap");
      appendFileSync(path.join(out, iso(Date.now()).slice(0, 10) + ".jsonl"), contents);
    };
    writeFileSync(header, JSON.stringify({ started, end, every, openingAsOf: manifest.asOf, pairs, duration, version: 1 }) + "\n", { flag: "wx" });
    let slot = 0, nextRefresh = started + 3600000, nextSpace = 0;
    const active = () => !stopped && Date.now() < end;
    let pending: Promise<void> | undefined, fatal: Error | undefined;
    async function refresh() {
      const nextSource = source ? await newlyListed(h, source) : await catalog(h);
      const m = await verifiedManifest(h, nextSource);
      const additions: Pair[] = [];
      for (const p of m.pairs) {
        if (keys.has(p.ticker + "|" + p.slug) || (ks.has(p.game) && us.has(String(p.evidence.usEvent))))
          continue;
        if (await stillListed(h, p))
          additions.push(p);
      }
      if (!active())
        return;
      for (const p of additions) {
        keys.add(p.ticker + "|" + p.slug);
        pairs.push(p);
      }
      const newlyExcluded = m.excluded.filter(e => !us.has(e.game) || (e.event && !ks.has(e.event)));
      m.seenUS.forEach(id => us.add(id));
      m.seenKalshi.forEach(id => ks.add(id));
      source = nextSource;
      write({ kind: "refresh", time: Date.now(), asOf: m.asOf, additions, excluded: newlyExcluded });
    }
    console.log(iso(started), pairs.length, "eligible pairs; fixed cadence", every, "ms");
    try {
      while (active()) {
        if (fatal)
          throw fatal;
        const now = Date.now();
        if (now >= nextSpace) {
          checkSpace();
          nextSpace = now + 1000;
        }
        if (now >= nextRefresh && !pending) {
          nextRefresh += 3600000;
          pending = refresh().catch(e => {
            if (!active())
              return;
            if (e instanceof Stop)
              fatal = e;
            write({ kind: "refresh-error", time: Date.now(), reason: String(e) });
          }).finally(() => { pending = undefined; });
        }
        const due = started + slot * every;
        if (now < due) {
          await sleep(Math.min(500, due - now, end - now));
          continue;
        }
        slot = Math.max(slot, Math.floor((now - started) / every));
        const current = slot++;
        write({ kind: "cycle", slot: current, time: now, pairs: pairs.length });
        await snapshot(h, pairs, current, s => { checkSpace(); write({ kind: "book", ...s }); }, (venue, ids, reason) => write({ kind: "error", time: Date.now(), slot: current, venue, ids, reason }), active);
      }
      if (fatal)
        throw fatal;
      write({ kind: "end", time: Date.now(), complete: !stopped && Date.now() >= end });
    }
    finally {
      h.stop();
      await pending;
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
  }
  finally {
    if (readFileSync(lock, "utf8") === String(process.pid))
      unlinkSync(lock);
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  main().catch(e => { console.error(String(e)); process.exitCode = 1; });
