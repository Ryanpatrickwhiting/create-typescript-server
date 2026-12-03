/**
 * Synthetic verification of defects in research/scripts/confirm-gaps.ts.
 * Replicates the exact expressions from confirm-gaps.ts WITHOUT opening SQLite or running confirm-gaps.ts.
 */

console.log("=== G1: CLI --days parsing bug (confirm-gaps.ts:18) when --days is omitted ===");
{
  // Exact expression from confirm-gaps.ts:18:
  const parseDays = (argv: string[]) => Number(argv[argv.indexOf("--days") + 1] || 60);
  const simulatedArgvNoDays = [process.execPath, "scripts/confirm-gaps.ts", "--strict"];
  const simulatedArgvWithDays = [process.execPath, "scripts/confirm-gaps.ts", "--days", "30"];
  const dMissing = parseDays(simulatedArgvNoDays);
  const dProvided = parseDays(simulatedArgvWithDays);
  console.log("Without --days:", {
    indexOf: simulatedArgvNoDays.indexOf("--days"),
    indexedVal: simulatedArgvNoDays[simulatedArgvNoDays.indexOf("--days") + 1],
    days: dMissing,
    since: Date.now() - dMissing * 86_400_000,
  });
  console.log("With --days 30:", { days: dProvided });
}

console.log("\n=== G2: Polymarket fee 0.01 is 5x too low for pre-2026-11-20 Economics trades (actual rate was 0.05) ===");
{
  const kFee = (p: number) => 0.07 * p * (1 - p);
  const pFeeScript = (p: number) => 0.01 * p * (1 - p); // confirm-gaps.ts:27
  const pFeeActualPreNov20 = (p: number) => 0.05 * p * (1 - p); // Mar 30 – Nov 20, 2026

  // Synthetic trade on 2026-11-01 (pre-Nov-20): Poly YES bid 0.528, Kalshi YES ask 0.500 (gross edge 2.80c).
  const yesPx = 0.528;
  const kAsk = 0.500;
  const scriptEdge = yesPx - kAsk - kFee(kAsk) - pFeeScript(yesPx);
  const actualEdge = yesPx - kAsk - kFee(kAsk) - pFeeActualPreNov20(yesPx);
  console.log("Pre-Nov-20 trade (Poly bid=0.528, Kalshi ask=0.500, 1000 contracts):");
  console.log("  confirm-gaps.ts (0.01):", { edgeCents: Number((scriptEdge * 100).toFixed(4)), counted: scriptEdge > 0, dollars1000c: Number((scriptEdge * 1000).toFixed(2)) });
  console.log("  actual pre-Nov-20 (0.05):", { edgeCents: Number((actualEdge * 100).toFixed(4)), counted: actualEdge > 0, dollars1000c: Number((actualEdge * 1000).toFixed(2)) });
  console.log("  fee understatement at p=0.50 (cents/contract):", Number(((pFeeActualPreNov20(0.5) - pFeeScript(0.5)) * 100).toFixed(4)));
}

console.log("\n=== G3: Stale Kalshi `before` bar passes in default mode AND in --strict mode; exact-minute trade dropped ===");
{
  // Exact matching logic from confirm-gaps.ts:67-84:
  type Bar = { ts: number; bidClose: number; askClose: number };
  type Trade = { ts: number; yesPx: number; provesBid: boolean; size: number };
  const kFee = (p: number) => 0.07 * p * (1 - p);
  const pFee = (p: number) => 0.01 * p * (1 - p);

  function evalConfirmGaps(kb: Bar[], trades: Trade[], strict: boolean) {
    let j = 0;
    const out: { ts: number; beforeAgeMin: number; hasAfter: boolean; edgeCents: number | null }[] = [];
    for (const t of trades) {
      while (j + 1 < kb.length && kb[j + 1].ts <= t.ts) j++;
      const before = kb[j];
      const after = kb[j + 1];
      if (!before || before.ts > t.ts) { out.push({ ts: t.ts, beforeAgeMin: NaN, hasAfter: false, edgeCents: null }); continue; }
      const hasAfter = Boolean(after && after.ts - t.ts <= 60_000);
      if (strict && !hasAfter) { out.push({ ts: t.ts, beforeAgeMin: (t.ts - before.ts) / 60_000, hasAfter, edgeCents: null }); continue; }
      const quotes = [before, ...(hasAfter ? [after] : [])];
      let edge = Infinity;
      for (const q of quotes) {
        const e = t.provesBid
          ? t.yesPx - q.askClose - kFee(q.askClose) - pFee(t.yesPx)
          : q.bidClose - t.yesPx - kFee(1 - q.bidClose) - pFee(t.yesPx);
        edge = Math.min(edge, e);
      }
      out.push({ ts: t.ts, beforeAgeMin: (t.ts - before.ts) / 60_000, hasAfter, edgeCents: Number((edge * 100).toFixed(4)) });
    }
    return out;
  }

  const T0 = Date.parse("2026-12-09T18:59:00Z"); // Kalshi pre-FOMC close (1:59pm ET)
  // Scenario A (default mode): Post-FOMC Poly trade at 19:05:00Z @ 0.99 matched against dead 18:59Z Kalshi ask 0.50!
  const postFomc = evalConfirmGaps(
    [{ ts: T0, bidClose: 0.49, askClose: 0.50 }],
    [{ ts: T0 + 6 * 60_000, yesPx: 0.99, provesBid: true, size: 10_000 }],
    false,
  );
  console.log("Scenario A (default mode, post-FOMC 6min after Kalshi close):", postFomc);

  // Scenario B (--strict mode): `before` is 4 HOURS (240 min) old; `after` exists 20s after trade.
  const T_EARLY = Date.parse("2026-12-01T08:00:00Z");
  const T_LATE = Date.parse("2026-12-01T12:00:00Z");
  const strictStaleBefore = evalConfirmGaps(
    [
      { ts: T_EARLY, bidClose: 0.49, askClose: 0.50 },
      { ts: T_LATE, bidClose: 0.49, askClose: 0.50 },
    ],
    [{ ts: T_LATE - 20_000, yesPx: 0.55, provesBid: true, size: 500 }],
    true,
  );
  console.log("Scenario B (--strict mode accepts 239.67-min stale `before` bar):", strictStaleBefore);

  // Scenario C (--strict mode): Trade lands EXACTLY on Kalshi bar timestamp (0s staleness!), no candle next minute.
  const strictExactBoundary = evalConfirmGaps(
    [{ ts: T_EARLY, bidClose: 0.49, askClose: 0.50 }],
    [{ ts: T_EARLY, yesPx: 0.55, provesBid: true, size: 500 }],
    true,
  );
  console.log("Scenario C (--strict mode drops exact-timestamp trade, beforeAgeMin=0):", strictExactBoundary);
}

console.log("\n=== G4: confirm-gaps.ts ignores p.b.inverted, creating ~58c phantom edge on consistent books ===");
{
  const kFee = (p: number) => 0.07 * p * (1 - p);
  const pFee = (p: number) => 0.01 * p * (1 - p);
  // Inverted pair (e.g. Kalshi 'above 3.3%' vs Poly '3.3% or less'):
  // Kalshi YES bid=0.79, ask=0.80. Consistent Poly YES = 0.20 (taker BUY YES at 0.20 -> provesBid=false).
  const kBid = 0.79;
  const polyYesPx = 0.20;
  // confirm-gaps.ts:82 (treats Poly YES as Kalshi YES):
  const phantomEdge = kBid - polyYesPx - kFee(1 - kBid) - pFee(polyYesPx);
  // Correct inverted comparison (Poly YES == Kalshi NO, so buying Poly YES @ 0.20 hedges buying Kalshi YES @ 0.80):
  const kAsk = 0.80;
  const trueEdge = 1 - kAsk - polyYesPx - kFee(kAsk) - pFee(polyYesPx);
  console.log("Consistent inverted pair (Kalshi YES 0.79/0.80, Poly YES 0.20):");
  console.log("  confirm-gaps.ts reported edge (cents):", Number((phantomEdge * 100).toFixed(4)));
  console.log("  true edge (cents):", Number((trueEdge * 100).toFixed(4)));
}

console.log("\n=== G5: Unbounded daysLeft in annualization (confirm-gaps.ts:92-93) ===");
{
  const settlesAt = Date.parse("2026-12-09T23:59:00Z");
  const edge = 0.02;
  const capital = 1 - edge;
  const cases = [
    { label: "1 minute before settlesAt", ts: settlesAt - 60_000 },
    { label: "exact settlesAt", ts: settlesAt },
    { label: "2 hours AFTER settlesAt (pre-UMA close)", ts: settlesAt + 2 * 3_600_000 },
  ];
  for (const c of cases) {
    const daysLeft = (settlesAt - c.ts) / 86_400_000;
    const r = (edge / capital) * (365 / daysLeft);
    console.log(c.label, "-> daysLeft =", Number(daysLeft.toFixed(6)), "| annReturn =", Number.isFinite(r) ? `${(r * 100).toFixed(1)}%` : String(r));
  }
}
