import { test } from "node:test";
import assert from "node:assert/strict";
import {
  available, fee, insideDay, lastBefore, lock, lowerBoundF, parseMetar, profitPerContract, signal, stationOf, tStat, verdict,
  PUBLICATION_ALLOWANCE_MS,
} from "./rules.js";

test("station comes from the market's own rules text", () => {
  assert.equal(stationOf("If the maximum temperature recorded at Chicago (CLIMDW) for Dec 7, 2026, is less than 39° fahrenheit according to The Weather Company, then the market resolves to Yes."), "KMDW");
  assert.equal(stationOf("If the maximum temperature recorded at New York City (CLINYC) for Dec 7, 2026, is greater than 73°"), "KNYC");
  assert.equal(stationOf("If the high in London is above 10"), null);
});

test("parseMetar: tenths from the remarks group, whole degrees from the body, negatives, and reports without either", () => {
  assert.deepEqual(parseMetar("KNYC 071751Z AUTO 27008KT 10SM CLR 18/07 A3001 RMK AO2 SLP158 T01830072 10189 20122"), { tenthsC: 183, wholeC: 18 });
  assert.deepEqual(parseMetar("KMSP 071753Z 32012KT 1 1/2SM -SN OVC012 M02/M07 A2990 RMK AO2 SLP140 P0001 T10221067"), { tenthsC: -22, wholeC: -2 });
  assert.deepEqual(parseMetar("KMDW 071812Z 27008KT 1/2SM FG VV002 04/ A3001 RMK AO2"), { wholeC: 4 });
  assert.deepEqual(parseMetar("KDEN 071820Z 27008KT 10SM FEW050 M01/M09 A3001"), { wholeC: -1 });
  assert.equal(parseMetar("KNYC 071751Z AUTO 27008KT 10SM CLR A3001 RMK AO2 TSNO"), null);
});

test("lowerBoundF: tenths convert and round; whole degrees give the lowest Fahrenheit that rounds to them", () => {
  assert.equal(lowerBoundF({ tenthsC: 183 }), 65);
  assert.equal(lowerBoundF({ tenthsC: -22 }), 28);
  assert.equal(lowerBoundF({ wholeC: 18 }), 64, "64F is 17.8C and rounds to 18; 63F is 17.2C and does not");
  assert.equal(lowerBoundF({ wholeC: 20 }), 68);
  assert.equal(lowerBoundF({ wholeC: -5 }), 23);
  assert.equal(lowerBoundF({ tenthsC: 183, wholeC: 18 }), 65, "tenths win when both are present");
});

test("insideDay: 01:00 to 23:00 local standard time on the market's date", () => {
  const at = (iso: string) => Date.parse(iso);
  assert.equal(insideDay(at("2026-12-07T05:30:00Z"), "2026-12-07", -5), false, "00:30 EST");
  assert.equal(insideDay(at("2026-12-07T06:00:00Z"), "2026-12-07", -5), true, "01:00 EST");
  assert.equal(insideDay(at("2026-12-08T03:59:00Z"), "2026-12-07", -5), true, "22:59 EST");
  assert.equal(insideDay(at("2026-12-08T04:00:00Z"), "2026-12-07", -5), false, "23:00 EST");
  assert.equal(insideDay(at("2026-12-07T20:00:00Z"), "2026-12-07", -8), true, "noon PST");
  assert.equal(insideDay(at("2026-12-07T20:00:00Z"), "2026-12-06", -8), false);
});

test("lock: the side and temperature that decide each kind of market", () => {
  assert.deepEqual(lock({ strikeType: "greater", floor: 73 }), { side: "yes", temp: 74 });
  assert.deepEqual(lock({ strikeType: "less", cap: 66 }), { side: "no", temp: 66 });
  assert.deepEqual(lock({ strikeType: "between", floor: 66, cap: 67 }), { side: "no", temp: 68 });
});

test("signal: first in-day observation at lock + margin, public ten minutes later, before the close", () => {
  const date = "2026-12-07";
  const t = (hhmm: string) => Date.parse(`2026-12-07T${hhmm}:00Z`);
  const close = Date.parse("2026-12-08T06:00:00Z");
  const obs = [{ ts: t("19:51"), lowF: 75 }, { ts: t("17:51"), lowF: 74 }, { ts: t("16:51"), lowF: 73 }, { ts: t("05:10"), lowF: 80 }];
  const greater = { strikeType: "greater" as const, floor: 73 };
  assert.deepEqual(signal(obs, greater, date, -5, close), { obsMs: t("19:51"), signalMs: t("19:51") + PUBLICATION_ALLOWANCE_MS, lowF: 75, side: "yes" }, "74 + 1 margin; the 00:10 EST reading is outside the day");
  assert.equal(signal(obs, greater, date, -5, close, 0)!.obsMs, t("17:51"));
  assert.equal(signal(obs, greater, date, -5, close, 2), null);
  assert.equal(signal(obs, { strikeType: "less", cap: 73 }, date, -5, close)!.side, "no");
  assert.equal(signal(obs, { strikeType: "less", cap: 73 }, date, -5, close)!.obsMs, t("17:51"));
  assert.equal(signal(obs, { strikeType: "between", floor: 72, cap: 73 }, date, -5, close)!.obsMs, t("19:51"));
  assert.equal(signal(obs, greater, date, -5, t("19:55")), null, "public only after the close");
});

test("available: taker buys of the decided side below 95c after the delay; fee and settlement in the profit", () => {
  const s = 1_000_000;
  const close = s + 3_600_000;
  const trades = [
    { ts: s + 30_000, yes: 0.5, count: 100, takerSide: "yes" as const },
    { ts: s + 61_000, yes: 0.9, count: 10, takerSide: "yes" as const },
    { ts: s + 62_000, yes: 0.9, count: 7, takerSide: "no" as const },
    { ts: s + 63_000, yes: 0.95, count: 50, takerSide: "yes" as const },
    { ts: s + 400_000, yes: 0.8, count: 5, takerSide: "yes" as const },
    { ts: close + 1, yes: 0.1, count: 99, takerSide: "yes" as const },
  ];
  const a = available(trades, "yes", s, 60_000, close, true);
  assert.equal(a.trades, 2);
  assert.equal(a.contracts, 15);
  assert.ok(Math.abs(a.cost - (9 + 4)) < 1e-9);
  assert.ok(Math.abs(a.profit - (10 * (0.1 - fee(0.9)) + 5 * (0.2 - fee(0.8)))) < 1e-9);
  assert.equal(a.firstMs, s + 61_000);
  assert.equal(a.lastMs, s + 400_000);
  assert.equal(available(trades, "yes", s, 60_000, close, true, false).contracts, 22, "either taker side");
  assert.equal(available(trades, "yes", s, 300_000, close, true).contracts, 5);
  assert.ok(available(trades, "yes", s, 300_000, close, false).profit < 0, "a wrong side loses the stake and the fee");
  const no = available([{ ts: s + 61_000, yes: 0.12, count: 4, takerSide: "no" }, { ts: s + 62_000, yes: 0.03, count: 4, takerSide: "no" }], "no", s, 60_000, close, true);
  assert.equal(no.contracts, 4, "NO at 88c counts, NO at 97c does not");
  assert.ok(Math.abs(no.cost - 4 * 0.88) < 1e-9);
});

test("profit per contract and the last trade before the signal", () => {
  assert.ok(Math.abs(profitPerContract(0.9, true) - (0.1 - 0.0063)) < 1e-12);
  assert.ok(Math.abs(profitPerContract(0.9, false) - (-0.9 - 0.0063)) < 1e-12);
  const trades = [{ ts: 1, yes: 0.4, count: 1, takerSide: "yes" as const }, { ts: 5, yes: 0.7, count: 1, takerSide: "no" as const }, { ts: 9, yes: 0.9, count: 1, takerSide: "yes" as const }];
  assert.deepEqual(lastBefore(trades, "yes", 9), { ts: 5, price: 0.7 });
  assert.ok(Math.abs(lastBefore(trades, "no", 9)!.price - 0.3) < 1e-12);
  assert.equal(lastBefore(trades, "yes", 1), null);
});

test("t statistic on per-date totals", () => {
  assert.equal(tStat([1]), 0);
  assert.equal(tStat([2, 2, 2]), 0, "no variance, no statistic");
  assert.ok(Math.abs(tStat([1, 2, 3]) - 2 / Math.sqrt(1 / 3)) < 1e-12);
});

test("verdict: every condition is needed", () => {
  const good = { cityDays: 200, signalMarkets: 600, disagreements: 2, profitByDate: [300, 500, 400, 600, 350, 450], contracts: 6000 };
  assert.equal(verdict(good).result, "pass");
  assert.equal(verdict({ ...good, cityDays: 99 }).result, "not enough data");
  assert.equal(verdict({ ...good, disagreements: 7 }).result, "fail");
  assert.equal(verdict({ ...good, contracts: 500 }).result, "fail", "too few contracts per date");
  assert.equal(verdict({ ...good, contracts: 200_000 }).result, "fail", "profit per contract under 2c");
  assert.equal(verdict({ ...good, profitByDate: [0, 0, 0, 2600, 0, 0] }).result, "fail", "one date carries it");
  assert.equal(verdict({ ...good, profitByDate: [-300, 100, 100, 900, 900, 900] }).result, "fail", "first half negative");
});
