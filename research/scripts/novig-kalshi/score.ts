import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { DATA_DIR, logProgress } from "./http.js";
import {
  type BookReading,
  type DirectionEvaluation,
  type LockDirection,
  type NovigCacheHeaders,
  type NovigFeeObject,
  bidsToAsks,
  checkNovigFreshness,
  classifyNovigPhase,
  evaluateConfirmation,
  evaluatePairLock,
  parseKalshiBook,
  parseNovigBook,
} from "../../src/novig/lock.js";
import type { DroppedRecord, PairRecord } from "./pairs.js";

function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * q;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function summarizeNumbers(values: number[]): {
  count: number;
  min: number | null;
  median: number | null;
  mean: number | null;
  p90: number | null;
  max: number | null;
} {
  if (values.length === 0) {
    return { count: 0, min: null, median: null, mean: null, p90: null, max: null };
  }
  const s = [...values].sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    count: s.length,
    min: s[0],
    median: quantile(s, 0.5),
    mean: sum / s.length,
    p90: quantile(s, 0.9),
    max: s[s.length - 1],
  };
}

function readGzipLines(gzPath: string): any[] {
  if (!fs.existsSync(gzPath)) return [];
  const raw = fs.readFileSync(gzPath);
  if (raw.length === 0) return [];
  const decompressed = zlib.gunzipSync(raw).toString("utf8");
  const lines = decompressed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((l) => JSON.parse(l));
}

function readJsonLines(filePath: string): any[] {
  if (!fs.existsSync(filePath)) return [];
  const text = fs.readFileSync(filePath, "utf8");
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map((l) => JSON.parse(l));
}

interface PhaseCostStats {
  observations: number;
  validBookPairs: number;
  grossCrossCount: number;
  candidateLockCount: number;
  smallestGrossPairCost: number | null;
  smallestNetPairCost: number | null;
}

function emptyPhaseStats(): PhaseCostStats {
  return {
    observations: 0,
    validBookPairs: 0,
    grossCrossCount: 0,
    candidateLockCount: 0,
    smallestGrossPairCost: null,
    smallestNetPairCost: null,
  };
}

function updatePhaseStats(
  st: PhaseCostStats,
  grossCost: number | null,
  netCost: number | null,
  hasGrossCross: boolean,
  hasCandidateLock: boolean
): void {
  st.observations += 1;
  if (grossCost !== null) {
    st.validBookPairs += 1;
    if (st.smallestGrossPairCost === null || grossCost < st.smallestGrossPairCost) {
      st.smallestGrossPairCost = grossCost;
    }
  }
  if (netCost !== null) {
    if (st.smallestNetPairCost === null || netCost < st.smallestNetPairCost) {
      st.smallestNetPairCost = netCost;
    }
  }
  if (hasGrossCross) st.grossCrossCount += 1;
  if (hasCandidateLock) st.candidateLockCount += 1;
}

async function main() {
  const pairsPath = path.join(DATA_DIR, "pairs.json");
  const sweepsGzPath = path.join(DATA_DIR, "sweeps.jsonl.gz");
  const candidatesPath = path.join(DATA_DIR, "candidates.jsonl");
  const metaPath = path.join(DATA_DIR, "record-meta.json");
  const statePath = path.join(DATA_DIR, "request-state.json");
  const scoreOutPath = path.join(DATA_DIR, "score.json");

  if (!fs.existsSync(pairsPath)) {
    throw new Error(`Missing ${pairsPath}`);
  }

  const pairsData = JSON.parse(fs.readFileSync(pairsPath, "utf8")) as {
    createdUtc: string;
    windowStartUtc: string;
    windowEndUtc: string;
    novigEventsInWindow: number;
    novigEventsInWindowByLeague: Record<string, number>;
    pairedCount: number;
    pairedByLeague: Record<string, number>;
    droppedCount: number;
    droppedByReason: Record<string, number>;
    pairs: PairRecord[];
    dropped: DroppedRecord[];
  };

  const pairById = new Map<string, PairRecord>();
  for (const p of pairsData.pairs) pairById.set(p.pairId, p);

  const sweeps = readGzipLines(sweepsGzPath);
  const rawCandidates = readJsonLines(candidatesPath);
  const recordMeta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : null;
  const requestState = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : null;

  // Per-game stats
  const perGame = new Map<
    string,
    {
      pairId: string;
      league: string;
      eventDescription: string;
      startsUtc: string;
      novigMarketId: string;
      kalshiTicker: string;
      overall: PhaseCostStats;
      pregame: PhaseCostStats;
      live: PhaseCostStats;
      unknownPhase: PhaseCostStats;
      beforeScheduledStart: PhaseCostStats;
      atOrAfterScheduledStart: PhaseCostStats;
      novigSeqTransitions: {
        compared: number;
        advanced: number;
        unchanged: number;
        unchangedPast10s: number;
        regressed: number;
      };
      topDepthNovigContracts: number[];
      topDepthKalshiContracts: number[];
      candidateLocks: number;
      confirmedLocks: number;
      maxConfirmedProfit: number;
      maxConfirmedSize: number;
    }
  >();

  for (const p of pairsData.pairs) {
    perGame.set(p.pairId, {
      pairId: p.pairId,
      league: p.league,
      eventDescription: p.eventDescription,
      startsUtc: p.startsUtc,
      novigMarketId: p.novigMarketId,
      kalshiTicker: p.kalshiTicker,
      overall: emptyPhaseStats(),
      pregame: emptyPhaseStats(),
      live: emptyPhaseStats(),
      unknownPhase: emptyPhaseStats(),
      beforeScheduledStart: emptyPhaseStats(),
      atOrAfterScheduledStart: emptyPhaseStats(),
      novigSeqTransitions: {
        compared: 0,
        advanced: 0,
        unchanged: 0,
        unchangedPast10s: 0,
        regressed: 0,
      },
      topDepthNovigContracts: [],
      topDepthKalshiContracts: [],
      candidateLocks: 0,
      confirmedLocks: 0,
      maxConfirmedProfit: 0,
      maxConfirmedSize: 0,
    });
  }

  // Re-evaluate EVERY recorded sweep directly from raw books (pure, deterministic scoring!)
  const sweepDurationsMs: number[] = [];
  const skewsMs: number[] = [];
  let totalPairSnapshots = 0;
  let validPairSnapshots = 0;
  let errorPairSnapshots = 0;
  let sweepsWithAnyGrossCross = 0;
  let pairSnapshotsWithGrossCross = 0;
  let pairSnapshotsWithCandidateLock = 0;

  const overallPhaseTotals = {
    pregame: emptyPhaseStats(),
    live: emptyPhaseStats(),
    unknown: emptyPhaseStats(),
  };

  const timePhaseTotals = {
    beforeScheduledStart: emptyPhaseStats(),
    atOrAfterScheduledStart: emptyPhaseStats(),
  };

  let sensitivityLocksTimeBasedFee = 0;
  let sensitivityLocksAllPregameFee = 0;
  const closestNetSnapshots: Array<{
    sweepIndex: number;
    pairId: string;
    league: string;
    eventDescription: string;
    recordedStatus: string;
    minutesFromStart: number;
    grossPairCost: number | null;
    netPairCostRecordedFee: number | null;
    netPairCostTimeBasedFee: number | null;
  }> = [];
  const errorStatusCounts: Record<string, number> = {};
  const errorMinutesAfterStart: number[] = [];

  // Track Novig staleness across consecutive sweeps of each pair
  const lastNovigReadByPair = new Map<
    string,
    { seq: number | null; receivedAtMs: number; headers: NovigCacheHeaders | null; book: any }
  >();

  const novigStalenessSweeps = {
    consecutivePairsCompared: 0,
    seqAdvanced: 0,
    seqUnchanged: 0,
    seqUnchangedWithin10s: 0,
    seqUnchangedPast10s: 0,
    seqRegressed: 0,
    ageHeaderPresent: 0,
    ageAtOrAbove5s: 0,
    cacheStatusCounts: {} as Record<string, number>,
    cacheControlCounts: {} as Record<string, number>,
  };

  // Depth distributions (overall and by phase & league)
  const depthNovigAll: number[] = [];
  const depthKalshiAll: number[] = [];
  const depthNovigPregame: number[] = [];
  const depthKalshiPregame: number[] = [];
  const depthNovigLive: number[] = [];
  const depthKalshiLive: number[] = [];
  const depthNovigBeforeStart: number[] = [];
  const depthKalshiBeforeStart: number[] = [];
  const depthNovigAfterStart: number[] = [];
  const depthKalshiAfterStart: number[] = [];
  const depthByLeague: Record<string, { novig: number[]; kalshi: number[] }> = {};

  for (const sw of sweeps) {
    if (typeof sw.durationMs === "number") sweepDurationsMs.push(sw.durationMs);
    const entries = Array.isArray(sw.entries) ? sw.entries : [];
    let sweepHadGrossCross = false;

    for (const ent of entries) {
      totalPairSnapshots += 1;
      const pair = pairById.get(ent.pairId);
      const g = perGame.get(ent.pairId);
      if (!pair || !g) continue;

      if (!ent.ok || !ent.novigRaw || !ent.kalshiRaw) {
        errorPairSnapshots += 1;
        const ek = `novig_${ent.novigStatus ?? "na"}_kalshi_${ent.kalshiStatus ?? "na"}`;
        errorStatusCounts[ek] = (errorStatusCounts[ek] ?? 0) + 1;
        if (typeof ent.novigReceivedAtMs === "number") {
          errorMinutesAfterStart.push(Math.round((ent.novigReceivedAtMs - pair.startsTs) / 60_000));
        }
        continue;
      }

      validPairSnapshots += 1;
      if (typeof ent.skewMs === "number") skewsMs.push(ent.skewMs);

      const parsedN = parseNovigBook(ent.novigRaw, pair.novigOutcome0Id, pair.novigOutcome1Id);
      const parsedK = parseKalshiBook(ent.kalshiRaw);
      const phase = classifyNovigPhase(ent.novigEventStatus);
      const ev = evaluatePairLock(
        parsedN.book,
        parsedK,
        pair.novigFee as NovigFeeObject | null,
        ent.novigEventStatus
      );
      const isBeforeStart = Number(ent.novigReceivedAtMs) < pair.startsTs;
      const evTimeBased = evaluatePairLock(
        parsedN.book,
        parsedK,
        pair.novigFee as NovigFeeObject | null,
        isBeforeStart ? "OPEN_PREGAME" : "OPEN_INGAME"
      );
      const evAllPregame = evaluatePairLock(
        parsedN.book,
        parsedK,
        pair.novigFee as NovigFeeObject | null,
        "OPEN_PREGAME"
      );
      if (evTimeBased.bestLock) sensitivityLocksTimeBasedFee += 1;
      if (evAllPregame.bestLock) sensitivityLocksAllPregameFee += 1;

      if (ev.smallestNetPairCost !== null) {
        closestNetSnapshots.push({
          sweepIndex: sw.sweepIndex,
          pairId: pair.pairId,
          league: pair.league,
          eventDescription: pair.eventDescription,
          recordedStatus: String(ent.novigEventStatus ?? ""),
          minutesFromStart: Math.round((Number(ent.novigReceivedAtMs) - pair.startsTs) / 60_000),
          grossPairCost: ev.smallestGrossPairCost,
          netPairCostRecordedFee: ev.smallestNetPairCost,
          netPairCostTimeBasedFee: evTimeBased.smallestNetPairCost,
        });
      }

      if (isBeforeStart) {
        updatePhaseStats(
          g.beforeScheduledStart,
          evTimeBased.smallestGrossPairCost,
          evTimeBased.smallestNetPairCost,
          evTimeBased.hasGrossCross,
          evTimeBased.bestLock !== null
        );
        updatePhaseStats(
          timePhaseTotals.beforeScheduledStart,
          evTimeBased.smallestGrossPairCost,
          evTimeBased.smallestNetPairCost,
          evTimeBased.hasGrossCross,
          evTimeBased.bestLock !== null
        );
      } else {
        updatePhaseStats(
          g.atOrAfterScheduledStart,
          evTimeBased.smallestGrossPairCost,
          evTimeBased.smallestNetPairCost,
          evTimeBased.hasGrossCross,
          evTimeBased.bestLock !== null
        );
        updatePhaseStats(
          timePhaseTotals.atOrAfterScheduledStart,
          evTimeBased.smallestGrossPairCost,
          evTimeBased.smallestNetPairCost,
          evTimeBased.hasGrossCross,
          evTimeBased.bestLock !== null
        );
      }

      if (ev.hasGrossCross) {
        sweepHadGrossCross = true;
        pairSnapshotsWithGrossCross += 1;
      }
      if (ev.bestLock) {
        pairSnapshotsWithCandidateLock += 1;
      }

      updatePhaseStats(
        g.overall,
        ev.smallestGrossPairCost,
        ev.smallestNetPairCost,
        ev.hasGrossCross,
        ev.bestLock !== null
      );
      if (phase === "pregame") {
        updatePhaseStats(
          g.pregame,
          ev.smallestGrossPairCost,
          ev.smallestNetPairCost,
          ev.hasGrossCross,
          ev.bestLock !== null
        );
        updatePhaseStats(
          overallPhaseTotals.pregame,
          ev.smallestGrossPairCost,
          ev.smallestNetPairCost,
          ev.hasGrossCross,
          ev.bestLock !== null
        );
      } else if (phase === "live") {
        updatePhaseStats(
          g.live,
          ev.smallestGrossPairCost,
          ev.smallestNetPairCost,
          ev.hasGrossCross,
          ev.bestLock !== null
        );
        updatePhaseStats(
          overallPhaseTotals.live,
          ev.smallestGrossPairCost,
          ev.smallestNetPairCost,
          ev.hasGrossCross,
          ev.bestLock !== null
        );
      } else {
        updatePhaseStats(
          g.unknownPhase,
          ev.smallestGrossPairCost,
          ev.smallestNetPairCost,
          ev.hasGrossCross,
          ev.bestLock !== null
        );
        updatePhaseStats(
          overallPhaseTotals.unknown,
          ev.smallestGrossPairCost,
          ev.smallestNetPairCost,
          ev.hasGrossCross,
          ev.bestLock !== null
        );
      }

      // Depth at best ask prices (both sides on both venues)
      const nAsk0 = bidsToAsks(parsedN.book.team1Bids)[0] ?? null;
      const nAsk1 = bidsToAsks(parsedN.book.team0Bids)[0] ?? null;
      const kAsk0 = bidsToAsks(parsedK.team1Bids)[0] ?? null;
      const kAsk1 = bidsToAsks(parsedK.team0Bids)[0] ?? null;

      if (!depthByLeague[pair.league]) depthByLeague[pair.league] = { novig: [], kalshi: [] };
      for (const lv of [nAsk0, nAsk1]) {
        if (lv) {
          depthNovigAll.push(lv.qty);
          g.topDepthNovigContracts.push(lv.qty);
          depthByLeague[pair.league].novig.push(lv.qty);
          if (phase === "pregame") depthNovigPregame.push(lv.qty);
          if (phase === "live") depthNovigLive.push(lv.qty);
          if (isBeforeStart) depthNovigBeforeStart.push(lv.qty);
          else depthNovigAfterStart.push(lv.qty);
        }
      }
      for (const lv of [kAsk0, kAsk1]) {
        if (lv) {
          depthKalshiAll.push(lv.qty);
          g.topDepthKalshiContracts.push(lv.qty);
          depthByLeague[pair.league].kalshi.push(lv.qty);
          if (phase === "pregame") depthKalshiPregame.push(lv.qty);
          if (phase === "live") depthKalshiLive.push(lv.qty);
          if (isBeforeStart) depthKalshiBeforeStart.push(lv.qty);
          else depthKalshiAfterStart.push(lv.qty);
        }
      }

      // Track Novig cache headers & consecutive seq transitions
      const hdr = (ent.novigHeaders ?? {}) as NovigCacheHeaders;
      const cc = hdr.cacheControl || "(none)";
      novigStalenessSweeps.cacheControlCounts[cc] =
        (novigStalenessSweeps.cacheControlCounts[cc] ?? 0) + 1;
      const cs = hdr.cacheStatus || "(none)";
      novigStalenessSweeps.cacheStatusCounts[cs] =
        (novigStalenessSweeps.cacheStatusCounts[cs] ?? 0) + 1;
      if (hdr.ageSeconds !== null && hdr.ageSeconds !== undefined) {
        novigStalenessSweeps.ageHeaderPresent += 1;
        if (hdr.ageSeconds >= 5) novigStalenessSweeps.ageAtOrAbove5s += 1;
      }

      const prev = lastNovigReadByPair.get(ent.pairId);
      if (prev && prev.seq !== null && parsedN.seq !== null) {
        const dt = Number(ent.novigReceivedAtMs) - prev.receivedAtMs;
        novigStalenessSweeps.consecutivePairsCompared += 1;
        g.novigSeqTransitions.compared += 1;
        if (parsedN.seq > prev.seq) {
          novigStalenessSweeps.seqAdvanced += 1;
          g.novigSeqTransitions.advanced += 1;
        } else if (parsedN.seq < prev.seq) {
          novigStalenessSweeps.seqRegressed += 1;
          g.novigSeqTransitions.regressed += 1;
        } else {
          novigStalenessSweeps.seqUnchanged += 1;
          g.novigSeqTransitions.unchanged += 1;
          if (dt <= 10_000) {
            novigStalenessSweeps.seqUnchangedWithin10s += 1;
          } else {
            novigStalenessSweeps.seqUnchangedPast10s += 1;
            g.novigSeqTransitions.unchangedPast10s += 1;
          }
        }
      }
      lastNovigReadByPair.set(ent.pairId, {
        seq: parsedN.seq,
        receivedAtMs: Number(ent.novigReceivedAtMs),
        headers: hdr,
        book: parsedN.book,
      });
    }

    if (sweepHadGrossCross) sweepsWithAnyGrossCross += 1;
  }

  // Re-score EVERY candidate lock & second reading from raw books in candidates.jsonl!
  const scoredCandidates: Array<{
    sweepIndex: number;
    pairId: string;
    league: string;
    eventDescription: string;
    startsUtc: string;
    novigMarketId: string;
    kalshiTicker: string;
    direction: LockDirection;
    read1Phase: string;
    read2Phase: string;
    read1Utc: string;
    read2Utc: string | null;
    delayMs: number | null;
    seq1: number | null;
    seq2: number | null;
    read1NovigCoeff: number;
    read2NovigCoeff: number | null;
    read1Size: number;
    read1NetProfit: number;
    read1Fills: DirectionEvaluation["fills"];
    read2Ok: boolean;
    confirmed: boolean;
    confirmationReason: string;
    freshnessReason: string | null;
    confirmedSize: number;
    confirmedNetProfit: number;
    read2Breakdown: {
      novigPrincipal: number;
      kalshiPrincipal: number;
      grossCost: number;
      novigFee: number;
      kalshiFee: number;
      totalCost: number;
      netProfit: number;
      avgCostBeforeFees: number | null;
      avgCostAfterFees: number | null;
      fills: DirectionEvaluation["fills"];
    } | null;
    read1Headers: NovigCacheHeaders | null;
    read2Headers: NovigCacheHeaders | null;
  }> = [];

  const candidateRejectionReasons: Record<string, number> = {};
  const confirmationFreshnessReasons: Record<string, number> = {};

  for (const c of rawCandidates) {
    const pair = pairById.get(c.pairId);
    const g = perGame.get(c.pairId);
    if (!pair || !g) continue;

    const pN1 = parseNovigBook(c.read1.novigRaw, pair.novigOutcome0Id, pair.novigOutcome1Id);
    const pK1 = parseKalshiBook(c.read1.kalshiRaw);
    const read1: BookReading = {
      receivedAtMs: Number(c.read1.novigReceivedAtMs),
      novigSeq: pN1.seq,
      novigBook: pN1.book,
      novigHeaders: (c.read1.novigHeaders ?? null) as NovigCacheHeaders | null,
      kalshiBook: pK1,
      novigFeeObj: pair.novigFee as NovigFeeObject | null,
      novigEventStatus: c.read1.novigEventStatus,
    };

    const eval1 = evaluatePairLock(
      read1.novigBook,
      read1.kalshiBook,
      read1.novigFeeObj,
      read1.novigEventStatus
    );
    const candDir = (eval1.bestLock?.direction ?? c.candidateDirection) as LockDirection;
    const eval1Dir = candDir === "BUY_NOVIG_T0_KALSHI_T1" ? eval1.dirA : eval1.dirB;

    g.candidateLocks += 1;

    if (!c.read2?.ok || !c.read2.novigRaw || !c.read2.kalshiRaw) {
      const reason = `read2_fetch_failed:${c.read2?.error ?? "unknown"}`;
      candidateRejectionReasons[reason] = (candidateRejectionReasons[reason] ?? 0) + 1;
      scoredCandidates.push({
        sweepIndex: c.sweepIndex,
        pairId: c.pairId,
        league: pair.league,
        eventDescription: pair.eventDescription,
        startsUtc: pair.startsUtc,
        novigMarketId: pair.novigMarketId,
        kalshiTicker: pair.kalshiTicker,
        direction: candDir,
        read1Phase: eval1.phase,
        read2Phase: classifyNovigPhase(c.read2?.novigEventStatus),
        read1Utc: new Date(read1.receivedAtMs).toISOString(),
        read2Utc: c.read2?.novigReceivedAtMs ? new Date(Number(c.read2.novigReceivedAtMs)).toISOString() : null,
        delayMs: c.read2?.novigReceivedAtMs ? Number(c.read2.novigReceivedAtMs) - read1.receivedAtMs : null,
        seq1: read1.novigSeq,
        seq2: null,
        read1NovigCoeff: eval1.novigCoeff,
        read2NovigCoeff: null,
        read1Size: eval1Dir.size,
        read1NetProfit: eval1Dir.netProfit,
        read1Fills: eval1Dir.fills,
        read2Ok: false,
        confirmed: false,
        confirmationReason: reason,
        freshnessReason: null,
        confirmedSize: 0,
        confirmedNetProfit: 0,
        read2Breakdown: null,
        read1Headers: read1.novigHeaders ?? null,
        read2Headers: (c.read2?.novigHeaders ?? null) as NovigCacheHeaders | null,
      });
      continue;
    }

    const pN2 = parseNovigBook(c.read2.novigRaw, pair.novigOutcome0Id, pair.novigOutcome1Id);
    const pK2 = parseKalshiBook(c.read2.kalshiRaw);
    const read2: BookReading = {
      receivedAtMs: Number(c.read2.novigReceivedAtMs),
      novigSeq: pN2.seq,
      novigBook: pN2.book,
      novigHeaders: (c.read2.novigHeaders ?? null) as NovigCacheHeaders | null,
      kalshiBook: pK2,
      novigFeeObj: pair.novigFee as NovigFeeObject | null,
      novigEventStatus: c.read2.novigEventStatus,
    };

    const conf = evaluateConfirmation(read1, read2, candDir);
    confirmationFreshnessReasons[conf.freshness.reason] =
      (confirmationFreshnessReasons[conf.freshness.reason] ?? 0) + 1;

    if (conf.confirmed) {
      g.confirmedLocks += 1;
      if (conf.confirmedNetProfit > g.maxConfirmedProfit) {
        g.maxConfirmedProfit = conf.confirmedNetProfit;
        g.maxConfirmedSize = conf.confirmedSize;
      }
    } else {
      candidateRejectionReasons[conf.reason] = (candidateRejectionReasons[conf.reason] ?? 0) + 1;
    }

    scoredCandidates.push({
      sweepIndex: c.sweepIndex,
      pairId: c.pairId,
      league: pair.league,
      eventDescription: pair.eventDescription,
      startsUtc: pair.startsUtc,
      novigMarketId: pair.novigMarketId,
      kalshiTicker: pair.kalshiTicker,
      direction: candDir,
      read1Phase: eval1.phase,
      read2Phase: conf.read2PairEvaluation.phase,
      read1Utc: new Date(read1.receivedAtMs).toISOString(),
      read2Utc: new Date(read2.receivedAtMs).toISOString(),
      delayMs: conf.delayMs,
      seq1: read1.novigSeq,
      seq2: read2.novigSeq,
      read1NovigCoeff: eval1.novigCoeff,
      read2NovigCoeff: conf.read2PairEvaluation.novigCoeff,
      read1Size: eval1Dir.size,
      read1NetProfit: eval1Dir.netProfit,
      read1Fills: eval1Dir.fills,
      read2Ok: true,
      confirmed: conf.confirmed,
      confirmationReason: conf.reason,
      freshnessReason: conf.freshness.reason,
      confirmedSize: conf.confirmedSize,
      confirmedNetProfit: conf.confirmedNetProfit,
      read2Breakdown: {
        novigPrincipal: conf.read2Evaluation.novigPrincipal,
        kalshiPrincipal: conf.read2Evaluation.kalshiPrincipal,
        grossCost: conf.read2Evaluation.grossCost,
        novigFee: conf.read2Evaluation.novigFee,
        kalshiFee: conf.read2Evaluation.kalshiFee,
        totalCost: conf.read2Evaluation.totalCost,
        netProfit: conf.read2Evaluation.netProfit,
        avgCostBeforeFees: conf.read2Evaluation.avgCostBeforeFees,
        avgCostAfterFees: conf.read2Evaluation.avgCostAfterFees,
        fills: conf.read2Evaluation.fills,
      },
      read1Headers: read1.novigHeaders ?? null,
      read2Headers: read2.novigHeaders ?? null,
    });
  }

  // Pre-declared verdict:
  // "Signal if at least three games each show a confirmed lock worth $5 or more,
  //  or any game shows one worth $20 or more. No signal otherwise."
  const perGameList = [...perGame.values()].map((g) => ({
    pairId: g.pairId,
    league: g.league,
    eventDescription: g.eventDescription,
    startsUtc: g.startsUtc,
    novigMarketId: g.novigMarketId,
    kalshiTicker: g.kalshiTicker,
    overall: g.overall,
    pregame: g.pregame,
    live: g.live,
    unknownPhase: g.unknownPhase,
    beforeScheduledStart: g.beforeScheduledStart,
    atOrAfterScheduledStart: g.atOrAfterScheduledStart,
    novigSeqTransitions: g.novigSeqTransitions,
    topDepthNovig: summarizeNumbers(g.topDepthNovigContracts),
    topDepthKalshi: summarizeNumbers(g.topDepthKalshiContracts),
    candidateLocks: g.candidateLocks,
    confirmedLocks: g.confirmedLocks,
    maxConfirmedProfit: g.maxConfirmedProfit,
    maxConfirmedSize: g.maxConfirmedSize,
  }));

  const gamesWithAnyConfirmedLock = perGameList.filter((g) => g.confirmedLocks > 0);
  const gamesWithConfirmedAtLeast5 = perGameList.filter((g) => g.maxConfirmedProfit >= 5.0);
  const gamesWithConfirmedAtLeast20 = perGameList.filter((g) => g.maxConfirmedProfit >= 20.0);

  const isSignal = gamesWithConfirmedAtLeast5.length >= 3 || gamesWithConfirmedAtLeast20.length >= 1;
  const verdict = isSignal ? "signal" : "no signal";

  const confirmedLocksList = scoredCandidates
    .filter((c) => c.confirmed)
    .sort((a, b) => b.confirmedNetProfit - a.confirmedNetProfit);

  const locksGoneAtRead2 = scoredCandidates.filter(
    (c) => c.confirmationReason === "lock_gone_at_read2"
  ).length;
  const locksRejectedStale = scoredCandidates.filter((c) =>
    c.confirmationReason.startsWith("novig_stale:")
  ).length;

  const score = {
    scoredAtUtc: new Date().toISOString(),
    verdict,
    predeclaredRule: {
      rule: "Signal if >= 3 games each show a confirmed lock worth >= $5.00, OR >= 1 game shows a confirmed lock worth >= $20.00; no signal otherwise.",
      gamesWithAnyConfirmedLock: gamesWithAnyConfirmedLock.length,
      gamesWithConfirmedAtLeast5: gamesWithConfirmedAtLeast5.length,
      gamesWithConfirmedAtLeast20: gamesWithConfirmedAtLeast20.length,
      gamesWithConfirmedAtLeast5Ids: gamesWithConfirmedAtLeast5.map((g) => ({
        pairId: g.pairId,
        maxConfirmedProfit: g.maxConfirmedProfit,
        maxConfirmedSize: g.maxConfirmedSize,
      })),
      gamesWithConfirmedAtLeast20Ids: gamesWithConfirmedAtLeast20.map((g) => ({
        pairId: g.pairId,
        maxConfirmedProfit: g.maxConfirmedProfit,
        maxConfirmedSize: g.maxConfirmedSize,
      })),
    },
    pairsSummary: {
      windowStartUtc: pairsData.windowStartUtc,
      windowEndUtc: pairsData.windowEndUtc,
      novigEventsInWindow: pairsData.novigEventsInWindow,
      novigEventsInWindowByLeague: pairsData.novigEventsInWindowByLeague,
      pairedCount: pairsData.pairedCount,
      pairedByLeague: pairsData.pairedByLeague,
      droppedCount: pairsData.droppedCount,
      droppedByReason: pairsData.droppedByReason,
      dropped: pairsData.dropped,
    },
    recordingSummary: {
      startedUtc: recordMeta?.startedUtc ?? null,
      endedUtc: recordMeta?.updatedUtc ?? null,
      stopReason: recordMeta?.stopReason ?? null,
      sweepsCount: sweeps.length,
      completeSweepsCount: sweeps.filter((s) => s.complete).length,
      sweepDurationMs: summarizeNumbers(sweepDurationsMs),
      bookSkewMs: summarizeNumbers(skewsMs),
      totalPairSnapshots,
      validPairSnapshots,
      errorPairSnapshots,
      errorStatusCounts,
      errorMinutesAfterStart: summarizeNumbers(errorMinutesAfterStart),
      hosts: requestState?.hosts ?? null,
    },
    crossesAndLocksSummary: {
      sweepsWithAnyGrossCross,
      shareOfSweepsWithGrossCross:
        sweeps.length > 0 ? sweepsWithAnyGrossCross / sweeps.length : 0,
      pairSnapshotsWithGrossCross,
      shareOfPairSnapshotsWithGrossCross:
        validPairSnapshots > 0 ? pairSnapshotsWithGrossCross / validPairSnapshots : 0,
      pairSnapshotsWithCandidateLock,
      byPhase: overallPhaseTotals,
      byScheduledStartTime: timePhaseTotals,
      statusFeeSensitivity: {
        locksIfTimeBasedPregame003Live006: sensitivityLocksTimeBasedFee,
        locksIfAllPregame003EvenLive: sensitivityLocksAllPregameFee,
      },
      closestNetSnapshots: closestNetSnapshots
        .sort((a, b) => (a.netPairCostTimeBasedFee ?? 9) - (b.netPairCostTimeBasedFee ?? 9))
        .slice(0, 15),
      candidateLocksLogged: scoredCandidates.length,
      candidateLocksDistinctGames: new Set(scoredCandidates.map((c) => c.pairId)).size,
      confirmedLocksCount: confirmedLocksList.length,
      confirmedLocksDistinctGames: gamesWithAnyConfirmedLock.length,
      locksGoneAtRead2,
      locksRejectedStale,
      candidateRejectionReasons,
      confirmationFreshnessReasons,
    },
    novigStalenessSweeps,
    depthAtBestPrices: {
      overall: {
        novigContracts: summarizeNumbers(depthNovigAll),
        kalshiContracts: summarizeNumbers(depthKalshiAll),
      },
      pregame: {
        novigContracts: summarizeNumbers(depthNovigPregame),
        kalshiContracts: summarizeNumbers(depthKalshiPregame),
      },
      live: {
        novigContracts: summarizeNumbers(depthNovigLive),
        kalshiContracts: summarizeNumbers(depthKalshiLive),
      },
      beforeScheduledStart: {
        novigContracts: summarizeNumbers(depthNovigBeforeStart),
        kalshiContracts: summarizeNumbers(depthKalshiBeforeStart),
      },
      atOrAfterScheduledStart: {
        novigContracts: summarizeNumbers(depthNovigAfterStart),
        kalshiContracts: summarizeNumbers(depthKalshiAfterStart),
      },
      byLeague: Object.fromEntries(
        Object.entries(depthByLeague).map(([lg, d]) => [
          lg,
          {
            novigContracts: summarizeNumbers(d.novig),
            kalshiContracts: summarizeNumbers(d.kalshi),
          },
        ])
      ),
    },
    topConfirmedLocks: confirmedLocksList.slice(0, 10),
    allCandidatesSummary: scoredCandidates.slice(0, 50),
    perGame: perGameList,
  };

  fs.writeFileSync(scoreOutPath, JSON.stringify(score, null, 2), "utf8");
  console.log(`Wrote ${scoreOutPath}`);
  console.log(`VERDICT: ${verdict.toUpperCase()}`);
  console.log(
    `Sweeps=${sweeps.length} (median=${((score.recordingSummary.sweepDurationMs.median ?? 0) / 1000).toFixed(1)}s) | ValidSnapshots=${validPairSnapshots} | GrossCrossSweeps=${sweepsWithAnyGrossCross}/${sweeps.length} | GrossCrossPairSnaps=${pairSnapshotsWithGrossCross}/${validPairSnapshots}`
  );
  console.log(
    `Candidates=${scoredCandidates.length} | Confirmed=${confirmedLocksList.length} (games>=$5: ${gamesWithConfirmedAtLeast5.length}, games>=$20: ${gamesWithConfirmedAtLeast20.length}) | GoneAtRead2=${locksGoneAtRead2} | RejectedStale=${locksRejectedStale}`
  );
  logProgress(
    "score",
    `verdict=${verdict.replace(" ", "_")} sweeps=${sweeps.length} candidates=${scoredCandidates.length} confirmed=${confirmedLocksList.length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
