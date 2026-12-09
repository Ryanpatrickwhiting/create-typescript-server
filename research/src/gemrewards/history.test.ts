// Synthetic API responses only. No network calls and no on-disk market data.
import test from "node:test";
import assert from "node:assert/strict";
import { fetchWindow } from "./history.js";
import type { PublicReader } from "./public.js";

const start = 1_700_000_000_000;
const trades = Array.from({ length: 530 }, (_, i) => ({
  tid: i + 1,
  timestampms: start + Math.floor(i / 2),
  type: "sell",
  price: "0.51",
  amount: "2",
  broken: i === 503,
}));

function syntheticReader(allowIdPaging: boolean): Pick<PublicReader, "get"> {
  return {
    async get<T>(route: string) {
      const query = new URLSearchParams(route.split("?")[1]);
      const n = Number(query.get("limit_trades"));
      const id = query.get("since_tid");
      const eligible = trades.filter(p => id === null ? p.timestampms > Number(query.get("timestamp")) : p.tid > Number(id));
      const page = id !== null && allowIdPaging ? eligible.slice(0, n) : eligible.slice(-n);
      return { body: page.reverse() as T, t0: start, t1: start + 1, date: null };
    }
  };
}
test("a saturated recent tail falls back to the earliest ID, retaining simultaneous prints across pages", async () => {
  const prints = await fetchWindow(syntheticReader(true), "SYNTHETIC", start, start + 260);
  assert.equal(prints.length, 521);
  assert.equal(prints[0].id, 1);
  assert.equal(prints.at(-1)?.id, 522);
  assert.ok(!prints.some(p => p.id === 504));
  assert.equal(new Set(prints.map(p => p.id)).size, prints.length);
});
test("a truncated or ignored ID cursor cannot be certified as complete", async () => {
  await assert.rejects(fetchWindow(syntheticReader(false), "SYNTHETIC", start, start + 260), /older boundary/);
});
