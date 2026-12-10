> Historical note from 2026-12-03. The current entry point is [`AGENTS.md`](AGENTS.md); every test and its verdict is in [`reports/TEST-LEDGER.md`](reports/TEST-LEDGER.md).

# Local state (2026-12-03, after the move from the cloud session)

Read-only research. No orders, no authenticated trading APIs, no money movement, no fabricated data.
Branch: `claude/kalshi-arbitrage-prediction-8tdl52`, pushed to GitHub. All work lives under `research/`.
The section "Handoff: where the cloud session left off" below is the cloud session's original note, kept for reference.

## What runs on this PC

| Scheduled task | What it does | Output |
|---|---|---|
| `PredictionMarketResearchCollector` | `src/collector.ts --interval 20 --duration 0 --log-dir data/logs`: books of every catalogued market on Kalshi, international Polymarket and Polymarket US | `data/research.db` (gitignored), `data/logs/collector-YYYY-MM-DD.log` |
| `PredictionMarketMacroCollector` | raw recorder (`scripts/raw-book-recorder.mjs`) for every strike of the November payrolls, unemployment and CPI markets on all three venues, every 60 s; meant to run through the Dec 10 CPI release | `.holding/stopgap-macro/data` (outside git) |
| `PredictionMarketOrderBookCollector` | disabled; the FOMC raw recorder that ran 2026-12-02 21:23 to 12-03 16:25 UTC before the collector was available locally. Its books are imported into `research.db` | `.holding/stopgap/data` (outside git) |

- Register or remove the collector task: `powershell -ExecutionPolicy Bypass -File scriptsegister-collector-task.ps1 [-Unregister]`.
  Stopping the task does not stop the `node` process; stop that process too (its pid is in `data/research.db.collector.lock`).
- Only the collector writes `data/research.db` (a lock file enforces one collector per database). Analysis and
  subagents work on a copy: `VACUUM INTO` a second file and point `RESEARCH_DB` at it.
- The database grows by roughly 1.5 GB a day at 20 s. The collector stops itself below 5 GB free (`--min-free-gb`).
- Known gaps in `book_snapshots`: the cloud collector's restarts, and 2026-12-03 15:41 to 16:14 UTC for the
  non-FOMC pairs (between the cloud snapshot and the local start). Polymarket US history starts 2026-12-02 21:23 UTC.

## Commands (run from `research/`)

```bash
npm run typecheck && npm test
npm run arb -- --live                      # one live pass: pairs, DOMINANCE and BUCKET SET sections
RESEARCH_DB=<copy> npm run arb -- --db --skew 5000    # replay snapshots (rewrites arb_observations in that file)
npm run watch                              # alert-only watcher: net >= $20 and annualized >= 15% by default
npx tsx scripts/gen-audited-pairs.ts       # regenerate src/pairs/catalogAudited.ts from data/catalog-candidates.json
```

`PMUS_FEE_SCENARIO` selects the Polymarket US fee model: `api` (default, full API taker fee), `api-rebate` (70% API
taker rebate, 2026-11-21 to 2026-12-31) or `app-tier1`.

## What was added locally

- Windows fixes for the npm scripts and entry points; collector lock, daily logs, disk guard.
- Polymarket US as a venue (`src/venues/polymarketUs.ts`, fee model in `src/venues/fees.ts`), 36 audited
  Kalshi vs Polymarket US pairs and 8 new Kalshi vs international pairs (`src/pairs/catalogAudited.ts`,
  `src/pairs/all.ts`).
- `reports/access.md` (who may trade which venue), `reports/catalog-candidates.md` (resolution-rule audit).
- `src/arb/watch.ts` (live alerts; `reports/watch.md`), `src/arb/dominance.ts` (payoff-matrix evaluator for
  dominance pairs and bucket sets; `reports/dominance.md`).

---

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
