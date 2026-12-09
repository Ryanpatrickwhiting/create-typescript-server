// All order books, prints, pool memberships, settlements and results in this file are synthetic unit-test fixtures.
import test from "node:test";
import assert from "node:assert/strict";
import { minute, ranked, type Book, type Config, type Detail, type Rate, type RewardEvent, type Snap, type Universe } from "./public.js";
import { costs, dayMinutes, fillPrint, joinBook, joinable, lengthCut, makersCut, midpoint, payable, poolShare, rewardDay, scores, summarize, type SeriesDay } from "./rules.js";
import { evaluate } from "./evaluate.js";
import { union, type Row } from "./recording.js";

const config: Config = { enabled: true, max_spread_cents: 10, min_size_threshold: "100", min_spread_floor: "0.001", spread_penalty_exponent: "2", min_payout_threshold_usd: "1.00" };
const book: Book = { bids: [[.48, 200], [.43, 12], [.30, 5000]], asks: [[.52, 300], [.55, 8], [.70, 5000]], nextBid: null, nextAsk: null };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);
const start = Date.parse("2026-12-09T02:00:20Z");
const rate: Rate = { effective_from: "2026-03-18", rebate_multiplier_bps: 3000 };
test("global midpoint, independent minimum sizes, full own-spread cutoff, additive score and conservative odd-lot competition", () => {
  assert.equal(midpoint(book), .5);
  const q = joinBook(book, config, 0), s = scores(book, q, config);
  near(s.own, 200 / .02 ** 2); near(s.other, 500 / .02 ** 2 + 12 / .07 ** 2 + 8 / .05 ** 2);
  q.ask!.left = 99; assert.equal(scores(book, q, config).own, 0);
  assert.equal(scores(book, { bid: q.bid }, config).own, 0);
  assert.equal(scores(book, q, { ...config, enabled: false }).other, 0);
  const exact = { ...book, bids: [[.45, 1]], asks: [[.55, 1]] } as Book;
  assert.equal(joinable(exact, config), true);
  assert.equal(joinable({ ...exact, asks: [[.5501, 1]] }, config), false);
  assert.equal(joinable({ ...exact, asks: [] }, config), false);
  assert.equal(midpoint({ ...exact, asks: [[.4, 2]] }), null);
  const tight: Book = { ...book, bids: [[.4999, 100]], asks: [[.5001, 100]] };
  near(scores(tight, joinBook(tight, config, 0), config).own, 200 / .001 ** 2);
});
test("one budget across contracts and sharing events, no paid empty or incomplete minute", () => {
  const parts = [{ own: 3, other: 1, known: true }, { own: 0, other: 6, known: true }];
  near(poolShare(parts, true, 500, 100), 1.5);
  assert.equal(poolShare(parts, false, 500, 100), 0);
  assert.equal(poolShare([{ ...parts[0], known: false }], true, 500, 100), 0);
  assert.equal(poolShare([], true, 500, 100), 0);
  assert.equal(scores({ ...book, nextBid: .43 }, joinBook(book, config, 0), config).known, false);
  assert.equal(scores({ ...book, nextBid: .39 }, joinBook(book, config, 0), config).known, true);
  assert.equal(payable(.999, 1), 0); assert.equal(payable(.99999999999, 1), 0);
  assert.equal(payable(1, 1), 1); assert.equal(payable(1.1099, 1), 1.10);
});
test("price-time queue, aggressor side, bounded through print, fresh queue at re-placement and inventory direction", () => {
  const q = joinBook(book, config, 0);
  const p = { t: start, id: 1, price: .48, size: 180, side: "sell" as const };
  assert.equal(fillPrint(q, { ...p, side: "buy" }), null); assert.equal(fillPrint(q, p), null);
  assert.equal(q.bid!.ahead, 20);
  assert.equal(fillPrint(q, { ...p, size: 27 })?.size, 7);
  assert.equal(fillPrint(q, { ...p, price: .47, size: 3 })?.size, 3);
  assert.equal(fillPrint(q, { ...p, price: .47, size: 1000 })?.size, 90);
  assert.equal(fillPrint(q, { ...p, side: "buy", price: .53, size: 2 })?.price, .52);
  assert.equal(q.ask!.ahead, 0);
  const fresh = joinBook(book, config, 0); assert.equal(fresh.bid!.ahead, 200);
  assert.equal(joinBook(book, config, 300).bid, undefined); assert.ok(joinBook(book, config, 300).ask);
  assert.equal(joinBook(book, config, -300).ask, undefined); assert.ok(joinBook(book, config, -300).bid);
  assert.ok(joinBook(book, config, 299.99).bid);
});
test("fee waiver, regular rounded fee, rebate listing and price bands, dated category rates", () => {
  const fill = { t: start, price: .5, size: 100, buy: true };
  assert.deepEqual(costs(fill, "Crypto", "2026-10-01", [rate]), { fee: 0, rebate: .52 });
  assert.deepEqual(costs({ ...fill, t: Date.parse("2027-01-02") }, "Crypto", "2026-10-01", [rate]), { fee: .44, rebate: .52 });
  assert.deepEqual(costs(fill, "Crypto", "2026-02-01", [rate]), { fee: .44, rebate: 0 });
  assert.equal(costs({ ...fill, price: .19 }, "Crypto", "2026-10-01", [rate]).rebate, 0);
  assert.equal(costs({ ...fill, price: .20 }, "Crypto", "2026-10-01", [rate]).rebate, .33);
  assert.equal(costs({ ...fill, price: .80 }, "Crypto", "2026-10-01", [rate]).rebate, .33);
  const sports = { ...rate, category: "Sports", rebate_multiplier_bps: 5000 };
  assert.equal(costs(fill, "Sports", "2026-10-01", [rate, sports]).rebate, .87);
  assert.equal(costs(fill, "Sports", "2026-10-01", [rate, { ...sports, effective_to: "2026-11-01" }]).rebate, .52);
});
test("ET day boundary and elapsed minutes across daylight-saving changes; gaps do not become coverage", () => {
  assert.equal(rewardDay(Date.parse("2026-12-09T21:59:59Z")), Date.parse("2026-12-08"));
  assert.equal(rewardDay(Date.parse("2026-12-09T22:00:00Z")), Date.parse("2026-12-09"));
  assert.equal(rewardDay(Date.parse("2026-07-09T21:00:00Z")), Date.parse("2026-07-09"));
  assert.equal(dayMinutes(Date.parse("2026-12-08")), 1440);
  assert.equal(dayMinutes(Date.parse("2026-10-31")), 1500);
  assert.equal(dayMinutes(Date.parse("2026-03-07")), 1380);
  assert.deepEqual(union([[1, 5], [3, 10], [30, 40]]), [[1, 10], [30, 40]]);
});
const evt = (id: string): RewardEvent => ({ event_ticker: id, category: "sample", daily_pool_usd: "10000", qualifying_maker_count: 2, pool_event_count: 2, pool_source: "category_default", pool_id: 7, series_ticker: id });
test("predeclared length and competition cuts include boundaries and keep missing duration unknown", () => {
  const e = evt("A"), d: Detail = { ticker: "A", contracts: [], category: "sample" };
  assert.deepEqual([0, 1, 2, 4, 5].map(makersCut), ["makers 0-1", "makers 0-1", "makers 2-4", "makers 2-4", "makers 5+"]);
  assert.equal(lengthCut({ ...e, recurring_duration_unit: "HOURS", recurring_duration_value: 1 }, d), "length <=1h");
  assert.equal(lengthCut(e, { ...d, startTime: "2026-12-01", expiryDate: "2026-12-04" }), "length >1h");
  assert.equal(lengthCut(e, d), "length unknown");
});
test("pass is tested without the rebate on series-days, coverage, positive days, concentration and collateral", () => {
  const rows: SeriesDay[] = Array.from({ length: 30 }, (_, i) => ({ series: "S" + (i % 6), utc: Math.floor(i / 6), reward: 10 + i % 4, gross: 0, fee: 0, rebate: 50, collateralDays: 500 }));
  const summary = (r: SeriesDay[], d = 5) => summarize(r, d, false, [0, 1, 2, 3, 4]);
  assert.equal(summary(rows).pass, true); assert.equal(summary(rows, 4.99).pass, false);
  assert.equal(summary(rows.slice(1)).pass, false);
  assert.equal(summary(rows.map(r => ({ ...r, collateralDays: 100_000 }))).pass, false);
  assert.equal(summary(rows.map(r => ({ ...r, gross: r.utc < 3 ? -20 : 25 }))).pass, false);
  assert.equal(summary(rows.map(r => ({ ...r, gross: r.series === "S0" ? 100 : 0 }))).pass, false);
  assert.equal(summary(rows.map(r => ({ ...r, gross: -20 }))).pass, false);
  const noisy = rows.map((r, i) => ({ ...r, gross: i % 2 ? -100 : 100 }));
  assert.ok(summary(noisy).t < 2.5); assert.equal(summary(noisy).pass, false);
  assert.equal(summarize(rows, 5, true, [0, 1, 2, 3, 4]).total - summary(rows).total, 1500);
});
test("end-to-end synthetic pool clock, partial membership and print before reward snapshot", async () => {
  const u: Universe = { k: "universe", t: start, listTime: start, scoreDate: "2026-12-08", config, rates: [rate], events: [evt("B"), evt("A")], catalog: {} };
  let mode: string | null = "limit_only";
  const make = (id: string, offset: number): Snap => ({
    k: "book", event: id, symbol: id, sweep: start + offset, t0: start + offset - 4, t1: start + offset,
    bids: [[.49, 100]], asks: [[.51, 100]], nextBid: null, nextAsk: null, levelTimestamp: null, httpDate: null,
    mode: mode ? { status: mode, t: start + offset } : null
  });
  for (const id of ["A", "B"]) u.catalog[id] = { t: start, ticker: id, category: "sample", contracts: [{ instrumentSymbol: id, status: "active", marketState: "open", createdAt: "2026-10-01" }] };
  assert.deepEqual(ranked(u).map(c => c.symbol), ["A", "B"]);
  const spans = new Map(["A", "B"].map(event => [event, { event, from: start, to: start + minute, lastMid: .5 }]));
  const hist = { tapes: new Map(["A", "B"].map(id => [id, [] as import("./rules.js").Print[]])), settlements: new Map(Object.entries(u.catalog)), errors: [], requests: 0 };
  async function run(names: string[], gap = minute) {
    async function* stream(): AsyncGenerator<Row> { yield u; for (const t of [0, gap]) for (const id of names) yield make(id, t); }
    return await evaluate(stream(), spans, hist, start + gap);
  }
  const sum = (r: Awaited<ReturnType<typeof run>>, key: "reward" | "gross" | "rebate") => r.rows.reduce((n, x) => n + x[key], 0);
  near(sum(await run(["A", "B"]), "reward"), 3.47);
  near(sum(await run(["A"]), "reward"), 0);
  near(sum(await run(["A", "B"], 3 * minute + 1), "reward"), 0);
  hist.tapes.get("A")!.push({ t: start + 1000, id: 1, price: .48, size: 1, side: "sell" });
  const filled = await run(["A", "B"]);
  near(sum(filled, "gross"), .01);
  near(sum(filled, "reward"), 2.31); // B's 200 units versus 400 displayed, minimum fails for A.
  assert.equal(filled.blocked.length, 0);
  mode = "post_only";
  const excluded = await run(["A", "B"]);
  near(sum(excluded,"gross"),0);
  near(sum(excluded,"reward"),0);
  mode = null;
  const unverified = await run(["A", "B"]);
  assert.equal(unverified.blocked.length,2);
  near(sum(unverified,"reward"),0);
});
test("synthetic settlement and carried net inventory across re-quotes, including an unwind at the cap", async () => {
  const id = "SYNTHETIC-A";
  const contract = { instrumentSymbol: id, status: "active", marketState: "open", createdAt: "2026-10-01" };
  const detail = { t: start, ticker: id, category: "sample", contracts: [contract] };
  const u: Universe = { k: "universe", t: start, listTime: start, scoreDate: null, events: [{...evt(id), pool_event_count:1}],
    catalog: { [id]: detail }, config, rates: [rate] };
  async function* stream(): AsyncGenerator<Row> {
    yield u;
    for (let i=0; i<=5; i++) {
      const t = start + i*minute;
      yield { k:"book", symbol:id, event:id, sweep:t, t0:t-1, t1:t, bids:[[.49,100]], asks:[[.51,100]],
        nextBid:null, nextAsk:null, httpDate:null, levelTimestamp:null, mode:{status:"limit_only",t} };
    }
  }
  const tape: import("./rules.js").Print[] = Array.from({length:5}, (_,i) => ({
    t:start+i*minute+1000, id:2*i, price:.48, size:100, side:"sell"
  }));
  // The fourth bid is absent. The ask can still unwind 100, enabling another bid on the fifth interval.
  tape.splice(4,0,{ t:start+3*minute+2000, id:7, price:.52, size:100, side:"buy" });
  const end = start+5*minute;
  const span = new Map([[id,{event:id,from:start,to:end,lastMid:.5}]]);
  const final = { ...detail, contracts: [{ ...contract, status:"settled", resolutionSide:"yes", resolvedAt:new Date(end+1000).toISOString() }] };
  const result = await evaluate(stream(),span,{tapes:new Map([[id,tape]]),settlements:new Map([[id,final]]),requests:0,errors:[]},end);
  assert.deepEqual(result.blocked,[]);
  assert.equal(result.rows.length,1);
  near(result.rows[0].gross,155);
  near(result.rows[0].rebate,2.60);
  assert.equal(result.rows[0].fee,0);
  assert.ok(result.rows[0].collateralDays>0);
});
