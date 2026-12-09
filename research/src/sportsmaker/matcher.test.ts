// All venue records in this file are synthetic fixtures used only in unit tests.
import test from "node:test";
import assert from "node:assert/strict";
import type { catalog, KGame, USGame, USMarket } from "./catalog.js";
import { match } from "./matcher.js";
import { budgetInterval } from "./recorder.js";

function syntheticCatalog(): Awaited<ReturnType<typeof catalog>> {
  const rules = "Overtime is included. A draw resolves to $0.50. If postponed beyond 48 hours, resolve to $0.50. If cancelled, resolve to $0.50.";
  const start = "2026-12-10T01:00:00Z", event = "KXNBAGAME-26DEC09AWAHOM";
  const teams = [{ name: "Away", abbreviation: "AWA", league: "nba" }, { name: "Home", abbreviation: "HOM", league: "nba" }];
  const us: USMarket = { slug: "sample-winner", marketType: "moneyline", sportsMarketType: "basketball_team_full_game_winner", sportsMarketTypeV2: "MONEYLINE",
    status: "MARKET_STATUS_OPEN", description: "This market will settle to the winner of Away vs Home scheduled for Dec 9. " + rules,
    contractTermsUrl: "synthetic", gameStartTime: start, question: "Who wins?", active: true, closed: false,
    marketSides: [{ long: true, description: "Home", team: teams[1] }, { long: false, description: "Away", team: teams[0] }] };
  const ue: USGame = { slug: "synthetic-event", league: "nba", start, title: "Away vs Home", teams, markets: [us] };
  const ke: KGame = { event, series: "KXNBAGAME", league: "NBA", title: "Away vs Home", markets: teams.map(t => ({ ticker: event + "-" + t.abbreviation,
      status: "active", yes_sub_title: t.name, rules_primary: "If " + t.name + " wins the game, then the market resolves to Yes.", rules_secondary: rules, close_time: start })) };
  return { startedAt: "2026-12-09T00:00:00Z", finishedAt: "2026-12-09T00:01:00Z", us: [ue], kalshi: [ke],
    series: [{ ticker: "KXNBAGAME", title: "NBA", contract_terms_url: "synthetic", fee_type: "quadratic", fee_multiplier: 1 }] };
}
test("synthetic verified pair carries both rule fields, exact team-side mapping, schedule and fees", () => {
  const m = match(syntheticCatalog());
  assert.equal(m.pairs.length, 1);
  const p = m.pairs[0];
  assert.match(p.ticker, /-HOM$/);
  assert.equal(p.outcome.inverted, false);
  assert.equal(p.outcome.pmusLong, "Home");
  assert.equal(p.scheduledStart, "2026-12-10T01:00:00Z");
  assert.equal(p.fees.pmus.taker, .0695);
  assert.equal(p.fees.kalshi.feeMultiplier, 1);
  assert.ok(p.evidence.kalshiSecondary);
  assert.ok(p.evidence.pmusDescription);
  assert.equal(m.leagues.nba.next72, 1);
});
test("synthetic wrong date, multiple opponents, second fixture and unknown fees are rejected", () => {
  const wrongDate = syntheticCatalog();
  wrongDate.us[0].start = "2026-12-11T01:00:00Z";
  assert.equal(match(wrongDate).pairs.length, 0);
  const wrongOpponent = syntheticCatalog();
  wrongOpponent.us[0].teams[0] = { name: "Third Club", abbreviation: "THR", league: "nba" };
  assert.equal(match(wrongOpponent).pairs.length, 0);
  const double = syntheticCatalog();
  double.kalshi.push({ ...double.kalshi[0], event: double.kalshi[0].event + "2" });
  assert.equal(match(double).pairs.length, 0);
  const repeatedUS = syntheticCatalog();
  repeatedUS.us.push({ ...repeatedUS.us[0], slug: "second-fixture" });
  assert.equal(match(repeatedUS).pairs.length, 0);
  const fees = syntheticCatalog();
  fees.series[0].fee_type = "unknown";
  assert.equal(match(fees).pairs.length, 0);
});
test("synthetic ticker universe uses common cadence and accounts for the hard run-wide request cap", () => {
  const [p] = match(syntheticCatalog()).pairs;
  assert.equal(budgetInterval([], 1200000, 2000), 1000);
  assert.equal(budgetInterval([p], 60000, 1000), 1000);
  assert.equal(budgetInterval([p, { ...p, slug: "second" }], 60000, 1000), 2000);
  const duration = 72 * 3600000, ms = budgetInterval([p], duration, 2300);
  assert.ok(ms > 60000);
  assert.ok(2 * Math.ceil(duration / ms) + 71 * 14 <= 2300);
});
