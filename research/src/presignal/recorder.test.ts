import { test } from "node:test";
import assert from "node:assert/strict";
import { easternDate, parseFeed, prune, scheduleEntries, scheduleKey } from "./recorder.js";

test("parseFeed: titles, publish times, links, categories and source; entities decoded", () => {
  const xml = `<rss><channel>
    <item><title>PROTECTING THE EXECUTIVE&#8217;S PRIVILEGES</title><link>https://www.whitehouse.gov/presidential-actions/2026/11/a/</link>
      <pubDate>Sat, 21 Nov 2026 02:31:05 +0000</pubDate><category><![CDATA[Presidential Actions]]></category><category><![CDATA[Executive Orders]]></category></item>
    <item><title>Trump to sign order &amp; more - Example News</title><link>https://news.example/x</link><pubDate>not a date</pubDate><source url="https://news.example">Example News</source></item>
  </channel></rss>`;
  const items = parseFeed(xml);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    title: "PROTECTING THE EXECUTIVE'S PRIVILEGES", published: "2026-11-21T02:31:05.000Z",
    link: "https://www.whitehouse.gov/presidential-actions/2026/11/a/", categories: ["Presidential Actions", "Executive Orders"],
  });
  assert.equal(items[1]!.title, "Trump to sign order & more - Example News");
  assert.equal(items[1]!.published, "");
  assert.equal(items[1]!.source, "Example News");
  assert.deepEqual(parseFeed("<html>error</html>"), []);
});

test("scheduleEntries: keeps entries from the given date on, and a changed entry gets a new key", () => {
  const json = [
    { date: "2026-12-08", time: "15:00:00", type: "President Schedule", details: "The President signs Executive Orders", location: "Oval Office", coverage: "Closed Press", extra: 1 },
    { date: "2026-12-06", time: null, type: "President Schedule", details: "old", location: null, coverage: null },
    { nothing: true },
  ];
  const e = scheduleEntries(json, "2026-12-07");
  assert.equal(e.length, 1);
  assert.deepEqual(e[0], { date: "2026-12-08", time: "15:00:00", type: "President Schedule", details: "The President signs Executive Orders", location: "Oval Office", coverage: "Closed Press" });
  assert.notEqual(scheduleKey(e[0]!), scheduleKey({ ...e[0]!, time: "16:00:00" }));
  assert.deepEqual(scheduleEntries({ not: "an array" }, "2026-12-07"), []);
});

test("easternDate: the Washington calendar date, not the UTC one", () => {
  assert.equal(easternDate(Date.parse("2026-11-21T02:31:05Z")), "2026-11-20");
  assert.equal(easternDate(Date.parse("2026-07-04T03:30:00Z")), "2026-07-03");
  assert.equal(easternDate(Date.parse("2026-12-07T17:00:00Z")), "2026-12-07");
});

test("prune drops the oldest entries beyond the limit", () => {
  const m = new Map([["a", 3], ["b", 1], ["c", 2]]);
  prune(m, 2);
  assert.deepEqual([...m.keys()].sort(), ["a", "c"]);
  prune(m, 5);
  assert.equal(m.size, 2);
});
