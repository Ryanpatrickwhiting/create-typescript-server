import { createReadStream, existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { createInterface } from "node:readline";
import { gzipSync, gunzipSync } from "node:zlib";
import path from "node:path";
import { parseArgs } from "node:util";
import { frames, result, evaluate, offer, distribution, type TapePrint } from "./rules.js";
import { kalshiTape, usTape, tapeDates } from "./tape.js";
import { PublicData, ROOT, Stop, bytes } from "./public.js";
import { type Pair, save } from "./matcher.js";
import type { Snapshot } from "./books.js";
interface Run {
  started: number;
  end: number;
  every: number;
  pairs: Pair[];
  duration: number;
  version: number;
}

async function recording(out: string) {
  const run: Run = JSON.parse(readFileSync(path.join(out, "run.json"), "utf8"));
  if (run.version !== 1 || run.end - run.started !== run.duration)
    throw Error("Invalid run manifest");
  const pairs = [...run.pairs], bookMap = new Map<string, Snapshot[]>(), cycleTimes: number[] = [];
  let completed = false;
  for (const file of readdirSync(out).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort()) {
    const lines = createInterface({ input: createReadStream(path.join(out, file)), crlfDelay: Infinity });
    for await (const line of lines) {
      const row = JSON.parse(line);
      if (row.kind === "end")
        completed = row.complete && row.time >= run.end;
      if (row.kind === "refresh" && row.time < run.end)
        pairs.push(...row.additions);
      if (row.kind === "cycle" && row.time < run.end)
        cycleTimes.push(row.time);
      if (row.kind !== "book" || row.t1 < run.started || row.t1 >= run.end)
        continue;
      const key = row.venue + "/" + row.id;
      if (!bookMap.has(key))
        bookMap.set(key, []);
      bookMap.get(key)!.push(row as Snapshot);
    }
  }
  return { run, pairs, bookMap, cycleTimes, completed };
}

function intervals(times: number[]) { return times.slice(1).map((n, i) => n - times[i]); }

async function cache<T>(out: string, name: string, get: () => Promise<T>): Promise<T> {
  const dir = path.join(out, "tape");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name + ".json.gz");
  if (existsSync(file))
    return JSON.parse(gunzipSync(readFileSync(file)).toString());
  const result = await get(), data = gzipSync(JSON.stringify(result));
  if (bytes(ROOT) + data.length > 299000000)
    throw new Stop("300 MB data cap");
  writeFileSync(file, data, { flag: "wx" });
  return result;
}

export async function score() {
  const { values } = parseArgs({ options: { out: { type: "string", default: ROOT }, ledger: { type: "string" }, smoke: { type: "boolean" } } });
  const out = values.out!, { run, pairs, bookMap, cycleTimes, completed } = await recording(out);
  if (!completed || Date.now() < run.end)
    throw Error("Recording did not complete its declared window");
  if (!values.smoke && run.duration !== 72 * 3600000)
    throw Error("Only --smoke is available outside the predeclared 72-hour window");
  const h = new PublicData(values.ledger ?? path.join(out, "requests.log"));
  const kTapes = new Map<string, TapePrint[]>(), kFailed: string[] = [], uMissing: string[] = [];
  for (const ticker of new Set(pairs.map(p => p.ticker))) {
    try {
      kTapes.set(ticker, await cache(out, "k-" + ticker, () => kalshiTape(h, ticker, run.started, run.end)));
    }
    catch (e) {
      if (e instanceof Stop)
        throw e;
      kFailed.push(ticker + " " + String(e));
    }
  }
  const slugs = new Set(pairs.map(p => p.slug));
  const uTapes = new Map<string, TapePrint[]>();
  let usPrints = 0, sideDays = 0, plainDays = 0;
  if (slugs.size)
    for (const date of tapeDates(run.started, run.end)) {
      try {
        const tape = await cache(out, "u-" + date, async () => (await usTape(h, date, slugs, run.started, run.end)).body);
        usPrints += tape.prints.length;
        if (tape.takerSide) {
          sideDays++;
          for (const p of tape.prints) {
            if (!uTapes.has(p.slug))
              uTapes.set(p.slug, []);
            uTapes.get(p.slug)!.push(p.trade);
          }
        }
        else
          plainDays++;
      }
      catch (e) {
        if (e instanceof Stop)
          throw e;
        uMissing.push(date + " " + String(e));
      }
    }
  const paired = pairs.map(p => {
    const k = bookMap.get("kalshi/" + p.ticker) ?? [], u = bookMap.get("pmus/" + p.slug) ?? [];
    return { p, k, u, joined: frames(k, u) };
  });
  const scoreB = sideDays > 0 && !plainDays && !uMissing.length;
  for (const prints of uTapes.values())
    prints.sort((a, b) => a.time - b.time || a.subMs - b.subMs);
  if (values.smoke) {
    const counts = { kalshi: 0, pmus: 0 }, dt: {
      kalshi: number[];
      pmus: number[];
    } = { kalshi: [], pmus: [] };
    for (const b of bookMap.values()) {
      const v = b[0].venue;
      counts[v] += b.length;
      dt[v].push(...intervals(b.map(s => s.t1)));
    }
    const eligible = { primary: 0, rebate: 0 };
    const eligibleB = { primary: 0, rebate: 0 };
    for (const { p, joined } of paired)
      for (const frame of joined)
        for (const scenario of ["primary", "rebate"] as const) {
          if (offer(frame, p, "A", "YES", scenario) || offer(frame, p, "A", "NO", scenario))
            eligible[scenario]++;
          if (scoreB && (offer(frame, p, "B", "YES", scenario) || offer(frame, p, "B", "NO", scenario)))
            eligibleB[scenario]++;
        }
    const coverage = { pairs: pairs.length, games: new Set(pairs.map(p => p.game)).size, cycles: cycleTimes.length, snapshots: counts,
      pairedSnapshots: paired.reduce((n, x) => n + x.joined.length, 0), intervalMs: { cycles: distribution(intervals(cycleTimes)),
        kalshi: distribution(dt.kalshi), pmus: distribution(dt.pmus) }, tapePrints: { kalshi: [...kTapes.values()].reduce((n, a) => n + a.length, 0),
        pmus: usPrints, unavailableKalshiTickers: kFailed, unavailableUsDates: uMissing }, qualifyingSnapshotPairsA: eligible, ...(scoreB ? { qualifyingSnapshotPairsB: eligibleB } : {}) };
    save(path.join(out, "smoke-coverage.json"), coverage);
    console.log(JSON.stringify(coverage));
    return;
  }
  if (kFailed.length)
    throw Error("Incomplete primary tape: " + kFailed.join(", "));
  if (sideDays && !scoreB)
    throw Error("Incomplete or mixed directional US tape; a joint verdict cannot be verified");
  for (const model of ["print-capped", "complete-through-secondary"] as const)
    for (const scenario of ["primary", "rebate"] as const) {
      const fills = paired.flatMap(({ p, k, u, joined }) => [...evaluate(p, joined, u, kTapes.get(p.ticker) ?? [], "A", scenario, model),
        ...(scoreB ? evaluate(p, joined, k, uTapes.get(p.slug) ?? [], "B", scenario, model) : [])]);
      const summary = { model, scenario, strategyB: scoreB ? "Included with explicit binary taker side" : "Excluded: no verified directional public tape", unavailableUsDates: uMissing,
        lateHedges: fills.filter(f => f.late).length, unhedgedFills: fills.filter(f => f.net === null).length, ...result(fills) };
      if (bytes(ROOT) + Buffer.byteLength(JSON.stringify(fills)) > 298000000)
        throw new Stop("300 MB data cap");
      save(path.join(out, "score-" + model + "-" + scenario + ".json"), { ...summary, fillsLedger: fills });
      console.log(JSON.stringify(summary));
    }
}
