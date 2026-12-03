import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_PAIRS } from "./all.js";
import { PAIRS_INTL_AUDITED, PAIRS_US } from "./catalogAudited.js";

test("pair ids are unique across all catalogs", () => {
  const seen = new Set<string>();
  for (const p of ALL_PAIRS) {
    assert.ok(!seen.has(p.id), `duplicate pair id ${p.id}`);
    seen.add(p.id);
  }
});

test("audited pairs: Kalshi is leg a, venues and settlement dates are well formed, differences are documented", () => {
  assert.ok(PAIRS_US.length > 0);
  for (const p of PAIRS_US) {
    assert.equal(p.a.venue, "kalshi");
    assert.equal(p.b.venue, "polymarket_us");
    assert.match(p.b.marketId, /^[a-z0-9-]+$/, `${p.id}: Polymarket US market id should be a slug`);
  }
  for (const p of PAIRS_INTL_AUDITED) {
    assert.equal(p.a.venue, "kalshi");
    assert.equal(p.b.venue, "polymarket");
    assert.match(p.b.marketId, /^\d{20,}$/, `${p.id}: Polymarket market id should be a YES token id`);
  }
  for (const p of [...PAIRS_US, ...PAIRS_INTL_AUDITED]) {
    assert.ok(p.settlesAt > Date.UTC(2026, 11, 1) && p.settlesAt < Date.UTC(2028, 0, 1), `${p.id}: settlesAt out of range`);
    assert.notEqual(p.resolution, "identical", `${p.id}: the audit rated no pair identical`);
    assert.ok(p.resolutionDifferences.length > 0, `${p.id}: every audited pair has at least one documented difference`);
  }
});
