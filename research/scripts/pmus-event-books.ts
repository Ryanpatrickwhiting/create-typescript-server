/**
 * Live order books for every market of one or more Polymarket US events, with the two set structures priced on
 * displayed depth (read-only; public endpoints):
 *
 *   npx tsx scripts/pmus-event-books.ts <eventSlug> [<eventSlug> ...] [--rules] [--max 1000]
 *
 *   YES set: buy YES on every listed market. Pays $1 only if the listed markets are EXHAUSTIVE (read the rules).
 *   NO set:  buy NO on k markets. Pays at least k-1 only if the markets are MUTUALLY EXCLUSIVE (read the rules).
 * Depth is walked level by level; fees are charged per fill under the PMUS_FEE_SCENARIO scenario (see scan.ts).
 */
import { fetchJson } from "../src/lib/http.js";
import { POLYMARKET_US_BASE, getBook } from "../src/venues/polymarketUs.js";
import { orderFee, polymarketUsFeeModel } from "../src/venues/fees.js";
import { polymarketUsScenario } from "../src/arb/scan.js";
import type { Level } from "../src/types.js";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(`--${f}`);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const slugs = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--max"));
const maxSets = Number(opt("max", "1000"));
const fee = polymarketUsFeeModel(polymarketUsScenario());

interface Mkt { slug: string; title: string; active: boolean; closed: boolean; description: string; endDate?: string }

/** Cheapest fills for `qty` contracts from a ladder (best first); null if depth is short. */
function take(ladder: Level[], qty: number): Level[] | null {
  const fills: Level[] = [];
  let left = qty;
  for (const l of ladder) {
    if (left <= 1e-9) break;
    const size = Math.min(left, l.size);
    fills.push({ price: l.price, size });
    left -= size;
  }
  return left > 1e-9 ? null : fills;
}
const cost = (fills: Level[]) => fills.reduce((s, f) => s + f.price * f.size, 0) + orderFee(fee, fills);

for (const slug of slugs) {
  const r = await fetchJson<{ event?: { title?: string; endDate?: string; markets?: Record<string, unknown>[] } }>(`${POLYMARKET_US_BASE}/v1/events/slug/${encodeURIComponent(slug)}`);
  const markets: Mkt[] = (r.event?.markets ?? []).map((m) => ({
    slug: String(m.slug), title: String(m.title ?? m.question ?? ""), active: Boolean(m.active), closed: Boolean(m.closed),
    description: String(m.description ?? ""), endDate: m.endDate == null ? undefined : String(m.endDate),
  }));
  console.log(`\n=== ${slug} | ${r.event?.title} | event end ${r.event?.endDate} | ${markets.length} markets (${markets.filter((m) => m.closed).length} closed) | fee scenario ${polymarketUsScenario()}`);
  const open = markets.filter((m) => m.active && !m.closed);
  const books = await Promise.all(open.map(async (m) => ({ m, book: await getBook(m.slug).catch((e: Error) => (console.log(`  ! ${m.slug}: ${e.message.slice(0, 80)}`), null)) })));
  for (const m of markets.filter((x) => !x.active || x.closed)) console.log(`  (not open) ${m.slug} | ${m.title} active=${m.active} closed=${m.closed}`);
  const rows = books.filter((b): b is { m: Mkt; book: NonNullable<(typeof b)["book"]> } => b.book !== null);
  for (const { m, book } of rows) {
    const lv = (l: Level[]) => l.slice(0, 3).map((x) => `${x.size}@${x.price}`).join(" ") || "-";
    console.log(`  ${m.slug.padEnd(44)} ${m.title.slice(0, 26).padEnd(26)} ${book.state ?? ""} bids ${lv(book.yesBids)} | asks ${lv(book.yesAsks)}`);
    if (flag("rules")) console.log(`      ${m.description.replace(/\s+/g, " ").slice(0, 900)}`);
  }
  if (rows.length < 2) continue;

  // YES set on every open market, sized up while each extra set still costs less than $1.
  if (rows.length === open.length && rows.every((x) => x.book.yesAsks.length)) {
    let best: { n: number; profit: number; outlay: number } | null = null;
    for (let n = 1; n <= maxSets; n++) {
      const legs = rows.map((x) => take(x.book.yesAsks, n));
      if (legs.some((l) => l === null)) break;
      const outlay = legs.reduce((s, l) => s + cost(l!), 0);
      const profit = n - outlay;
      if (!best || profit > best.profit) best = { n, profit, outlay };
    }
    console.log(best && best.profit > 0
      ? `  YES set (needs exhaustive): ${best.n} sets, outlay $${best.outlay.toFixed(2)}, profit $${best.profit.toFixed(2)} (${((best.profit / best.outlay) * 100).toFixed(2)}%)`
      : `  YES set: no profit at displayed depth${best ? ` (1 set costs $${(1 - best.profit / best.n).toFixed(4)})` : ""}`);
  } else console.log("  YES set: not every open market has an ask");

  // NO set: for n sets, include each market whose NO fills (lifting 1 - yesBid) add value; needs payoff k-1 per set.
  let bestNo: { n: number; profit: number; outlay: number; k: number } | null = null;
  for (let n = 1; n <= maxSets; n++) {
    let k = 0, outlay = 0;
    for (const x of rows) {
      const fills = take(x.book.yesBids.map((l) => ({ price: 1 - l.price, size: l.size })), n);
      if (!fills) continue;
      const c = cost(fills);
      if (c < n) { k++; outlay += c; }
    }
    if (k < 2) break;
    const profit = (k - 1) * n - outlay;
    if (!bestNo || profit > bestNo.profit) bestNo = { n, profit, outlay, k };
  }
  console.log(bestNo && bestNo.profit > 0
    ? `  NO set (needs mutually exclusive): ${bestNo.n} sets x ${bestNo.k} markets, outlay $${bestNo.outlay.toFixed(2)}, profit $${bestNo.profit.toFixed(2)} (${((bestNo.profit / bestNo.outlay) * 100).toFixed(2)}%)`
    : "  NO set: no profit at displayed depth");
}
