import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  BudgetOrSpaceError,
  DATA_DIR,
  HostStoppedError,
  MAX_KALSHI_REQUESTS,
  MAX_NOVIG_REQUESTS,
  enforceDiskAndDirLimits,
  getRequestSummary,
  logProgress,
  publicGet,
  sleep,
} from "./http.js";
import {
  type BookReading,
  type DirectionEvaluation,
  type NovigCacheHeaders,
  type NovigFeeObject,
  evaluateConfirmation,
  evaluatePairLock,
  parseKalshiBook,
  parseNovigBook,
} from "../../src/novig/lock.js";
import type { PairRecord } from "./pairs.js";

const HARD_UTC_CUTOFF_ISO = "2026-12-10T03:30:00Z";
const HARD_UTC_CUTOFF_MS = Date.parse(HARD_UTC_CUTOFF_ISO);
const DEFAULT_MAX_DURATION_MS = 3 * 60 * 60 * 1000; // 3 hours
const CONFIRM_TARGET_DELAY_MS = 12_000; // squarely in [6s, 20s] and strictly past 10s (5s max-age + 5s swr)
const PROGRESS_INTERVAL_MS = 15 * 60 * 1000; // every 15 minutes
const KALSHI_CONFIRM_RESERVE = 400; // reserve Kalshi requests for confirmation re-reads

function parseArgs(): { maxMinutes: number } {
  const args = process.argv.slice(2);
  let maxMinutes = 180;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--maxMinutes" && args[i + 1]) {
      const v = Number(args[i + 1]);
      if (Number.isFinite(v) && v > 0) maxMinutes = Math.min(180, v);
    }
  }
  return { maxMinutes };
}

function parseHeaders(res: {
  cacheControl: string;
  age: string;
  dateHeader: string;
  cacheStatus: string;
}): NovigCacheHeaders {
  const ageNum = res.age !== "" ? Number(res.age) : null;
  const dateMs = res.dateHeader ? Date.parse(res.dateHeader) : null;
  return {
    cacheControl: res.cacheControl || null,
    ageSeconds: ageNum !== null && Number.isFinite(ageNum) ? ageNum : null,
    dateMs: dateMs !== null && Number.isFinite(dateMs) ? dateMs : null,
    cacheStatus: res.cacheStatus || null,
  };
}

function appendGzipLine(gzPath: string, obj: unknown): void {
  const buf = zlib.gzipSync(Buffer.from(JSON.stringify(obj) + "\n", "utf8"));
  fs.appendFileSync(gzPath, buf);
}

interface PendingConfirmation {
  sweepIndex: number;
  pair: PairRecord;
  read1: BookReading;
  read1RawNovig: unknown;
  read1RawKalshi: unknown;
  read1NovigTsMs: number;
  read1KalshiTsMs: number;
  read1HeadersSample: Record<string, string>;
  candidateLock: DirectionEvaluation;
  targetAtMs: number;
}

async function fetchNovigStatuses(
  leagues: string[],
  currentStatusByEvent: Map<string, string>
): Promise<void> {
  if (leagues.length === 0) return;
  const leagueParam = leagues.join(",");
  const seenEvents = new Set<string>();
  let fetchedAny = false;
  let cursor: string | null = null;
  const seenCursors = new Set<string>();

  for (let page = 0; page < 8; page++) {
    const base = `https://api.novig.com/v3/public/catalog/events?league=${encodeURIComponent(leagueParam)}&status=OPEN_PREGAME,OPEN_INGAME&limit=200`;
    const url = cursor ? `${base}&cursor=${encodeURIComponent(cursor)}` : base;
    const res = await publicGet(url);
    if (!res.ok || !res.json || typeof res.json !== "object") break;
    fetchedAny = true;
    const obj = res.json as Record<string, unknown>;
    const items = Array.isArray(obj.items) ? obj.items : [];
    for (const ev of items) {
      if (ev && typeof ev === "object") {
        const rec = ev as Record<string, unknown>;
        if (typeof rec.eventId === "string" && typeof rec.status === "string") {
          currentStatusByEvent.set(rec.eventId, rec.status);
          seenEvents.add(rec.eventId);
        }
      }
    }
    const nextCursor =
      typeof obj.nextCursor === "string" && obj.nextCursor.length > 0 ? obj.nextCursor : null;
    if (!nextCursor || items.length === 0 || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  // If the refresh succeeded cleanly and an event is no longer in OPEN_PREGAME/OPEN_INGAME,
  // mark it NOT_OPEN so we conservatively apply the live/higher fee coefficient if a book still responds.
  if (fetchedAny && !cursor) {
    for (const evId of currentStatusByEvent.keys()) {
      if (!seenEvents.has(evId)) {
        currentStatusByEvent.set(evId, "NOT_OPEN");
      }
    }
  }
}

async function fetchPairSnapshot(
  pair: PairRecord,
  eventStatus: string
): Promise<{
  ok: boolean;
  novigStatus: number;
  kalshiStatus: number;
  novigRequestedAtMs: number;
  novigReceivedAtMs: number;
  kalshiRequestedAtMs: number;
  kalshiReceivedAtMs: number;
  skewMs: number;
  novigSeq: number | null;
  novigHeaders: NovigCacheHeaders;
  novigHeadersSample: Record<string, string>;
  novigRaw: unknown;
  kalshiRaw: unknown;
  reading: BookReading | null;
  error?: string;
}> {
  // Strictly one HTTP request at a time globally, >=1.25s per host:
  // Novig first, then Kalshi immediately (~150-300ms skew, zero concurrency!)
  const nRes = await publicGet(
    `https://api.novig.com/v3/public/catalog/markets/${encodeURIComponent(pair.novigMarketId)}/book`
  );
  const kRes = await publicGet(
    `https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(pair.kalshiTicker)}/orderbook`
  );

  const novigHeaders = parseHeaders(nRes);
  const skewMs = Math.abs(kRes.receivedAtMs - nRes.receivedAtMs);

  if (!nRes.ok || !kRes.ok || !nRes.json || !kRes.json) {
    return {
      ok: false,
      novigStatus: nRes.status,
      kalshiStatus: kRes.status,
      novigRequestedAtMs: nRes.requestedAtMs,
      novigReceivedAtMs: nRes.receivedAtMs,
      kalshiRequestedAtMs: kRes.requestedAtMs,
      kalshiReceivedAtMs: kRes.receivedAtMs,
      skewMs,
      novigSeq: null,
      novigHeaders,
      novigHeadersSample: nRes.headersSample,
      novigRaw: nRes.json,
      kalshiRaw: kRes.json,
      reading: null,
      error: `novig_status=${nRes.status}(${nRes.error ?? ""}) kalshi_status=${kRes.status}(${kRes.error ?? ""})`,
    };
  }

  const parsedN = parseNovigBook(nRes.json, pair.novigOutcome0Id, pair.novigOutcome1Id);
  const parsedK = parseKalshiBook(kRes.json);
  const reading: BookReading = {
    receivedAtMs: nRes.receivedAtMs,
    novigSeq: parsedN.seq,
    novigBook: parsedN.book,
    novigHeaders,
    kalshiBook: parsedK,
    novigFeeObj: pair.novigFee as NovigFeeObject | null,
    novigEventStatus: eventStatus,
  };

  return {
    ok: true,
    novigStatus: nRes.status,
    kalshiStatus: kRes.status,
    novigRequestedAtMs: nRes.requestedAtMs,
    novigReceivedAtMs: nRes.receivedAtMs,
    kalshiRequestedAtMs: kRes.requestedAtMs,
    kalshiReceivedAtMs: kRes.receivedAtMs,
    skewMs,
    novigSeq: parsedN.seq,
    novigHeaders,
    novigHeadersSample: nRes.headersSample,
    novigRaw: nRes.json,
    kalshiRaw: kRes.json,
    reading,
  };
}

async function main() {
  const { maxMinutes } = parseArgs();
  const pairsPath = path.join(DATA_DIR, "pairs.json");
  if (!fs.existsSync(pairsPath)) {
    throw new Error(`Missing ${pairsPath}; run pairs.ts first!`);
  }

  const pairsFile = JSON.parse(fs.readFileSync(pairsPath, "utf8")) as {
    pairs: PairRecord[];
  };
  const pairs = pairsFile.pairs;
  if (!Array.isArray(pairs) || pairs.length === 0) {
    throw new Error("pairs.json has 0 pairs; nothing to record.");
  }

  const diskInit = enforceDiskAndDirLimits(true);
  const startMs = Date.now();
  const endAtMs = Math.min(startMs + Math.min(maxMinutes * 60_000, DEFAULT_MAX_DURATION_MS), HARD_UTC_CUTOFF_MS);
  if (endAtMs <= startMs) {
    console.log(`Already past hard UTC cutoff ${HARD_UTC_CUTOFF_ISO}; exiting cleanly.`);
    return;
  }

  const sweepsGzPath = path.join(DATA_DIR, "sweeps.jsonl.gz");
  const candidatesPath = path.join(DATA_DIR, "candidates.jsonl");
  const metaPath = path.join(DATA_DIR, "record-meta.json");

  const leagues = [...new Set(pairs.map((p) => p.league))];
  const statusByEvent = new Map<string, string>();
  for (const p of pairs) {
    statusByEvent.set(p.novigEventId, p.novigInitialEventStatus || "OPEN_PREGAME");
  }

  let sweepsDone = 0;
  let candidateLocks = 0;
  let confirmedLocks = 0;
  const sweepDurationsMs: number[] = [];
  if (fs.existsSync(sweepsGzPath)) {
    try {
      const existing = zlib
        .gunzipSync(fs.readFileSync(sweepsGzPath))
        .toString("utf8")
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0);
      sweepsDone = existing.length;
    } catch {
      sweepsDone = 0;
    }
  }
  if (fs.existsSync(candidatesPath)) {
    const lines = fs
      .readFileSync(candidatesPath, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    candidateLocks = lines.length;
    for (const l of lines) {
      try {
        if (JSON.parse(l)?.confirmation?.confirmed) confirmedLocks += 1;
      } catch {
        // ignore
      }
    }
  }
  let stopReason = "completed_window";
  let lastProgressLogMs = startMs;
  let lastDiskLogMs = startMs;

  const writeMeta = () => {
    const req = getRequestSummary();
    const meta = {
      startedUtc: new Date(startMs).toISOString(),
      updatedUtc: new Date().toISOString(),
      plannedEndUtc: new Date(endAtMs).toISOString(),
      hardCutoffUtc: HARD_UTC_CUTOFF_ISO,
      pairsCount: pairs.length,
      leagues,
      sweepsDone,
      candidateLocks,
      confirmedLocks,
      sweepDurationsMs,
      stopReason,
      requests: req,
    };
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf8");
  };

  logProgress(
    "record_start",
    `pairs=${pairs.length} endUtc=${new Date(endAtMs).toISOString()} freeGiB=${(diskInit.freeBytes / 1024 ** 3).toFixed(2)}`
  );
  console.log(
    `Starting foreground recorder: ${pairs.length} pairs, leagues=${leagues.join(",")}, running until ${new Date(endAtMs).toISOString()} (max ${Math.round((endAtMs - startMs) / 60000)} min)`
  );
  writeMeta();

  const pendingConfirmations: PendingConfirmation[] = [];

  const processDueConfirmations = async (forceAll: boolean): Promise<void> => {
    while (pendingConfirmations.length > 0) {
      pendingConfirmations.sort((a, b) => a.targetAtMs - b.targetAtMs);
      const next = pendingConfirmations[0];
      const now = Date.now();
      const waitMs = next.targetAtMs - now;

      if (!forceAll && waitMs > 1_500) {
        // Not due yet; continue sweep pairs first
        return;
      }
      if (waitMs > 0) {
        // Sleep until targetAtMs (only up to ~12s if forceAll, or <=1.5s mid-sweep)
        await sleep(waitMs);
      }
      pendingConfirmations.shift();

      // Refresh this event's live status right before read2 so live coefficient (0.06) is exact!
      let statusAtRead2 = statusByEvent.get(next.pair.novigEventId) ?? "UNKNOWN";
      try {
        const evRes = await publicGet(
          `https://api.novig.com/v3/public/catalog/events/${encodeURIComponent(next.pair.novigEventId)}`
        );
        if (evRes.ok && evRes.json && typeof evRes.json === "object") {
          const evStatus = (evRes.json as Record<string, unknown>).status;
          if (typeof evStatus === "string" && evStatus) {
            statusAtRead2 = evStatus;
            statusByEvent.set(next.pair.novigEventId, evStatus);
          }
        }
      } catch (e) {
        if (e instanceof HostStoppedError || e instanceof BudgetOrSpaceError) throw e;
      }

      const snap2 = await fetchPairSnapshot(next.pair, statusAtRead2);
      let confResult = null;
      if (snap2.ok && snap2.reading) {
        confResult = evaluateConfirmation(
          next.read1,
          snap2.reading,
          next.candidateLock.direction
        );
        if (confResult.confirmed) {
          confirmedLocks += 1;
        }
      }

      const candRecord = {
        sweepIndex: next.sweepIndex,
        pairId: next.pair.pairId,
        league: next.pair.league,
        eventDescription: next.pair.eventDescription,
        startsUtc: next.pair.startsUtc,
        novigMarketId: next.pair.novigMarketId,
        kalshiTicker: next.pair.kalshiTicker,
        candidateDirection: next.candidateLock.direction,
        read1: {
          novigReceivedAtMs: next.read1NovigTsMs,
          kalshiReceivedAtMs: next.read1KalshiTsMs,
          novigSeq: next.read1.novigSeq,
          novigEventStatus: next.read1.novigEventStatus,
          novigHeaders: next.read1.novigHeaders,
          novigHeadersSample: next.read1HeadersSample,
          candidateLock: next.candidateLock,
          novigRaw: next.read1RawNovig,
          kalshiRaw: next.read1RawKalshi,
        },
        read2: {
          ok: snap2.ok,
          error: snap2.error ?? null,
          novigReceivedAtMs: snap2.novigReceivedAtMs,
          kalshiReceivedAtMs: snap2.kalshiReceivedAtMs,
          skewMs: snap2.skewMs,
          novigSeq: snap2.novigSeq,
          novigEventStatus: statusAtRead2,
          novigHeaders: snap2.novigHeaders,
          novigHeadersSample: snap2.novigHeadersSample,
          novigRaw: snap2.novigRaw,
          kalshiRaw: snap2.kalshiRaw,
        },
        confirmation: confResult,
      };
      fs.appendFileSync(candidatesPath, JSON.stringify(candRecord) + "\n", "utf8");
      console.log(
        `  [CONFIRM] ${next.pair.pairId} dir=${next.candidateLock.direction} r1Profit=$${next.candidateLock.netProfit.toFixed(2)}(${next.candidateLock.size}) -> ${confResult?.confirmed ? `CONFIRMED $${confResult.confirmedNetProfit.toFixed(2)}(${confResult.confirmedSize})` : `REJECTED (${confResult?.reason ?? snap2.error})`} delay=${confResult?.delayMs ?? "na"}ms seq=${next.read1.novigSeq}->${snap2.novigSeq}`
      );
    }
  };

  try {
    while (Date.now() < endAtMs) {
      // Check disk & dir limits every 30 min (enforced inside http.ts too, but log explicitly)
      if (Date.now() - lastDiskLogMs >= 30 * 60 * 1000) {
        const d = enforceDiskAndDirLimits(true);
        lastDiskLogMs = Date.now();
        logProgress(
          "disk_check",
          `ok freeGiB=${(d.freeBytes / 1024 ** 3).toFixed(2)} dirMB=${(d.dirBytes / 1024 ** 2).toFixed(2)}`
        );
      }

      // Check budget headroom for a full sweep
      const reqBefore = getRequestSummary();
      const kalshiLeft = MAX_KALSHI_REQUESTS - reqBefore.kalshiRequests;
      const novigLeft = MAX_NOVIG_REQUESTS - reqBefore.novigRequests;
      if (kalshiLeft < pairs.length + 10 || novigLeft < pairs.length + 15) {
        stopReason = `request_budget_nearly_full(novig=${reqBefore.novigRequests},kalshi=${reqBefore.kalshiRequests})`;
        logProgress("record_stop", stopReason);
        break;
      }

      const sweepStartMs = Date.now();
      const sweepIndex = sweepsDone + 1;

      // Refresh Novig event statuses once at the start of every sweep
      await fetchNovigStatuses(leagues, statusByEvent);

      const sweepEntries: unknown[] = [];

      for (const pair of pairs) {
        // Check if any pending confirmation is due before fetching next pair
        await processDueConfirmations(false);

        if (Date.now() >= endAtMs) {
          stopReason = "reached_end_time_mid_sweep";
          break;
        }

        const evStatus = statusByEvent.get(pair.novigEventId) ?? "UNKNOWN";
        const snap = await fetchPairSnapshot(pair, evStatus);

        let evalSummary: {
          hasGrossCross: boolean;
          smallestGrossPairCost: number | null;
          smallestNetPairCost: number | null;
          bestLockProfit: number | null;
          bestLockSize: number | null;
          bestLockDir: string | null;
          novigCoeff: number;
          phase: string;
        } | null = null;

        if (snap.ok && snap.reading) {
          const ev = evaluatePairLock(
            snap.reading.novigBook,
            snap.reading.kalshiBook,
            snap.reading.novigFeeObj,
            snap.reading.novigEventStatus
          );
          evalSummary = {
            hasGrossCross: ev.hasGrossCross,
            smallestGrossPairCost: ev.smallestGrossPairCost,
            smallestNetPairCost: ev.smallestNetPairCost,
            bestLockProfit: ev.bestLock ? ev.bestLock.netProfit : null,
            bestLockSize: ev.bestLock ? ev.bestLock.size : null,
            bestLockDir: ev.bestLock ? ev.bestLock.direction : null,
            novigCoeff: ev.novigCoeff,
            phase: ev.phase,
          };

          if (ev.bestLock) {
            candidateLocks += 1;
            console.log(
              `  [CANDIDATE] sweep=${sweepIndex} ${pair.pairId} (${evStatus}) dir=${ev.bestLock.direction} size=${ev.bestLock.size} net=$${ev.bestLock.netProfit.toFixed(3)} seq=${snap.novigSeq}`
            );
            pendingConfirmations.push({
              sweepIndex,
              pair,
              read1: snap.reading,
              read1RawNovig: snap.novigRaw,
              read1RawKalshi: snap.kalshiRaw,
              read1NovigTsMs: snap.novigReceivedAtMs,
              read1KalshiTsMs: snap.kalshiReceivedAtMs,
              read1HeadersSample: snap.novigHeadersSample,
              candidateLock: ev.bestLock,
              targetAtMs: snap.novigReceivedAtMs + CONFIRM_TARGET_DELAY_MS,
            });
          }
        }

        sweepEntries.push({
          pairId: pair.pairId,
          ok: snap.ok,
          error: snap.error ?? null,
          novigStatus: snap.novigStatus,
          kalshiStatus: snap.kalshiStatus,
          novigEventStatus: evStatus,
          novigReceivedAtMs: snap.novigReceivedAtMs,
          kalshiReceivedAtMs: snap.kalshiReceivedAtMs,
          skewMs: snap.skewMs,
          novigSeq: snap.novigSeq,
          novigHeaders: snap.novigHeaders,
          novigHeadersSample: snap.novigHeadersSample,
          novigRaw: snap.novigRaw,
          kalshiRaw: snap.kalshiRaw,
          evalSummary,
        });
      }

      // Complete any remaining confirmations from this sweep before closing the sweep
      await processDueConfirmations(true);

      const sweepEndMs = Date.now();
      const sweepDurationMs = sweepEndMs - sweepStartMs;

      if (sweepEntries.length > 0) {
        sweepsDone += 1;
        sweepDurationsMs.push(sweepDurationMs);
        appendGzipLine(sweepsGzPath, {
          sweepIndex,
          startedAtUtc: new Date(sweepStartMs).toISOString(),
          endedAtUtc: new Date(sweepEndMs).toISOString(),
          durationMs: sweepDurationMs,
          complete: sweepEntries.length === pairs.length,
          entriesCount: sweepEntries.length,
          entries: sweepEntries,
        });
      }

      writeMeta();

      const reqAfter = getRequestSummary();
      const now = Date.now();
      if (sweepsDone === 1 || sweepsDone % 5 === 0) {
        console.log(
          `Sweep #${sweepsDone} done (${(sweepDurationMs / 1000).toFixed(1)}s, ${sweepEntries.length}/${pairs.length} pairs) | cand=${candidateLocks} conf=${confirmedLocks} | reqs N=${reqAfter.novigRequests} K=${reqAfter.kalshiRequests}`
        );
      }

      // Log progress every 15 minutes
      if (now - lastProgressLogMs >= PROGRESS_INTERVAL_MS) {
        lastProgressLogMs = now;
        logProgress(
          "record_heartbeat",
          `sweeps=${sweepsDone} pairs=${pairs.length} candidates=${candidateLocks} confirmed=${confirmedLocks} novig_req=${reqAfter.novigRequests} kalshi_req=${reqAfter.kalshiRequests}`
        );
      }

      if (stopReason !== "completed_window" || now >= endAtMs) {
        break;
      }

      // Pace sweeps so we span the full recording window without burning the 6,000 Kalshi cap early
      const remainingMs = Math.max(0, endAtMs - now);
      const kalshiAvailForSweeps = Math.max(
        0,
        MAX_KALSHI_REQUESTS - reqAfter.kalshiRequests - KALSHI_CONFIRM_RESERVE
      );
      const maxRemainingSweeps = Math.floor(kalshiAvailForSweeps / Math.max(1, pairs.length));
      if (maxRemainingSweeps <= 0) {
        stopReason = "kalshi_sweep_budget_exhausted";
        logProgress("record_stop", stopReason);
        break;
      }
      const targetPeriodMs = Math.ceil(remainingMs / maxRemainingSweeps);
      const cooldownMs = Math.max(0, Math.min(targetPeriodMs - sweepDurationMs, remainingMs));
      if (cooldownMs > 500) {
        await sleep(cooldownMs);
      }
    }
  } catch (err) {
    if (err instanceof HostStoppedError) {
      stopReason = `host_stopped:${err.host}:${err.reason}`;
      console.error(`STOPPING CLEANLY: ${err.message}`);
      logProgress("record_stop", stopReason);
    } else if (err instanceof BudgetOrSpaceError) {
      stopReason = `limit_reached:${err.message}`;
      console.error(`STOPPING CLEANLY: ${err.message}`);
      logProgress("record_stop", stopReason);
    } else {
      stopReason = `unexpected_error:${err instanceof Error ? err.message : String(err)}`;
      console.error("Recorder error:", err);
      logProgress("record_error", stopReason);
      throw err;
    }
  } finally {
    writeMeta();
    const reqFinal = getRequestSummary();
    logProgress(
      "record_finished",
      `reason=${stopReason} sweeps=${sweepsDone} pairs=${pairs.length} candidates=${candidateLocks} confirmed=${confirmedLocks} novig_req=${reqFinal.novigRequests} kalshi_req=${reqFinal.kalshiRequests}`
    );
    console.log(
      `Recorder exited cleanly: reason=${stopReason}, sweeps=${sweepsDone}, candidates=${candidateLocks}, confirmed=${confirmedLocks}, reqs N=${reqFinal.novigRequests} K=${reqFinal.kalshiRequests}`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
