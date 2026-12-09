import { candidate, continuous, firstAtOrAfter, onPrint, onQuote, opposite, perFill, RULES } from "../../src/makertaker/rules.js";
import type { Fees, Order, Quote, Scenario, Side, Strategy } from "../../src/makertaker/rules.js";
import type { Missing, TapePrint } from "./inputs.js";
import { iso } from "./io.js";

export interface Market {
  books: Quote[];
  after: Quote | undefined;
  beyond: (lower: number) => Quote | undefined;
}

interface Inputs {
  pair: string;
  scenario: Scenario;
  strategy: Strategy;
  side: Side;
  inverted: boolean;
  rest: Market;
  hedge: Market;
  trades: TapePrint[];
  missing: Missing[];
  fees: Fees;
  first: number;
  last: number;
}

export function replay(x: Inputs) {
  const hedgeSide = x.inverted ? opposite(x.side) : x.side;
  const fills = [];
  const episodes: number[] = [];
  let segment: {
    start: number;
    price: number;
  } | null = null;
  let order: Order | null = null;
  let placements = 0, ambiguousPrints = 0, ambiguousSize = 0, missingMs = 0, missingEpisodes = 0;
  let restIndex = -1, hedgeIndex = -1, tradeIndex = 0;
  let joinRestTime = 0, joinHedgeTime = 0;
  const times = [...new Set([...x.rest.books.map(b => b.time), ...x.hedge.books.map(b => b.time)])].sort((a, b) => a - b);
  function closeSegment(t: number) {
    if (segment)
      episodes.push(t - segment.start);
    segment = null;
  }
  for (let pos = 0; pos < times.length; pos++) {
    const t = times[pos], end = times[pos + 1] ?? x.last + 1;
    if (x.rest.books[restIndex + 1]?.time === t)
      restIndex++;
    if (x.hedge.books[hedgeIndex + 1]?.time === t)
      hedgeIndex++;
    const rest = x.rest.books[restIndex], hedge = x.hedge.books[hedgeIndex];
    if (!rest || !hedge)
      continue;
    const nextRest = x.rest.books[restIndex + 1] ?? x.rest.after;
    const nextHedge = x.hedge.books[hedgeIndex + 1] ?? x.hedge.after;
    const coveredRest = continuous(rest.time, nextRest?.time), coveredHedge = continuous(hedge.time, nextHedge?.time);
    // Inside a gap the prior snapshot cannot authorize an order, even on an update from the other venue.
    const validNow = (rest.time === t || coveredRest) && (hedge.time === t || coveredHedge);
    const c = validNow ? candidate(rest[x.side][0], hedge[hedgeSide][0], x.fees) : null;
    if (!c || c.price !== segment?.price)
      closeSegment(t);
    if (c && !segment)
      segment = { start: t, price: c.price };
    const nextOrder = onQuote(order, c, t);
    if (nextOrder && nextOrder !== order) {
      placements++;
      joinRestTime = rest.time;
      joinHedgeTime = hedge.time;
    }
    order = nextOrder;
    if (!coveredRest || !coveredHedge) {
      closeSegment(t);
      order = null;
    }
    while (tradeIndex < x.trades.length && x.trades[tradeIndex].time < t)
      tradeIndex++;
    if (!order)
      continue;
    const uncovered = x.missing.filter(m => m.lo < end && m.hi >= t);
    if (uncovered.length) {
      missingMs += uncovered.reduce((n, m) => n + Math.max(0, Math.min(end, m.hi + 1) - Math.max(t, m.lo)), 0);
      missingEpisodes++;
    }
    for (; tradeIndex < x.trades.length && x.trades[tradeIndex].time < end; tradeIndex++) {
      const print = x.trades[tradeIndex];
      const before = order;
      // Exact ties cannot demonstrate a trade happened after joining.
      if (print.ceil <= before.joined)
        continue;
      // A hole in the tape can conceal a fill; later prints cannot establish the state of this order.
      // A new placement after a price change, failed condition or snapshot gap has its own join time.
      if (x.missing.some(m => m.hi >= before.joined && m.lo <= print.time))
        continue;
      const event = onPrint(before, x.side, print);
      if (event.ambiguous) {
        ambiguousPrints++;
        ambiguousSize += print.size;
      }
      order = event.order;
      if (event.filled <= 1e-10)
        continue;
      const lower = print.ceil + RULES.hedgeDelayMs;
      const match = firstAtOrAfter(x.hedge.books, lower) ?? (x.hedge.after && x.hedge.after.time >= lower ? x.hedge.after : x.hedge.beyond(lower));
      const result = perFill(before.price, event.filled, before.size - before.remaining, match?.[hedgeSide] ?? [], x.fees);
      fills.push({
        pair: x.pair, strategy: x.strategy, scenario: x.scenario, side: x.side, hedgeSide,
        joinTime: iso(before.joined), joinRestTime: iso(joinRestTime), joinOtherTime: iso(joinHedgeTime),
        queueAhead: before.queue, queueBeforePrint: before.ahead, orderSize: before.size,
        fillTime: print.rawTime, tradeId: print.id, tradeYesPrice: print.yesPrice, taker: print.taker, tradeSize: print.size,
        rule: event.through ? "through" : "at-price", entryPrice: before.price, size: event.filled,
        hedgeTime: match ? iso(match.time) : null, hedgePrice: result.price, hedgeLevels: result.fills,
        hedgedSize: result.hedged, unhedgedSize: result.unhedged, late: match ? match.time > print.time + RULES.lateMs : null,
        makerFee: result.makerFee, hedgeFee: result.hedgeFee, fees: result.fees, net: result.net,
        netPerContract: result.net === null ? null : result.net / event.filled,
        joinEdge: before.edge, restQuoteTime: iso(rest.time), otherQuoteTime: iso(hedge.time),
      });
      if (order.remaining <= 1e-10) {
        order = null;
        tradeIndex++;
        break;
      }
    }
    if (end > x.last)
      closeSegment(x.last);
  }
  return { placements, episodes, ambiguousPrints, ambiguousSize, missingMs, missingIntervals: missingEpisodes, fills };
}
export type Fill = ReturnType<typeof replay>["fills"][number];
