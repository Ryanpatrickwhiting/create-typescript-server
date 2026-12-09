# Test M2 feasibility

**Zero eligible pairs.** At 01:06 UTC on December 9, 2026, the matcher identified 1,042 games listed on both venues, including 574 scheduled to start in the next 72 hours. These are lower bounds. A review of league names added 42 confirmed fixtures to the tally and left the opening pair list empty. Of 3,154 Polymarket US game listings, 2,112 lacked a unique Kalshi match on league, both participants and the Eastern game date. The counts below use the US venue’s league codes and show open fixtures / starts in 72 hours. The other 27 leagues had zero confirmed overlaps. [Opening catalog, exclusions and evidence](../../../research-ideas-data/sports-maker/pairs.json)

AHL 11/10, ATBL 6/1, ATP 30/28, AUTBL 1/1, BCL 3/3, BEL1 9/1, BOXING 20/14, BUN 1/0, BUN2 9/2, CBA 15/15, CBB 180/73, CFB 17/0, COD 4/4, CS2 17/17, DENBL 1/1, DOTA2 12/12, ECU1 6/1, EFL1 14/1.

EFL2 12/0, EFLC 1/0, EFLCH 6/2, EGPL 3/3, EKST 8/2, ENGNL 4/4, EPL 3/0, ERE 1/0, EUROCUP 10/10, EUROLG 10/10, FBL 4/0, FLC 1/0, FRA2 2/2, GLG 3/2, GLGW 4/4, GRSL 5/0, HNL 4/0, HUNBL 2/2.

IDNSL 9/4, ITFME 88/84, ITFWO 95/93, J1 10/0, J2 9/0, JPBL 4/4, JPBL2 5/5, KBL 3/3, KORIS 5/5, LAL 5/1, LAL2 5/2, LCO 2/2, LG1 1/0, LIG2 1/0, LIGAF 6/1, LIGPOR 9/1, LNB 1/1, LPB 3/2.

MODUS 15/15, MYSL 5/2, NBA 26/14, NBL 3/3, NFL 31/1, NHL 41/18, NLS 3/0, PL1 1/0, RL 8/8, SCLC 1/0, SCP 2/0, SEA 8/1, SERCA 8/0, SERCB 9/0, SERCC 8/2, SLB 2/2, SLNBL 1/1, SLR 3/0.

SPL 4/4, SRB 7/2, SWSL 6/0, T20ICR 4/4, TESTCR 1/1, TFF1 8/1, THAI1 8/0, TSL 3/0, UAEPL 5/0, UCL 5/5, UECL 11/5, UEL 3/3, UFC 8/0, VALORANT 2/2, VTB 3/3, WCBB 82/42, WSL 7/2.

The matched fixtures yielded 1,584 winner or draw candidates and 2,751 identical half-point spread or total candidates. Another 6,955 lines lacked a verified exact half-point counterpart. One draw lacked a verified Kalshi side. The other 4,334 candidates had an exceptional outcome with different or independently determined payouts.

Both NBA contracts include overtime and pay $0.50 on a draw without a tie strike. Kalshi specifies when a cancelled game pays a fair price. Polymarket US’s base contract also permits extending expiration. Even when both listings specify 48 hours, each exchange determines its own fair price. I required evidence of a common payout in that case. Kalshi ITF listings pay $0.50 for a pre-match walkover and keep a delayed match open within the same tournament. US listings use the last fair price for a walkover and a two-week postponement window. [Kalshi basketball terms](https://assets.kalshi.com/contract_terms/BASKETBALLGAMEWIN.pdf) · [US winner terms](https://www.polymarketexchange.com/files/product-terms/AEC.pdf) · [Market-specific rules](../../../research-ideas-data/sports-maker/pairs.json)

## Recording and tape

The 20-minute proof completed 1,200 one-second cycles. Median cycle spacing was 1.001 seconds. Eligible book cadence and hedge latency were unmeasurable. The independent controls below are excluded from these counts. [Proof recording](../../../research-ideas-data/sports-maker/proof-20m/2026-12-09.jsonl)

```json
{"pairs":0,"games":0,"cycles":1200,"snapshots":{"kalshi":0,"pmus":0},"pairedSnapshots":0,"intervalMs":{"cycles":{"n":1199,"min":957,"p50":1001,"p90":1007,"p99":1017,"max":1064},"kalshi":null,"pmus":null},"tapePrints":{"kalshi":0,"pmus":0,"unavailableKalshiTickers":[],"unavailableUsDates":[]},"qualifyingSnapshotPairsA":{"primary":0,"rebate":0}}
```

Six independent Boston–Atlanta controls returned ten levels on each side of each book. The six US reads repeated one CDN quote, 13.9–23.9 seconds old on receipt. Kalshi supplied taker side and its latest prints were 0.167–1.320 seconds old. At 01:08 UTC the December 9 US tape returned 404. The latest available print was December 8 at 21:59:59.999 UTC, over 3h08m behind. That file was published 86m43s after its session closed. Its four columns omit taker side, so Strategy B is excluded. [Control observations](../../../research-ideas-data/sports-maker/endpoint-controls.json) · [US tape definitions](https://docs.polymarket.us/faqs/execution-tape.md)

The scorer joins after both responses arrive and uses the first eligible hedge quote, timing Kalshi from request start and the US book from its CDN timestamp. It drops intervals across missed cycles or gaps over 60 seconds, following Test M. One hourly matcher check used 14 requests. With even one continuously recorded pair, 2,500 requests over 72 hours allow at best one two-book sweep every 207.4 seconds before discovery and tape costs. This budget cannot establish two-second hedge execution.

## Commands

From `research/`, the recorder discovers a fresh opening list and chooses a fixed interval from its size and remaining request budget. Score after the recorder finishes.

```powershell
$out = 'C:\Users\Ryanp\Projects\research-ideas-data\sports-maker\forward-72h'
node --import tsx src/sportsmaker/recorder.ts --out $out --duration 259200 --min-free-gb 9
node --import tsx scripts/sports-maker/score.ts --out $out
```

## Check by the main agent (2026-12-09)

- `npm run typecheck` passes and the 11 unit tests in `src/sportsmaker/` pass. No recorder process was left running.
- `pairs.json` holds 0 pairs and 13,402 exclusions: 6,955 spread or total lines without an identical counterpart,
  4,151 winner markets excluded only because each venue settles a cancelled or postponed game at its own fair
  price, 2,112 listings without a unique fixture match, 183 walkover differences, 1 unverified mapping. The matching
  rule in the pre-declaration says a pair whose terms cannot be shown to match is left out, so zero is the faithful
  reading, and Test M2 is not run.
- The control read of one NBA game confirms the staleness figure: Polymarket US's book carried a timestamp 13.8
  seconds older than the request. Both venues showed the same best bid (78 cents) with 31,000 and 102,000 contracts
  behind it.
- The report's remark that 2,500 requests cannot cover 72 hours refers to the request cap I set for the build run,
  not to a limit on a recording. The recorder would need that cap lifted before any long run.
- The run saved the venues' public contract-terms PDFs and the Polymarket US trade file into the data folder
  outside the repository (29 MB).
- Not re-opened: whether to run a looser version that accepts the fair-price difference as a stated risk. With a
  14 to 24 second old hedge quote and no taker side in the tape, public data could not establish the hedge either
  way, so I did not pre-declare one.
