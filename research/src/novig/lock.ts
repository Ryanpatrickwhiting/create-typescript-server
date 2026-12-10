/**
 * Pure functions for Test N (pilot): Kalshi vs Novig cross-venue lock pricing,
 * depth walking, fees, and confirmation rule.
 *
 * Pre-declared rules (research/reports/predeclared-2026-12-08-makers.md):
 * - Kalshi taker fee: 0.07 * p * (1 - p) * contracts, rounded up to the cent on the order.
 *   (Conservative ambiguity choice: when walking multiple Kalshi price levels, round up to
 *   the cent per filled Kalshi price level; identical to whole-order rounding on 1 level and
 *   at most $0.01/level worse for the idea on multi-level fills.)
 * - Novig taker fee: coeff * p * (1 - p) * contracts, exact (no cent rounding), with coeff
 *   from the market's fee object (preGame vs live) according to status. If status is unknown
 *   or ambiguous, use the higher (live) coefficient.
 * - Size: largest whole-contract size for which the next contract still adds profit, walking
 *   both books (each level's available qty floored to whole contracts).
 * - Confirmation: second reading 6 to 20 seconds later; only the second reading's prices and
 *   sizes count; Novig's sequence number must have advanced, or its book must be unchanged at
 *   a demonstrably fresh read (not a stale cached copy).
 */

export interface BookLevel {
  /** Price in dollars in (0, 1). */
  price: number;
  /** Available size in contracts (Novig raw qty / 100; Kalshi contracts). */
  qty: number;
}

export interface TwoOutcomeBook {
  /** Resting bids for Team 0 (Novig outcome 0; Kalshi team0 YES), sorted price descending. */
  team0Bids: BookLevel[];
  /** Resting bids for Team 1 (Novig outcome 1; Kalshi team0 NO), sorted price descending. */
  team1Bids: BookLevel[];
}

export interface NovigFeeObject {
  preGame?: { coefficient?: string | number | null; makerCredit?: string | number | null } | null;
  live?: { coefficient?: string | number | null; makerCredit?: string | number | null } | null;
  coefficient?: string | number | null;
  makerCredit?: string | number | null;
  charged?: string | null;
}

export type MarketPhase = "pregame" | "live" | "unknown";

export type LockDirection = "BUY_NOVIG_T0_KALSHI_T1" | "BUY_KALSHI_T0_NOVIG_T1";

export interface FillSegment {
  pNovig: number;
  pKalshi: number;
  qty: number;
}

export interface DirectionEvaluation {
  direction: LockDirection;
  isLock: boolean;
  size: number;
  novigPrincipal: number;
  kalshiPrincipal: number;
  grossCost: number;
  novigFee: number;
  kalshiFee: number;
  totalCost: number;
  netProfit: number;
  avgCostBeforeFees: number | null;
  avgCostAfterFees: number | null;
  fills: FillSegment[];
  topNovigAsk: BookLevel | null;
  topKalshiAsk: BookLevel | null;
  bestGrossPairCost: number | null;
  bestNetPairCostAtTopDepth: number | null;
}

export interface PairEvaluation {
  phase: MarketPhase;
  novigCoeff: number;
  dirA: DirectionEvaluation;
  dirB: DirectionEvaluation;
  bestLock: DirectionEvaluation | null;
  hasGrossCross: boolean;
  smallestGrossPairCost: number | null;
  smallestNetPairCost: number | null;
}

export interface NovigCacheHeaders {
  cacheControl?: string | null;
  ageSeconds?: number | null;
  dateMs?: number | null;
  cacheStatus?: string | null;
}

export interface BookReading {
  receivedAtMs: number;
  novigSeq: number | null;
  novigBook: TwoOutcomeBook;
  novigHeaders?: NovigCacheHeaders | null;
  kalshiBook: TwoOutcomeBook;
  novigFeeObj?: NovigFeeObject | null;
  novigEventStatus?: string | null;
}

export interface FreshnessResult {
  fresh: boolean;
  reason: string;
  seqDelta: number | null;
}

export interface ConfirmationResult {
  confirmed: boolean;
  reason: string;
  delayMs: number;
  timingOk: boolean;
  freshness: FreshnessResult;
  direction: LockDirection;
  read2Evaluation: DirectionEvaluation;
  read2PairEvaluation: PairEvaluation;
  confirmedSize: number;
  confirmedNetProfit: number;
}

const DEFAULT_PREGAME_NOVIG_COEFF = 0.03;
const DEFAULT_LIVE_NOVIG_COEFF = 0.06;
const KALSHI_TAKER_COEFF = 0.07;

function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

function parsePositiveNumber(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Classify a Novig event status into pregame, live, or unknown.
 */
export function classifyNovigPhase(eventStatus?: string | null): MarketPhase {
  if (!eventStatus) return "unknown";
  const s = eventStatus.trim().toUpperCase();
  if (s === "OPEN_PREGAME" || s === "PREGAME" || s === "PRE_GAME") return "pregame";
  if (s === "OPEN_INGAME" || s === "INGAME" || s === "IN_GAME" || s === "LIVE") return "live";
  return "unknown";
}

/**
 * Return Novig's taker fee coefficient from the market's fee object and status.
 * If status is unknown/ambiguous, takes the higher (worse-for-the-idea) coefficient.
 */
export function novigFeeCoefficient(
  fee: NovigFeeObject | null | undefined,
  eventStatus: string | null | undefined
): number {
  const phase = classifyNovigPhase(eventStatus);
  const pre = parsePositiveNumber(fee?.preGame?.coefficient) ?? DEFAULT_PREGAME_NOVIG_COEFF;
  const live =
    parsePositiveNumber(fee?.live?.coefficient) ??
    parsePositiveNumber(fee?.coefficient) ??
    DEFAULT_LIVE_NOVIG_COEFF;

  if (phase === "pregame") return pre;
  if (phase === "live") return live;
  return Math.max(pre, live);
}

/**
 * Kalshi taker fee: 0.07 * p * (1 - p) * contracts, rounded up to the nearest cent.
 * Cleans IEEE-754 floating-point noise at 1e-9 cents before ceiling.
 */
export function kalshiTakerFee(price: number, contracts: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(contracts)) return 0;
  if (contracts <= 0 || price <= 0 || price >= 1) return 0;
  const rawCents = KALSHI_TAKER_COEFF * price * (1 - price) * contracts * 100;
  const cleanedCents = Math.round(rawCents * 1e9) / 1e9;
  return Math.ceil(cleanedCents) / 100;
}

/**
 * Novig taker fee: coeff * p * (1 - p) * contracts, exact (no cent rounding).
 */
export function novigTakerFee(price: number, contracts: number, coefficient: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(contracts) || !Number.isFinite(coefficient)) return 0;
  if (contracts <= 0 || price <= 0 || price >= 1 || coefficient <= 0) return 0;
  return coefficient * price * (1 - price) * contracts;
}

/**
 * Convert resting bids on the opposite outcome into ask levels to buy this outcome,
 * aggregated by price and sorted ascending (cheapest ask first).
 */
export function bidsToAsks(oppositeBids: BookLevel[]): BookLevel[] {
  const byPrice = new Map<number, number>();
  for (const lv of oppositeBids) {
    if (!Number.isFinite(lv.price) || !Number.isFinite(lv.qty) || lv.qty <= 0) continue;
    const askPrice = round6(1 - lv.price);
    if (askPrice <= 0 || askPrice >= 1) continue;
    byPrice.set(askPrice, (byPrice.get(askPrice) ?? 0) + lv.qty);
  }
  return [...byPrice.entries()]
    .map(([price, qty]) => ({ price, qty: round6(qty) }))
    .sort((a, b) => a.price - b.price);
}

/**
 * Aggregate and sort bids descending by price.
 */
export function normalizeBids(levels: BookLevel[]): BookLevel[] {
  const byPrice = new Map<number, number>();
  for (const lv of levels) {
    if (!Number.isFinite(lv.price) || !Number.isFinite(lv.qty) || lv.qty <= 0) continue;
    const price = round6(lv.price);
    if (price <= 0 || price >= 1) continue;
    byPrice.set(price, (byPrice.get(price) ?? 0) + lv.qty);
  }
  return [...byPrice.entries()]
    .map(([price, qty]) => ({ price, qty: round6(qty) }))
    .sort((a, b) => b.price - a.price);
}

/**
 * Parse a raw Novig /book JSON payload into normalized two-outcome bids (converting qty / 100).
 */
export function parseNovigBook(
  rawBook: unknown,
  outcome0Id: string,
  outcome1Id: string
): { seq: number | null; book: TwoOutcomeBook } {
  const obj = rawBook as Record<string, unknown> | null | undefined;
  const rawSeq = obj?.seq;
  const seq = typeof rawSeq === "number" && Number.isFinite(rawSeq) ? rawSeq : null;
  const orders = (obj?.orders ?? {}) as Record<string, unknown>;

  const parseSide = (outcomeId: string): BookLevel[] => {
    const arr = orders[outcomeId];
    if (!Array.isArray(arr)) return [];
    const levels: BookLevel[] = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const price = Number(rec.price);
      const rawQty = Number(rec.qty ?? rec.quantity ?? 0);
      if (!Number.isFinite(price) || !Number.isFinite(rawQty) || rawQty <= 0) continue;
      levels.push({ price, qty: rawQty / 100 });
    }
    return normalizeBids(levels);
  };

  return {
    seq,
    book: {
      team0Bids: parseSide(outcome0Id),
      team1Bids: parseSide(outcome1Id),
    },
  };
}

/**
 * Parse a raw Kalshi /orderbook JSON payload (supports both orderbook_fp and legacy orderbook).
 */
export function parseKalshiBook(rawBook: unknown): TwoOutcomeBook {
  const obj = rawBook as Record<string, unknown> | null | undefined;
  const obFp = obj?.orderbook_fp as Record<string, unknown> | undefined;
  if (obFp && (Array.isArray(obFp.yes_dollars) || Array.isArray(obFp.no_dollars))) {
    const parseFp = (arr: unknown): BookLevel[] => {
      if (!Array.isArray(arr)) return [];
      const levels: BookLevel[] = [];
      for (const lv of arr) {
        if (!Array.isArray(lv) || lv.length < 2) continue;
        const price = Number(lv[0]);
        const qty = Number(lv[1]);
        if (Number.isFinite(price) && Number.isFinite(qty) && qty > 0) {
          levels.push({ price, qty });
        }
      }
      return normalizeBids(levels);
    };
    return {
      team0Bids: parseFp(obFp.yes_dollars),
      team1Bids: parseFp(obFp.no_dollars),
    };
  }

  const ob = obj?.orderbook as Record<string, unknown> | undefined;
  if (ob && (Array.isArray(ob.yes) || Array.isArray(ob.no))) {
    const parseLegacy = (arr: unknown): BookLevel[] => {
      if (!Array.isArray(arr)) return [];
      const levels: BookLevel[] = [];
      for (const lv of arr) {
        if (!Array.isArray(lv) || lv.length < 2) continue;
        const price = Number(lv[0]) / 100;
        const qty = Number(lv[1]);
        if (Number.isFinite(price) && Number.isFinite(qty) && qty > 0) {
          levels.push({ price, qty });
        }
      }
      return normalizeBids(levels);
    };
    return {
      team0Bids: parseLegacy(ob.yes),
      team1Bids: parseLegacy(ob.no),
    };
  }

  return { team0Bids: [], team1Bids: [] };
}

/**
 * Compute exact total cost, fees, and net profit for a list of fill segments.
 * Kalshi taker fee is rounded up to the cent per distinct Kalshi price level
 * (identical to whole-order rounding for 1 level; conservatively >= whole-order rounding
 * by at most $0.01 per additional price level).
 */
export function costOfFills(
  fills: FillSegment[],
  novigCoeff: number
): {
  size: number;
  novigPrincipal: number;
  kalshiPrincipal: number;
  grossCost: number;
  novigFee: number;
  kalshiFee: number;
  totalCost: number;
  netProfit: number;
} {
  let size = 0;
  let novigPrincipal = 0;
  let kalshiPrincipal = 0;
  let novigFee = 0;
  const kalshiQtyByPrice = new Map<number, number>();

  for (const seg of fills) {
    if (seg.qty <= 0) continue;
    size += seg.qty;
    novigPrincipal += seg.pNovig * seg.qty;
    kalshiPrincipal += seg.pKalshi * seg.qty;
    novigFee += novigTakerFee(seg.pNovig, seg.qty, novigCoeff);
    kalshiQtyByPrice.set(seg.pKalshi, (kalshiQtyByPrice.get(seg.pKalshi) ?? 0) + seg.qty);
  }

  let kalshiFee = 0;
  for (const [pK, qK] of kalshiQtyByPrice.entries()) {
    kalshiFee += kalshiTakerFee(pK, qK);
  }

  const grossCost = novigPrincipal + kalshiPrincipal;
  const totalCost = grossCost + novigFee + kalshiFee;
  const netProfit = size - totalCost;
  return {
    size,
    novigPrincipal,
    kalshiPrincipal,
    grossCost,
    novigFee,
    kalshiFee,
    totalCost,
    netProfit,
  };
}

/**
 * Walk both ask ladders to find the largest profitable whole-contract size and exact cost.
 */
export function evaluateDirection(
  direction: LockDirection,
  novigAsks: BookLevel[],
  kalshiAsks: BookLevel[],
  novigCoeff: number
): DirectionEvaluation {
  const topNovigAsk = novigAsks[0] ?? null;
  const topKalshiAsk = kalshiAsks[0] ?? null;
  const bestGrossPairCost =
    topNovigAsk && topKalshiAsk ? round6(topNovigAsk.price + topKalshiAsk.price) : null;

  let bestNetPairCostAtTopDepth: number | null = null;
  if (topNovigAsk && topKalshiAsk) {
    const topWholeQty = Math.floor(Math.min(topNovigAsk.qty, topKalshiAsk.qty));
    const evalQty = topWholeQty >= 1 ? topWholeQty : 1;
    const c = costOfFills([{ pNovig: topNovigAsk.price, pKalshi: topKalshiAsk.price, qty: evalQty }], novigCoeff);
    bestNetPairCostAtTopDepth = round6(c.totalCost / evalQty);
  }

  // Floor each level's available qty to whole contracts (conservative: no fractional dust).
  const nLevels = novigAsks
    .map((lv) => ({ price: lv.price, qty: Math.floor(lv.qty) }))
    .filter((lv) => lv.qty >= 1);
  const kLevels = kalshiAsks
    .map((lv) => ({ price: lv.price, qty: Math.floor(lv.qty) }))
    .filter((lv) => lv.qty >= 1);

  const candidateSegments: FillSegment[] = [];
  let i = 0;
  let j = 0;
  let remN = nLevels[0]?.qty ?? 0;
  let remK = kLevels[0]?.qty ?? 0;

  while (i < nLevels.length && j < kLevels.length) {
    const pN = nLevels[i].price;
    const pK = kLevels[j].price;

    // Unrounded marginal cost per contract (strictly increasing as pN, pK increase).
    const marginalCost =
      pN + pK + novigTakerFee(pN, 1, novigCoeff) + KALSHI_TAKER_COEFF * pK * (1 - pK);
    if (marginalCost >= 1.0) {
      break;
    }

    const segQty = Math.min(remN, remK);
    if (segQty > 0) {
      candidateSegments.push({ pNovig: pN, pKalshi: pK, qty: segQty });
    }

    remN -= segQty;
    remK -= segQty;
    if (remN <= 0) {
      i++;
      remN = nLevels[i]?.qty ?? 0;
    }
    if (remK <= 0) {
      j++;
      remK = kLevels[j]?.qty ?? 0;
    }
  }

  // Pick the prefix of candidate segments that maximizes exact netProfit (requiring > 0),
  // so a trailing segment cannot reduce profit via Kalshi's cent rounding.
  let bestFills: FillSegment[] = [];
  let bestTotals = costOfFills([], novigCoeff);

  for (let k = 1; k <= candidateSegments.length; k++) {
    const prefix = candidateSegments.slice(0, k);
    const totals = costOfFills(prefix, novigCoeff);
    if (totals.netProfit > 0 && totals.netProfit >= bestTotals.netProfit - 1e-12) {
      bestFills = prefix;
      bestTotals = totals;
    }
  }

  const isLock = bestTotals.size > 0 && bestTotals.netProfit > 0;
  return {
    direction,
    isLock,
    size: isLock ? bestTotals.size : 0,
    novigPrincipal: isLock ? bestTotals.novigPrincipal : 0,
    kalshiPrincipal: isLock ? bestTotals.kalshiPrincipal : 0,
    grossCost: isLock ? bestTotals.grossCost : 0,
    novigFee: isLock ? bestTotals.novigFee : 0,
    kalshiFee: isLock ? bestTotals.kalshiFee : 0,
    totalCost: isLock ? bestTotals.totalCost : 0,
    netProfit: isLock ? bestTotals.netProfit : 0,
    avgCostBeforeFees: isLock ? bestTotals.grossCost / bestTotals.size : null,
    avgCostAfterFees: isLock ? bestTotals.totalCost / bestTotals.size : null,
    fills: isLock ? bestFills : [],
    topNovigAsk,
    topKalshiAsk,
    bestGrossPairCost,
    bestNetPairCostAtTopDepth,
  };
}

/**
 * Evaluate both lock directions for a synchronized pair of books.
 */
export function evaluatePairLock(
  novigBook: TwoOutcomeBook,
  kalshiBook: TwoOutcomeBook,
  novigFeeObj: NovigFeeObject | null | undefined,
  novigEventStatus: string | null | undefined
): PairEvaluation {
  const phase = classifyNovigPhase(novigEventStatus);
  const novigCoeff = novigFeeCoefficient(novigFeeObj, novigEventStatus);

  // Direction A: Buy Team 0 on Novig (against Novig team1Bids) + Buy Team 1 on Kalshi (NO on km0 = against Kalshi team0Bids)
  const dirA = evaluateDirection(
    "BUY_NOVIG_T0_KALSHI_T1",
    bidsToAsks(novigBook.team1Bids),
    bidsToAsks(kalshiBook.team0Bids),
    novigCoeff
  );

  // Direction B: Buy Team 0 on Kalshi (YES on km0 = against Kalshi team1Bids) + Buy Team 1 on Novig (against Novig team0Bids)
  const dirB = evaluateDirection(
    "BUY_KALSHI_T0_NOVIG_T1",
    bidsToAsks(novigBook.team0Bids),
    bidsToAsks(kalshiBook.team1Bids),
    novigCoeff
  );

  let bestLock: DirectionEvaluation | null = null;
  if (dirA.isLock && dirB.isLock) {
    bestLock = dirA.netProfit >= dirB.netProfit ? dirA : dirB;
  } else if (dirA.isLock) {
    bestLock = dirA;
  } else if (dirB.isLock) {
    bestLock = dirB;
  }

  const grossCandidates = [dirA.bestGrossPairCost, dirB.bestGrossPairCost].filter(
    (x): x is number => x !== null
  );
  const smallestGrossPairCost =
    grossCandidates.length > 0 ? Math.min(...grossCandidates) : null;

  const netCandidates = [
    dirA.bestNetPairCostAtTopDepth,
    dirB.bestNetPairCostAtTopDepth,
    dirA.avgCostAfterFees,
    dirB.avgCostAfterFees,
  ].filter((x): x is number => x !== null);
  const smallestNetPairCost = netCandidates.length > 0 ? Math.min(...netCandidates) : null;

  const hasGrossCross = smallestGrossPairCost !== null && smallestGrossPairCost < 1.0 - 1e-9;

  return {
    phase,
    novigCoeff,
    dirA,
    dirB,
    bestLock,
    hasGrossCross,
    smallestGrossPairCost,
    smallestNetPairCost,
  };
}

/**
 * Compare two normalized two-outcome books for exact equality of price/qty levels.
 */
export function booksEqual(a: TwoOutcomeBook, b: TwoOutcomeBook): boolean {
  const sideEq = (x: BookLevel[], y: BookLevel[]): boolean => {
    const nx = normalizeBids(x);
    const ny = normalizeBids(y);
    if (nx.length !== ny.length) return false;
    for (let i = 0; i < nx.length; i++) {
      if (Math.abs(nx[i].price - ny[i].price) > 1e-9) return false;
      if (Math.abs(nx[i].qty - ny[i].qty) > 1e-6) return false;
    }
    return true;
  };
  return sideEq(a.team0Bids, b.team0Bids) && sideEq(a.team1Bids, b.team1Bids);
}

/**
 * Parse max-age + stale-while-revalidate window (in ms) from a Cache-Control header.
 * Defaults to 10,000 ms (matching Novig's observed max-age=5, stale-while-revalidate=5).
 */
export function parseCacheWindowMs(cacheControl?: string | null): number {
  const defaultMs = 10_000;
  if (!cacheControl) return defaultMs;
  const maMatch = /max-age\s*=\s*(\d+)/i.exec(cacheControl);
  const swrMatch = /stale-while-revalidate\s*=\s*(\d+)/i.exec(cacheControl);
  const maxAgeSec = maMatch ? Number(maMatch[1]) : 5;
  const swrSec = swrMatch ? Number(swrMatch[1]) : 5;
  const totalMs = (maxAgeSec + swrSec) * 1000;
  return Number.isFinite(totalMs) && totalMs > 0 ? Math.max(defaultMs, totalMs) : defaultMs;
}

/**
 * Determine whether Novig's second reading is fresh (not a stale cached copy).
 *
 * Fresh iff:
 * - seq strictly increased (seq2 > seq1), OR
 * - seq is unchanged (seq2 === seq1) AND the book is identical AND cache evidence shows
 *   read2 was a fresh read (not served from a pre-read1 cache entry).
 */
export function checkNovigFreshness(read1: BookReading, read2: BookReading): FreshnessResult {
  if (read1.novigSeq === null || read2.novigSeq === null) {
    return { fresh: false, reason: "missing_seq", seqDelta: null };
  }
  const seqDelta = read2.novigSeq - read1.novigSeq;

  if (seqDelta > 0) {
    return { fresh: true, reason: "seq_advanced", seqDelta };
  }
  if (seqDelta < 0) {
    return { fresh: false, reason: "seq_regressed", seqDelta };
  }

  // seq2 === seq1: book must be unchanged AND read2 must be demonstrably fresh.
  if (!booksEqual(read1.novigBook, read2.novigBook)) {
    return { fresh: false, reason: "same_seq_book_changed", seqDelta: 0 };
  }

  const h2 = read2.novigHeaders ?? {};
  const h1 = read1.novigHeaders ?? {};
  const cacheStatus = (h2.cacheStatus ?? "").trim().toUpperCase();
  const delayMs = read2.receivedAtMs - read1.receivedAtMs;
  const cacheWindowMs = parseCacheWindowMs(h2.cacheControl ?? h1.cacheControl);

  if (cacheStatus.includes("STALE")) {
    return { fresh: false, reason: "cache_status_stale", seqDelta: 0 };
  }

  if (h2.ageSeconds !== null && h2.ageSeconds !== undefined && Number.isFinite(h2.ageSeconds)) {
    const originEstimateMs = read2.receivedAtMs - h2.ageSeconds * 1000;
    if (originEstimateMs <= read1.receivedAtMs) {
      return { fresh: false, reason: "age_predates_read1", seqDelta: 0 };
    }
    if (h2.ageSeconds >= 5) {
      return { fresh: false, reason: "age_at_or_above_max_age", seqDelta: 0 };
    }
    return { fresh: true, reason: "unchanged_fresh_by_age", seqDelta: 0 };
  }

  // No Age header available: check cache-status, Date header, and cache TTL window.
  if (cacheStatus === "HIT" || cacheStatus.startsWith("HIT")) {
    return { fresh: false, reason: "cache_hit_without_age", seqDelta: 0 };
  }

  if (
    h1.dateMs !== null &&
    h1.dateMs !== undefined &&
    h2.dateMs !== null &&
    h2.dateMs !== undefined &&
    h2.dateMs <= h1.dateMs
  ) {
    return { fresh: false, reason: "date_header_not_advanced", seqDelta: 0 };
  }

  if (
    cacheStatus === "MISS" ||
    cacheStatus.startsWith("MISS") ||
    cacheStatus.startsWith("REFRESHHIT") ||
    cacheStatus === "BYPASS" ||
    cacheStatus === "EXPIRED" ||
    cacheStatus === "DYNAMIC"
  ) {
    return { fresh: true, reason: "unchanged_fresh_by_cache_miss", seqDelta: 0 };
  }

  if (delayMs > cacheWindowMs) {
    return { fresh: true, reason: "unchanged_fresh_past_cache_window", seqDelta: 0 };
  }

  return { fresh: false, reason: "unchanged_within_cache_window", seqDelta: 0 };
}

/**
 * Apply the pre-declared confirmation rule:
 * - Second reading must be between 6,000 ms and 20,000 ms after read1.
 * - Novig's book at read2 must be fresh (seq advanced, or unchanged at a fresh read).
 * - Only read2's prices, sizes, status, and fees count; must still be a lock in the
 *   same direction as read1's candidate lock.
 */
export function evaluateConfirmation(
  read1: BookReading,
  read2: BookReading,
  candidateDirection: LockDirection
): ConfirmationResult {
  const delayMs = read2.receivedAtMs - read1.receivedAtMs;
  const timingOk = delayMs >= 6_000 && delayMs <= 20_000;
  const freshness = checkNovigFreshness(read1, read2);

  const read2PairEvaluation = evaluatePairLock(
    read2.novigBook,
    read2.kalshiBook,
    read2.novigFeeObj,
    read2.novigEventStatus
  );
  const read2Evaluation =
    candidateDirection === "BUY_NOVIG_T0_KALSHI_T1"
      ? read2PairEvaluation.dirA
      : read2PairEvaluation.dirB;

  if (!timingOk) {
    return {
      confirmed: false,
      reason: delayMs < 6_000 ? "delay_too_short" : "delay_too_long",
      delayMs,
      timingOk,
      freshness,
      direction: candidateDirection,
      read2Evaluation,
      read2PairEvaluation,
      confirmedSize: 0,
      confirmedNetProfit: 0,
    };
  }

  if (!freshness.fresh) {
    return {
      confirmed: false,
      reason: `novig_stale:${freshness.reason}`,
      delayMs,
      timingOk,
      freshness,
      direction: candidateDirection,
      read2Evaluation,
      read2PairEvaluation,
      confirmedSize: 0,
      confirmedNetProfit: 0,
    };
  }

  if (!read2Evaluation.isLock) {
    return {
      confirmed: false,
      reason: "lock_gone_at_read2",
      delayMs,
      timingOk,
      freshness,
      direction: candidateDirection,
      read2Evaluation,
      read2PairEvaluation,
      confirmedSize: 0,
      confirmedNetProfit: 0,
    };
  }

  return {
    confirmed: true,
    reason: `confirmed:${freshness.reason}`,
    delayMs,
    timingOk,
    freshness,
    direction: candidateDirection,
    read2Evaluation,
    read2PairEvaluation,
    confirmedSize: read2Evaluation.size,
    confirmedNetProfit: read2Evaluation.netProfit,
  };
}
