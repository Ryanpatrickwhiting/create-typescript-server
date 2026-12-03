# Handoff: where the cloud session left off (2026-12-03 ~15:45 UTC)

Read-only research. No orders, no authenticated trading APIs, no money movement, no fabricated data.
Branch: `claude/kalshi-arbitrage-prediction-8tdl52`. All work lives under `research/`.

## 1. Restore the code (the cloud session could not push)

`git push` from the cloud session returned 403, so these commits arrived as a git bundle
(`kalshi-arbitrage-research.bundle`) instead of on GitHub. From your local clone:

```bash
git fetch origin
git bundle verify ~/Downloads/kalshi-arbitrage-research.bundle
git fetch ~/Downloads/kalshi-arbitrage-research.bundle \
  claude/kalshi-arbitrage-prediction-8tdl52:claude/kalshi-arbitrage-prediction-8tdl52
git checkout claude/kalshi-arbitrage-prediction-8tdl52
git push -u origin claude/kalshi-arbitrage-prediction-8tdl52
```

The bundle's prerequisite is commit `3115f39`. That commit is already on GitHub; if `verify` complains, run
`git fetch origin 3115f395cebe7c3ca631ba4becd4cbdf46cd6291` first.

## 2. Restore the data (gitignored, ~2.1 GB uncompressed)

`research-snapshot.db.xz` (~75 MB) is a consistent `VACUUM INTO` copy of `research/data/research.db`, taken at
2026-12-03 15:41 UTC. It holds:
- `book_snapshots`: ~1.07M rows, synchronized Kalshi/Polymarket order books every ~20 s since 2026-12-01 22:37 UTC.
  Expect short gaps around each 2 h collector restart, plus longer ones where the container restarted.
- `trades`: ~93k rows from the trade backfill.
- `arb_observations`: ~88k rows, the output of the last `scan.ts --db` run.
- `bars`: price bars used by the lead-lag slices.

```bash
cd research
xz -dc ~/Downloads/research-snapshot.db.xz > data/research.db
npm ci
npm test          # 62 tests should pass
```

## 3. Keep collecting

```bash
cd research
npm run collect -- --interval 20 --duration 7100 >> data/collector-catalog.log 2>&1
```

The cloud container capped background jobs at 2 h, hence `--duration 7100`. Locally you can run it longer or under
a process supervisor. The DB uses WAL with `busy_timeout=30000`, so a scan can run while the collector writes.
Expect harmless `missing from /books (closed or unknown token)` lines for settled Polymarket markets.

## 4. Re-scan and read results

```bash
npm run arb -- --db --skew 3000 > data/db-scan.txt     # replays all snapshots; rewrites arb_observations per pair
npm run arb -- --live                                    # one live pass over the catalog
```

`reports/SLICE1-SUMMARY.md` is the running write-up. Its dated "Update at ~N h" paragraphs record each rescan.

## 5. State of findings (through ~39 h of synchronized books)

Fee-aware, depth-walked fills; net is after both venues' fees.

| Pair | Peak net | Notes |
|---|---|---|
| Dec FOMC Hike 25 (`fed-2026dec-h25`) | $93.31 on 61.8k contracts, $61.4k capital (7.4% ann.) | Best annualized: $33.00 on 5.7k contracts (~30%). |
| Jan Fed C25 (`fed-2027jan-c25`) | $89.98 on $10.5k (5.6% ann.) | |
| Jan Fed C26 (`fed-2027jan-c26`) | $77.03 (~5% ann.) | Open almost continuously. |
| Dec Hike 50+ (`fed-2026dec-h26`) | $66.53 on 13.8k contracts, $13.7k (23.5% ann.) | Kalshi NO 0.95 + Polymarket YES 0.041. Cleanest trade by dollars. |
| Maduro | $229.28 on $25k (11.3% ann.) | Basis risk: the venues define "leader" differently. |
| BTC/ETH barrier pairs | several $30-$85 near-dominance fills | Only the Kalshi NO + Polymarket YES direction counts; see below. |

- **Wick risk:** Polymarket BTC/ETH barrier markets trigger on any Binance 1-minute wick, while Kalshi uses the CF
  Benchmarks BRTI. Kalshi YES + Polymarket NO can therefore lose both legs. Those directions are listed in
  `ContractPair.unsafeDirections` on 11 pairs, and `findArb` skips them unless `--all` is passed. The
  Dec 3 BTC crash (~$59.2k → $52.0k) produced false "$3k arbs" before this fix.
- **Timing:** gaps open mostly in US hours.
- **Returns:** return on capital is T-bill-like unless the trade is about a week from settlement or can exit early.

## 6. Next steps (from the hand-off prompt)

- A. Durable collector plus backfill, run locally (section 3).
- B. Live alerts (a new watch script) for net-positive fills above a threshold.
- C. A payoff-matrix/dominance evaluator for multi-outcome groups (`PAIR_GROUPS` in `src/pairs/catalog.ts`).
- D. A convergence (early-exit) backtest on the snapshot DB (`src/arb/convergence.ts` is the trade-based version).
- E. A resolution-rule audit and catalog expansion (Mar 2027 FOMC and so on).
- F. Research into legal access to each venue from the user's jurisdiction.
- G. A cold review of `src/arb/engine.ts`, `src/venues/fees.ts` and `scripts/confirm-gaps.ts`.
- H. After the Dec 9 FOMC: an event study (`src/leadlag/fedEvents.ts`) and a rescan of the Dec pairs through settlement.
