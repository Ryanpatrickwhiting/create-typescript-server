import assert from "node:assert/strict";
import test from "node:test";
import { displayedCost } from "./depth.js";

// Actual top two KXETHPERP levels, file kal1, request 177 on Dec 11, 2026.
const asks = [[1.4391, 9336], [1.4390, 4278]] as const;
const bids = [[1.4386, 73365], [1.4388, 2798]] as const;

test("uses lowest ask and then the exact remaining size", () => {
  assert.equal(displayedCost(asks, "asks", 4278), 1.439 * 4278);
  assert.equal(displayedCost(asks, "asks", 6949), 1.439 * 4278 + 1.4391 * 2671);
});
test("takes highest bid first", () => {
  assert.equal(displayedCost(bids, "bids", 6949), 1.4388 * 2798 + 1.4386 * 4151);
});
test("never extrapolates beyond available depth or rounds fractional sizes", () => {
  assert.equal(displayedCost(asks, "asks", 4278 + 9336 + 1), null);
  assert.throws(() => displayedCost(asks, "asks", 0.5), RangeError);
});
