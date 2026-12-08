import { test } from "node:test";
import assert from "node:assert/strict";
import { ENTRY_DELAY_MS, ENTRY_WINDOW_MS, HORIZON_MS, SPREAD_COST, fee, lastBefore, score, tStat, verdict, weekOf, type Trade } from "./rules.js";

const T = Date.parse("2026-11-09T04:05:20Z");
const tr = (offsetMs: number, yes: number, count = 10): Trade => ({ ts: T + offsetMs, yes, count });

test("lastBefore takes the last trade strictly before the time", () => {
  const trades = [tr(-5000, 0.4), tr(-1000, 0.42), tr(0, 0.5)];
  assert.equal(lastBefore(trades, T)!.yes, 0.42);
  assert.equal(lastBefore([], T), null);
});

test("score: entry is the first trade a minute after the close, exit the last trade inside the horizon", () => {
  const trades = [tr(-60_000, 0.4), tr(30_000, 0.45), tr(ENTRY_DELAY_MS, 0.5, 7), tr(ENTRY_DELAY_MS + 60_000, 0.52, 3), tr(3_600_000, 0.55), tr(HORIZON_MS, 0.6), tr(HORIZON_MS + 1, 0.9)];
  const s = score(trades, T, 1);
  assert.equal(s.kind, "scored");
  if (s.kind !== "scored") return;
  assert.equal(s.pre, 0.4);
  assert.equal(s.entry.yes, 0.5);
  assert.equal(s.exit.yes, 0.6);
  assert.equal(s.windowContracts, 10);
  assert.ok(Math.abs(s.drift - 0.1) < 1e-12);
  assert.ok(Math.abs(s.net - (0.1 - fee(0.5) - fee(0.6) - SPREAD_COST)) < 1e-12);
  const loser = score(trades, T, -1);
  assert.ok(loser.kind === "scored" && Math.abs(loser.drift + 0.1) < 1e-12, "the loser's drift is the price fall");
});

test("score: not eligible, no entry and no exit", () => {
  assert.equal(score([tr(-1000, 0.97), tr(ENTRY_DELAY_MS, 0.98)], T, 1).kind, "not eligible");
  assert.equal(score([tr(ENTRY_DELAY_MS, 0.5)], T, 1).kind, "not eligible", "no trade before the close");
  assert.equal(score([tr(-1000, 0.5), tr(ENTRY_DELAY_MS + ENTRY_WINDOW_MS + 1, 0.6)], T, 1).kind, "no entry", "first trade after the window");
  assert.equal(score([tr(-1000, 0.9), tr(ENTRY_DELAY_MS, 0.97), tr(3_600_000, 0.98)], T, 1).kind, "no entry", "entry price outside the range");
  assert.equal(score([tr(-1000, 0.5), tr(ENTRY_DELAY_MS, 0.55), tr(HORIZON_MS + 1, 0.6)], T, 1).kind, "no exit");
});

test("score: a shorter horizon uses an earlier exit", () => {
  const trades = [tr(-1000, 0.4), tr(ENTRY_DELAY_MS, 0.5), tr(1_800_000, 0.53), tr(7_200_000, 0.58)];
  const s = score(trades, T, 1, 3_600_000);
  assert.ok(s.kind === "scored" && s.exit.yes === 0.53);
});

test("weekOf groups Thursday, Sunday and Monday night games of one round", () => {
  const thursday = Date.parse("2026-11-06T04:20:00Z"); // Thursday night, Eastern
  const sunday = Date.parse("2026-11-08T21:10:00Z");
  const monday = Date.parse("2026-11-10T04:20:00Z"); // Monday night, Eastern
  const nextThursday = Date.parse("2026-11-13T04:20:00Z");
  assert.equal(weekOf(thursday), "2026-11-03");
  assert.equal(weekOf(sunday), "2026-11-03");
  assert.equal(weekOf(monday), "2026-11-03");
  assert.equal(weekOf(nextThursday), "2026-11-10");
});

test("tStat and verdict", () => {
  assert.equal(tStat([1]), 0);
  assert.ok(Math.abs(tStat([1, 2, 3]) - 2 / Math.sqrt(1 / 3)) < 1e-12);
  assert.equal(verdict([{ week: "a", drift: 0.1, net: 0.05 }]).result, "not enough data");
  const good = Array.from({ length: 120 }, (_, i) => ({ week: `w${i % 12}`, drift: 0.05 + (i % 3) * 0.01, net: 0.02 + (i % 12) * 0.001 }));
  assert.equal(verdict(good).result, "pass");
  const flat = Array.from({ length: 120 }, (_, i) => ({ week: `w${i % 12}`, drift: (i % 2 ? 0.01 : -0.01), net: -0.03 }));
  const v = verdict(flat);
  assert.equal(v.result, "fail");
  assert.ok(v.reasons.length >= 3);
});
