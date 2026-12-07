/**
 * Rules for two forward tests, fixed on 2026-12-07 before the recorder (recorder.ts) had written a line.
 * Both are read-only: they score recorded public quotes and never place an order.
 *
 * TEST E: does an earlier public signal lead Kalshi's weekly executive-order market (series KXEOWEEK)?
 *   Background: across 29 orders (June to December 2026) the market was at 90 cents or more before the White House
 *   posted the text in 19, a median of 5.6 hours early. The question is whether a public source explains that.
 *   Signal: the first time this recorder sees either
 *     (a) an entry on the President's public schedule, dated today or later, that matches SCHEDULE_SIGNAL, or
 *     (b) a news headline that matches NEWS_SIGNAL and was published at most NEWS_MAX_AGE_MS before it was seen.
 *   One signal per counting week and strike: the strike is the lowest "at least k" not yet decided by orders the
 *   White House feed has already posted for that week (nextStrike). Later signals for the same week and strike
 *   are ignored.
 *   Entry: the YES ask of that strike in the first recorded book at least ENTRY_DELAY_MS after the signal, if it
 *   shows at least MIN_SIZE contracts and costs at most MAX_ENTRY. No such quote within ENTRY_WINDOW_MS means no
 *   entry, and the signal is still counted in coverage.
 *   Profit per contract: settlement (1 or 0) less the ask less the taker fee, held to settlement.
 *   Lead: for signals whose strike is later decided by a posted order, the time from the signal to the market's
 *   last crossing of CROSS_PRICE before the post (the first trade at or above it that no later pre-post trade
 *   undoes). Positive means the signal came first.
 *   PASS needs all of: at least E_MIN_SIGNALS entered signals; mean profit above E_MIN_MEAN with a t statistic
 *   (clustered by week) of at least E_MIN_T; positive mean in both halves by time; and among signals whose strike
 *   was decided by an order, at least half lead the crossing by LEAD_MS or more.
 *   Anything else is a fail. A year with fewer than E_MIN_SIGNALS entered signals is "not enough data".
 *
 * TEST P: when a House discharge petition gains a signature while it stands at 200 to 217, is the Kalshi market on
 * it reaching 218 still offered below its eventual value?
 *   Signal: a poll of the Clerk's page in which this recorder sees the count rise, with the new count from
 *   P_MIN_COUNT to P_MAX_COUNT. A count already in that range when recording began is not a signal.
 *   Entry: as in test E, with the same delay, size, price cap and window.
 *   Unit: the petition. Signals of one petition are averaged into one observation.
 *   PASS needs at least P_MIN_PETITIONS petitions with a signal, an entry in at least half of them, and a mean
 *   profit whose 95% lower bound (bootstrap over petitions) is above zero.
 *   That bar will take years at the rate petitions reach 200. Until then the recording answers a narrower
 *   question that is reported as description only: was there an executable quote at all, and did it move with
 *   the count.
 */
export const TAKER_FEE = 0.07;
export const ENTRY_DELAY_MS = 60_000;
export const ENTRY_WINDOW_MS = 10 * 60_000;
export const MIN_SIZE = 1;
export const MAX_ENTRY = 0.9;
export const CROSS_PRICE = 0.8;
export const LEAD_MS = 10 * 60_000;
export const NEWS_MAX_AGE_MS = 6 * 3_600_000;
export const E_MIN_SIGNALS = 10;
export const E_MIN_MEAN = 0.02;
export const E_MIN_T = 2.5;
export const P_MIN_COUNT = 200;
export const P_MAX_COUNT = 217;
export const P_MIN_PETITIONS = 30;

/** A schedule entry that announces a signing. */
export const SCHEDULE_SIGNAL = /\bexecutive orders?\b|\bsigns?\b.{0,40}\borders?\b/i;

/** A headline that says an order is about to be signed. Reports of an order already signed do not count. */
export const NEWS_SIGNAL =
  /\b(?:to sign|will sign|expected to sign|set to sign|plans to sign|poised to sign|preparing to sign|planning to sign)\b.{0,80}\bexecutive orders?\b|\bexecutive orders?\b.{0,60}\b(?:to be signed|expected (?:today|tomorrow|this week|soon)|coming (?:today|tomorrow|this week|soon))/i;

export const fee = (price: number): number => TAKER_FEE * price * (1 - price);

export function scheduleSignal(details: string): boolean {
  return SCHEDULE_SIGNAL.test(details);
}

export function newsSignal(title: string, publishedMs: number, seenMs: number): boolean {
  if (!NEWS_SIGNAL.test(title)) return false;
  return seenMs - publishedMs <= NEWS_MAX_AGE_MS && publishedMs <= seenMs + 5 * 60_000;
}

/** The lowest "at least k" strike that the orders already posted for the week have not decided. */
export function nextStrike(ordersPostedThisWeek: number): number {
  return ordersPostedThisWeek + 1;
}

/**
 * The Saturday (UTC date string) that ends the Sunday-to-Saturday counting week containing an Eastern calendar date.
 * KXEOWEEK event tickers carry that Saturday.
 */
export function weekEnding(easternDate: string): string {
  const d = new Date(`${easternDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (6 - d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}

export interface Quote {
  /** when the book was read, epoch ms */
  ts: number;
  /** best YES ask and its size; undefined when the book has no ask */
  ask?: number;
  askSize?: number;
}

/** The entry a follower would have had: the first qualifying book inside the window, or null. */
export function entry(signalMs: number, quotes: readonly Quote[]): { ts: number; price: number } | null {
  for (const q of quotes) {
    if (q.ts < signalMs + ENTRY_DELAY_MS) continue;
    if (q.ts > signalMs + ENTRY_DELAY_MS + ENTRY_WINDOW_MS) return null;
    if (q.ask === undefined || (q.askSize ?? 0) < MIN_SIZE) continue;
    return q.ask <= MAX_ENTRY ? { ts: q.ts, price: q.ask } : null;
  }
  return null;
}

export function profitPerContract(entryPrice: number, settledYes: boolean): number {
  return (settledYes ? 1 : 0) - entryPrice - fee(entryPrice);
}

/**
 * The market's last crossing of CROSS_PRICE before the official post: the first trade at or above it after the
 * last trade below it. Null when the last pre-post trade is below the line or there is no trade.
 */
export function lastCrossing(trades: readonly { ts: number; yes: number }[], postMs: number): number | null {
  const before = trades.filter((t) => t.ts < postMs);
  let k = before.length - 1;
  if (k < 0 || before[k]!.yes < CROSS_PRICE) return null;
  while (k >= 0 && before[k]!.yes >= CROSS_PRICE) k--;
  return before[k + 1]!.ts;
}

/** Signatures on a Clerk petition page: one table row per signer, each carrying a signing date. */
export function countSignatures(html: string): number | null {
  const body = html.match(/<tbody[\s\S]*?<\/tbody>/i)?.[0];
  if (!body) return null;
  const rows = body.match(/<tr[\s>][\s\S]*?<\/tr>/gi) ?? [];
  const dated = rows.filter((r) => /(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?,\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4}/.test(r));
  return dated.length;
}

/** A petition signal: the count rose, and the new count is in the band. */
export function petitionSignal(previous: number | null, current: number): boolean {
  return previous !== null && current > previous && current >= P_MIN_COUNT && current <= P_MAX_COUNT;
}
