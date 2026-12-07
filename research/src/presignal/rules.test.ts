import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countSignatures, entry, lastCrossing, newsSignal, nextStrike, petitionSignal, profitPerContract, scheduleSignal, weekEnding,
  ENTRY_DELAY_MS, ENTRY_WINDOW_MS,
} from "./rules.js";

test("schedule signal: an entry that names an executive order or a signing of orders", () => {
  assert.equal(scheduleSignal("The President signs Executive Orders"), true);
  assert.equal(scheduleSignal("The President participates in an Executive Order signing"), true);
  assert.equal(scheduleSignal("The President signs a proclamation and orders"), true);
  assert.equal(scheduleSignal("The President departs the White House en route Capital One Arena"), false);
  assert.equal(scheduleSignal("The President has lunch with the Vice President"), false);
});

test("news signal: only headlines that say a signing is coming, and only fresh ones", () => {
  const now = Date.parse("2026-12-08T15:00:00Z");
  assert.equal(newsSignal("Trump to sign executive order on housing Tuesday", now - 3_600_000, now), true);
  assert.equal(newsSignal("President expected to sign an executive order on drones", now - 60_000, now), true);
  assert.equal(newsSignal("Executive order on tariffs expected this week, officials say", now - 60_000, now), true);
  assert.equal(newsSignal("Trump signs executive order accelerating research", now - 60_000, now), false, "already signed");
  assert.equal(newsSignal("Did Trump sign executive order banning a word?", now - 60_000, now), false);
  assert.equal(newsSignal("Trump to sign executive order on housing Tuesday", now - 7 * 3_600_000, now), false, "stale");
});

test("next strike and counting week", () => {
  assert.equal(nextStrike(0), 1);
  assert.equal(nextStrike(2), 3);
  assert.equal(weekEnding("2026-12-06"), "2026-12-12", "Sunday starts the week");
  assert.equal(weekEnding("2026-12-12"), "2026-12-12", "Saturday ends it");
  assert.equal(weekEnding("2026-11-20"), "2026-11-21");
});

test("entry: first book at least a minute after the signal, with size, at or under the cap, inside the window", () => {
  const s = 1_000_000;
  assert.equal(entry(s, [{ ts: s + 30_000, ask: 0.2, askSize: 50 }]), null, "too early and nothing later");
  assert.deepEqual(entry(s, [{ ts: s + 30_000, ask: 0.2, askSize: 50 }, { ts: s + ENTRY_DELAY_MS, ask: 0.4, askSize: 5 }]), { ts: s + ENTRY_DELAY_MS, price: 0.4 });
  assert.deepEqual(entry(s, [{ ts: s + 61_000 }, { ts: s + 91_000, ask: 0.5, askSize: 0 }, { ts: s + 121_000, ask: 0.55, askSize: 2 }]), { ts: s + 121_000, price: 0.55 }, "skips empty and zero-size books");
  assert.equal(entry(s, [{ ts: s + 61_000, ask: 0.95, askSize: 100 }, { ts: s + 91_000, ask: 0.5, askSize: 100 }]), null, "first real quote above the cap means no entry");
  assert.equal(entry(s, [{ ts: s + ENTRY_DELAY_MS + ENTRY_WINDOW_MS + 1, ask: 0.3, askSize: 10 }]), null, "outside the window");
});

test("profit per contract after the taker fee", () => {
  assert.ok(Math.abs(profitPerContract(0.5, true) - (0.5 - 0.0175)) < 1e-12);
  assert.ok(Math.abs(profitPerContract(0.5, false) - (-0.5 - 0.0175)) < 1e-12);
});

test("last crossing: the first trade at or above 80c that no later pre-post trade undoes", () => {
  const post = 1000;
  assert.equal(lastCrossing([{ ts: 1, yes: 0.3 }, { ts: 2, yes: 0.85 }, { ts: 3, yes: 0.7 }, { ts: 4, yes: 0.9 }, { ts: 5, yes: 0.99 }, { ts: 2000, yes: 0.1 }], post), 4);
  assert.equal(lastCrossing([{ ts: 1, yes: 0.9 }, { ts: 2, yes: 0.95 }], post), 1, "always above");
  assert.equal(lastCrossing([{ ts: 1, yes: 0.9 }, { ts: 2, yes: 0.5 }], post), null, "below at the post");
  assert.equal(lastCrossing([], post), null);
});

test("petition page: counts dated signer rows and ignores the hidden placeholder row", () => {
  const row = (n: number, date: string) => `<tr> <td data-label="No.">${n}.</td> <td data-label="Signed Date"> <span style="display:none;">11/09/2026 00:00:00</span> ${date} </td> </tr>`;
  const html = `<table><thead><tr><th>No.</th></tr></thead><tbody>${row(1, "November 9th, 2026")}${row(2, "December 3rd, 2026")}<tr id="nomatch" style="display:none;"><td colspan="6">No data found</td></tr></tbody></table>`;
  assert.equal(countSignatures(html), 2);
  assert.equal(countSignatures("<html>maintenance</html>"), null);
});

test("petition signal: a rise into 200-217 seen by the recorder; a first sighting is not a signal", () => {
  assert.equal(petitionSignal(null, 214), false);
  assert.equal(petitionSignal(214, 214), false);
  assert.equal(petitionSignal(214, 215), true);
  assert.equal(petitionSignal(199, 200), true);
  assert.equal(petitionSignal(217, 218), false, "218 settles the market; it is not an entry signal");
  assert.equal(petitionSignal(150, 160), false);
});
