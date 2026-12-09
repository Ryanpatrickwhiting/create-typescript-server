import { canTrade, day, minute, poolId, type RewardEvent, type Snap } from "./public.js";
import { Frame, isOpen, type Span, type readRows } from "./recording.js";
import {
  costs, dayMinutes, fillPrint, joinable, joinBook, lengthCut, makersCut, markAtScoring, payable, poolShare, rewardDay, scores,
  type Scores, type SeriesDay
} from "./rules.js";
import type { history } from "./history.js";

type Hist = Awaited<ReturnType<typeof history>>;
interface Group { series: string; length: string; makers: string }
export interface Result extends Group, SeriesDay { }
interface Observation { b: Snap; frame: Frame }
interface Component { symbol: string; score: Scores; row: Result }
interface PoolMinute { frame: Frame; event: RewardEvent; parts: Component[] }
interface Lot { buy: boolean; size: number; cost: number; t: number; group: Group }

export async function evaluate(stream: ReturnType<typeof readRows>, spans: Map<string, Span>, hist: Hist, end: number) {
  const rows = new Map<string, Result>();
  const row = (g: Group, t: number) => {
    const utc = Math.floor(t / day), key = JSON.stringify([g.series, utc, g.length, g.makers]);
    let r = rows.get(key);
    if (!r) { r = { ...g, utc, reward: 0, gross: 0, fee: 0, rebate: 0, collateralDays: 0 }; rows.set(key, r); }
    return r;
  };
  function collateral(g: Group, start: number, stop: number, dollars: number) {
    for (let t = start; t < stop;) {
      const next = Math.min(stop, (Math.floor(t / day) + 1) * day);
      row(g, t).collateralDays += dollars * (next - t) / day;
      t = next;
    }
  }
  const positions = new Map<string, { net: number; lots: Lot[]; pi: number }>();
  const old = new Map<string, Observation>();
  const minutes = new Map<number, Map<string, PoolMinute>>();
  const awards = new Map<number, { byRow: Map<Result, number>; threshold: number }>();
  const blocked = new Set<string>();
  let frame: Frame | undefined;
  const previousCatalogEnd = new WeakMap<Frame, number>();
  function finishMinute(t: number, pools: Map<string, PoolMinute>) {
    for (const [id, p] of pools) {
      const { u } = p.frame, siblings = p.frame.pools.get(id)!;
      const observed = new Set(p.parts.map(v => v.symbol));
      // pool_event_count counts sharing events. It is not a divisor or a maker count.
      const complete = siblings.every(e => {
        const list = u.catalog[e.event_ticker]?.contracts;
        if (!list?.length || e.pool_event_count !== siblings.length || Number(e.daily_pool_usd) !== Number(p.event.daily_pool_usd)) return false;
        return list.every(c => {
          if (!c.status || (c.status === "active" && !c.marketState)) return false;
          return !isOpen(e, c, t) || observed.has(c.instrumentSymbol);
        });
      }) && observed.size === p.parts.length;
      const key = rewardDay(t);
      const reward = poolShare(p.parts.map(v => v.score), complete, Number(p.event.daily_pool_usd), dayMinutes(key));
      if (reward <= 0) continue;
      const own = p.parts.reduce((s, c) => s + c.score.own, 0);
      const a = awards.get(key) ?? { byRow: new Map<Result, number>(), threshold: 0 };
      a.threshold = Math.max(a.threshold, Number(u.config.min_payout_threshold_usd));
      for (const c of p.parts) if (c.score.own) a.byRow.set(c.row, (a.byRow.get(c.row) ?? 0) + reward * c.score.own / own);
      awards.set(key, a);
    }
  }
  function interval(prev: Observation, next: number) {
    const { b, frame: f } = prev, u = f.u, symbol = b.symbol, from = b.t1;
    if (next - from > 3 * minute || next <= from) return;
    const e = f.events.get(b.event)!, c = f.contracts.get(symbol)!, d = u.catalog[b.event];
    if (!u.config.enabled || !isOpen(e, c, from)) return;
    let to = next;
    for (const date of [e.ends_at, c.expiryDate]) if (date) to = Math.min(to, Date.parse(date));
    if (!(to > from)) return;
    const g = { series: e.series_ticker || d.series || "unreported", length: lengthCut(e, d), makers: makersCut(e.qualifying_maker_count) };
    const mode = b.mode && from - b.mode.t <= 5 * minute ? b.mode : null;
    const confirmedClosed = !!mode && ["cancel_only", "closed", "post_only"].includes(mode.status);
    const hasQuotes = canTrade(mode) && joinable(b, u.config);
    if (!canTrade(mode) && !confirmedClosed && joinable(b, u.config)) blocked.add("unverified trading mode " + symbol);
    if (!hist.tapes.has(symbol) && hasQuotes) { blocked.add("missing tape " + symbol); return; }
    const tape = hist.tapes.get(symbol) ?? []; // A non-joinable interval has no orders to match.
    const settled = hist.settlements.get(b.event)?.contracts.find(x => x.instrumentSymbol === symbol);
    const closedAt = Date.parse(settled?.resolvedAt ?? "");
    if (Number.isFinite(closedAt)) to = Math.min(to, closedAt);
    if (to <= from) return;
    const mark = markAtScoring(settled, spans.get(symbol)?.lastMid);
    if (mark == null && hasQuotes) { blocked.add("missing settlement or recorded midpoint " + symbol); return; }
    row(g, from);
    const pos = positions.get(symbol) ?? { net: 0, lots: [], pi: 0 };
    positions.set(symbol, pos);
    const q = hasQuotes ? joinBook(b, u.config, pos.net) : {};
    const resting = () => (q.bid ? q.bid.left * q.bid.price : 0) + (q.ask ? q.ask.left * (1 - q.ask.price) : 0);
    let cursor = from, clock = (Math.floor(from / minute) + 1) * minute;
    while (pos.pi < tape.length && tape[pos.pi].t <= from) pos.pi++;
    // At a timestamp tie, process the print before measuring the resting orders.
    while (cursor < to) {
      const print = tape[pos.pi];
      const at = Math.min(to, clock, print?.t ?? Infinity);
      collateral(g, cursor, at, resting());
      cursor = at;
      while (pos.pi < tape.length && tape[pos.pi].t === at) {
        const p = tape[pos.pi++];
        if (!isOpen(e, c, at) || at === closedAt) continue;
        const fill = fillPrint(q, p);
        if (!fill) continue;
        const r = row(g, at);
        if (mark == null) throw new Error("fill without a valuation");
        r.gross += fill.size * (fill.buy ? mark - fill.price : fill.price - mark);
        const charge = costs(fill, d.category, c.createdAt, u.rates); r.fee += charge.fee; r.rebate += charge.rebate;
        pos.net += (fill.buy ? 1 : -1) * fill.size;
        if (pos.net >= 300 - 1e-10) delete q.bid;
        if (pos.net <= -300 + 1e-10) delete q.ask;
        let remaining = fill.size;
        while (remaining > 1e-10 && pos.lots.length && pos.lots[0].buy !== fill.buy) {
          const lot = pos.lots[0], paired = Math.min(remaining, lot.size);
          collateral(lot.group, lot.t, at, paired * lot.cost);
          lot.size -= paired; remaining -= paired;
          if (lot.size < 1e-10) pos.lots.shift();
        }
        if (remaining > 1e-10) pos.lots.push({ buy: fill.buy, size: remaining, cost: fill.buy ? fill.price : 1 - fill.price, t: at, group: g });
      }
      if (clock === at) {
        const id = poolId(e);
        if (id && isOpen(e, c, clock) && clock < (previousCatalogEnd.get(f) ?? Infinity) && clock < u.listTime + 6 * minute) {
          const pools = minutes.get(clock) ?? new Map<string, PoolMinute>();
          const p = pools.get(id) ?? { frame: f, event: e, parts: [] };
          if (p.frame === f) {
            const currentMode = mode && clock - mode.t <= 5 * minute;
            const score = currentMode && confirmedClosed ? { own: 0, other: 0, known: true }
              : scores(b, currentMode ? q : {}, u.config);
            p.parts.push({ symbol, score, row: row(g, clock) });
          }
          pools.set(id, p); minutes.set(clock, pools);
        }
        clock += minute;
      }
    }
  }
  for await (const r of stream) {
    if (r.k === "listing" && frame && !previousCatalogEnd.has(frame)) previousCatalogEnd.set(frame, r.listTime);
    if (r.k === "universe") { frame = new Frame(r); continue; }
    if (r.k === "sweep") {
      // A rotated symbol cannot form a valid interval after three minutes.
      for (const [symbol, o] of old) if (o.b.t1 < r.lastBook - 3 * minute) old.delete(symbol);
      continue;
    }
    if (r.k !== "book" || !frame) continue;
    // No future interval <= 3 minutes can contribute to an older minute.
    for (const [t, pools] of minutes) if (t < r.t1 - 3 * minute) { finishMinute(t, pools); minutes.delete(t); }
    const prev = old.get(r.symbol);
    if (prev) interval(prev, r.t1);
    old.set(r.symbol, { b: r, frame });
  }
  for (const [t, pools] of minutes) finishMinute(t, pools);
  for (const [symbol, pos] of positions) {
    const event = spans.get(symbol)!.event;
    const until = Date.parse(hist.settlements.get(event)?.contracts.find(c => c.instrumentSymbol === symbol)?.resolvedAt ?? "");
    for (const lot of pos.lots) collateral(lot.group, lot.t, Math.min(end, Number.isFinite(until) ? until : end), lot.size * lot.cost);
  }
  for (const { byRow, threshold } of awards.values()) {
    const total = [...byRow.values()].reduce((sum, v) => sum + v, 0), pay = payable(total, threshold);
    for (const [r, amount] of byRow) r.reward += pay * amount / total;
  }
  return { rows: [...rows.values()], blocked: [...blocked] };
}
