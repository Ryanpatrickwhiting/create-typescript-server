# Payoff matrices for cross-venue contracts

The live scan found no positive guaranteed fill for the shutdown pair or any of the eight bucket sets. The Fed cut-count, Fed hike-count and French presidential baskets showed a profit only under the assumption that a listed outcome wins. The replay found positive shutdown fills and some FOMC fills funded entirely on Polymarket.

## Payoff and execution model

One unit buys one contract on each leg. A matrix row describes one settlement outcome, with a 1 for each purchased leg that pays a dollar and a 0 for each leg that expires worthless. The row sum is the payout per unit. The smallest row sum among possible states is the guaranteed floor. Every excluded row keeps its reason, payout and net profit in the fill.

At size `n`, the evaluator subtracts cumulative premium and taker fees from `n × floor`. It walks all legs together to the next price-level boundary, the optional `step`, or the remaining `maxContracts`, whichever comes first. The first gross edge must be positive after rounding to six decimals. Subsequent chunks use the unrounded marginal gross edge. The walk continues through dips in net profit while that edge stays positive, and keeps the first size attaining the highest positive net profit.

Each purchased contract on each venue incurs its own model's fee on its cumulative quantity and volume-weighted average price (VWAP). The fill records VWAP and levels used for each leg, plus the quantity, side, price and fee for each contributing order. Net return divides floor profit by premium plus fees. Simple annualization multiplies net return by 365 divided by days to settlement, using the latest input timestamp unless the caller supplies an evaluation time. Annualization is omitted with one hour or less remaining.

| Builder | Purchases | Possible outcomes and coverage |
| --- | --- | --- |
| Equivalent pair | Buy opposite sides, or the same native side when B is inverted. | The two consistent resolutions each pay exactly $1 per unit. |
| Declared implication | Buy NO on the contract whose YES implies the other's YES, and buy YES on the implied contract. | Of the four native resolutions, only the counterexample is excluded. The shutdown pair keeps its `materially_different` rating. |
| Bucket set | Buy each bucket across the cheapest available ask levels. An inverted contract supplies its matched bucket through its native NO side. | One row per winning bucket pays $1. A missing bucket, or use of a venue whose coverage is incomplete or unknown, makes “no listed bucket resolves YES” possible and sets the floor to $0. |

The bucket walk favors an exhaustive venue at the same price and otherwise follows catalog order for ties. A fill can use liquidity from multiple venues for a bucket. An exhaustive-only prefix retains its $1 floor even when a deeper level would use Kalshi's non-exhaustive FOMC buckets. The conditional calculation keeps the same ladders and fees and explicitly excludes the all-zero row. Its output shows the financial consequence if that exclusion fails.

## Parity with the ordinary engine

For an equivalent pair, both evaluators buy the sides returned by `sidesFor` and consume the same `buyLadder` levels through `LadderWalker`. With one source per leg and a $1 floor, they visit the same cumulative sizes, subtract costs in the same order and call the same fee models at the same VWAPs. They therefore make the same profit and tie decisions, including after a rounded fee temporarily erases a gain.

The tests compare size, premium, fees, profit, returns, sides, VWAP and levels using strict equality in both directions, including inverted contracts, fractional depth, caps and steps. They also cover the earliest gross-edge check, a Kalshi cent-rounding dip, non-exhaustive routes, switching venues and timestamp alignment. An independent pass on the recorded shutdown books compared size, premium, fees and net profit against `evaluateDirection("noA_yesB", …)` at every matched snapshot.

## Live public books

The capture below comes from `npx tsx src/arb/scan.ts --live` on 2026-12-03T16:27:12.174Z. All declared structures had books within the 15-second live window. In the ordinary section, Polymarket returned HTTP 404 for five books. The scanner skipped `btc-2026dec01-1800et-gt60000`, `btc-2026dec01-1800et-gt60400`, `btc-2026-dip55k`, `btc-2026dec-dip55k` and `eth-2026-dip1500`.

```text
DOMINANCE
shutdown-2026dec12
  guaranteed floor=$1/unit; no positive fill
  kalshi YES / polymarket YES: $1/unit; possible
  kalshi YES / polymarket NO: $0/unit; excluded (The reverse (Kalshi YES, Polymarket NO) needs a shutdown in effect at 10am Dec 12 that Polymarket does not count, which is essentially impossible under both definitions.)
  kalshi NO / polymarket YES: $2/unit; possible
  kalshi NO / polymarket NO: $1/unit; possible

BUCKET SET
fomc-2026dec-decision
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible when the fill uses kalshi (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": no positive fill
fomc-2027jan-decision
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible when the fill uses kalshi (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": no positive fill
fomc-2027mar-decision
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible when the fill uses kalshi (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": no positive fill
fomc-2027apr-decision
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible when the fill uses kalshi (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": no positive fill
fed-2026-cut-count
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": 2314 contracts, premium=$2309.8026 fees=$1.2496 net=$2.9478 return=0.13%, net if all lose=-$2311.0522
fed-2026-hike-count
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": 14.98 contracts, premium=$14.8548 fees=$0.0675 net=$0.0577 return=0.39%, net if all lose=-$14.9223
venezuela-head-of-state-2026-12-31
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": no positive fill
france-president-2027
  guaranteed: no positive fill
  "no listed bucket resolves YES" is possible (floor=$0/unit).
  conditional, excluding "no listed bucket resolves YES": 80291.81 contracts, premium=$75276.2860 fees=$2675.1700 net=$2340.3540 return=3.00%, net if all lose=-$77951.4560
```

The standalone command `npx tsx scripts/shutdown-dominance.ts` fetched a separate pair of public books.

```text
shutdown-2026dec12 at 2026-12-03T16:27:12.371Z (skew 19 ms)
Kalshi YES 0.19/0.2  Polymarket YES 0.19/0.2
  guaranteed floor=$1/unit; no positive fill
  kalshi YES / polymarket YES: $1/unit; possible
  kalshi YES / polymarket NO: $0/unit; excluded (The reverse (Kalshi YES, Polymarket NO) needs a shutdown in effect at 10am Dec 12 that Polymarket does not count, which is essentially impossible under both definitions.)
  kalshi NO / polymarket YES: $2/unit; possible
  kalshi NO / polymarket NO: $1/unit; possible
```

## Database replay

The scanner ran with `--db --skew 3000` against the designated database copy. For the matrix sections it streams each required market in timestamp order. If the newest and oldest books span at most 3,000 ms, it evaluates the full tuple and consumes those snapshots. Otherwise it advances the books that are too old. A group needs every venue book for every bucket. Each count represents a matched observation, and each maximum is for a single observation.

The independent replay of the peak shutdown snapshot shows what the excluded-state judgment costs if it fails.

```text
shutdown-2026dec12 matched=7170 positive=826 engineParity=7170
Peak snapshot 2026-12-02T03:26:51.406Z skew=153ms
  guaranteed floor=$1/unit; 874.64 contracts, premium=$857.1472 fees=$11.5061 net=$5.9867 return=0.69%
  kalshi YES / polymarket YES: $1/unit, payoff=$874.6400 net=$5.9867; possible
  kalshi YES / polymarket NO: $0/unit, payoff=$0.0000 net=$-868.6533; excluded (The reverse (Kalshi YES, Polymarket NO) needs a shutdown in effect at 10am Dec 12 that Polymarket does not count, which is essentially impossible under both definitions.)
  kalshi NO / polymarket YES: $2/unit, payoff=$1749.2800 net=$880.6267; possible
  kalshi NO / polymarket NO: $1/unit, payoff=$874.6400 net=$5.9867; possible
```

### Replay summaries

```text
DOMINANCE
shutdown-2026dec12 matched=7170 guaranteedPositive=826 maxNet=$5.9867

BUCKET SET
fomc-2026dec-decision matched=7382 guaranteedPositive=21 maxNet=$36.6878; conditional excluding "no listed bucket resolves YES": positive=712 maxNet=$74.0961
fomc-2027jan-decision matched=7179 guaranteedPositive=109 maxNet=$0.0100; conditional excluding "no listed bucket resolves YES": positive=1093 maxNet=$22.0302
fomc-2027mar-decision matched=7179 guaranteedPositive=0 maxNet=$0.0000; conditional excluding "no listed bucket resolves YES": positive=0 maxNet=$0.0000
fomc-2027apr-decision matched=7179 guaranteedPositive=0 maxNet=$0.0000; conditional excluding "no listed bucket resolves YES": positive=0 maxNet=$0.0000
fed-2026-cut-count matched=7181 guaranteedPositive=0 maxNet=$0.0000; conditional excluding "no listed bucket resolves YES": positive=7181 maxNet=$36.6480
fed-2026-hike-count matched=7181 guaranteedPositive=0 maxNet=$0.0000; conditional excluding "no listed bucket resolves YES": positive=802 maxNet=$0.3448
venezuela-head-of-state-2026-12-31 matched=7170 guaranteedPositive=0 maxNet=$0.0000; conditional excluding "no listed bucket resolves YES": positive=5874 maxNet=$23.4086
france-president-2027 matched=7169 guaranteedPositive=0 maxNet=$0.0000; conditional excluding "no listed bucket resolves YES": positive=7169 maxNet=$2561.2489
```

<details>
<summary>Ordinary pair summaries from the same command</summary>

```text
fed-2026dec-c26                    n=4671 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.009 p99=-0.009 max=-0.009
fed-2026dec-c25                    n=2917 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.009 p99=-0.009 max=-0.009
fed-2026dec-h0                     n=7385 gross>0=10.8% net>0=10.6% episodes=15 longest=241 maxNet=$9.57 grossEdge p50=-0.002 p99=0.001 max=0.001
fed-2026dec-h25                    n=7384 gross>0=74.4% net>0=35.5% episodes=15 longest=672 maxNet=$93.31 grossEdge p50=0.003 p99=0.010 max=0.011
fed-2026dec-h26                    n=7383 gross>0=76.0% net>0=46.2% episodes=21 longest=1185 maxNet=$66.53 grossEdge p50=0.003 p99=0.009 max=0.012
fed-2027jan-c26                    n=7182 gross>0=70.7% net>0=70.6% episodes=2 longest=3038 maxNet=$77.03 grossEdge p50=0.010 p99=0.012 max=0.012
fed-2027jan-c25                    n=7180 gross>0=52.0% net>0=50.1% episodes=9 longest=1476 maxNet=$89.98 grossEdge p50=0.002 p99=0.014 max=0.017
fed-2027jan-h0                     n=7180 gross>0=33.8% net>0=6.4% episodes=18 longest=167 maxNet=$1.50 grossEdge p50=0.000 p99=0.030 max=0.030
fed-2027jan-h25                    n=7181 gross>0=39.5% net>0=7.2% episodes=5 longest=444 maxNet=$0.21 grossEdge p50=0.000 p99=0.020 max=0.020
fed-2027jan-h26                    n=7182 gross>0=36.8% net>0=36.8% episodes=1 longest=2645 maxNet=$58.19 grossEdge p50=-0.002 p99=0.008 max=0.008
fed-2027mar-c26                    n=7181 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.009 p99=-0.004 max=0.000
fed-2027mar-c25                    n=7180 gross>0=17.1% net>0=15.3% episodes=3 longest=924 maxNet=$0.27 grossEdge p50=-0.002 p99=0.007 max=0.007
fed-2027mar-h0                     n=7180 gross>0=8.3% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.010 p99=0.030 max=0.030
fed-2027mar-h25                    n=7182 gross>0=49.7% net>0=40.2% episodes=6 longest=1414 maxNet=$0.86 grossEdge p50=0.000 p99=0.030 max=0.030
fed-2027mar-h26                    n=7182 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.020 p99=-0.010 max=-0.010
fed-2027apr-c26                    n=7181 gross>0=93.5% net>0=91.4% episodes=6 longest=3655 maxNet=$0.70 grossEdge p50=0.011 p99=0.012 max=0.013
fed-2027apr-c25                    n=7181 gross>0=76.7% net>0=74.3% episodes=12 longest=1037 maxNet=$0.95 grossEdge p50=0.010 p99=0.020 max=0.020
fed-2027apr-h0                     n=7180 gross>0=100.0% net>0=82.1% episodes=5 longest=2079 maxNet=$0.70 grossEdge p50=0.020 p99=0.020 max=0.020
fed-2027apr-h25                    n=7182 gross>0=8.7% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.010 p99=0.010 max=0.010
fed-2027apr-h26                    n=7182 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.013 p99=-0.006 max=-0.006
fed-2026dec-anyhike                n=7181 gross>0=17.5% net>0=8.4% episodes=12 longest=340 maxNet=$1.49 grossEdge p50=-0.002 p99=0.008 max=0.010
fed-2026-endrate-ge450             n=7183 gross>0=45.7% net>0=21.6% episodes=116 longest=236 maxNet=$2.53 grossEdge p50=0.000 p99=0.014 max=0.020
fed-2026-cutcount-0                n=7181 gross>0=28.4% net>0=28.2% episodes=13 longest=841 maxNet=$1.62 grossEdge p50=0.000 p99=0.003 max=0.004
fed-2026-cutcount-1                n=7183 gross>0=100.0% net>0=100.0% episodes=1 longest=7183 maxNet=$5.23 grossEdge p50=0.003 p99=0.003 max=0.003
fed-2026-cutcount-2                n=7182 gross>0=45.8% net>0=45.8% episodes=3 longest=2605 maxNet=$0.22 grossEdge p50=0.000 p99=0.002 max=0.002
fed-2026-hikecount-1               n=7183 gross>0=4.4% net>0=4.4% episodes=3 longest=304 maxNet=$0.65 grossEdge p50=-0.004 p99=0.001 max=0.004
fed-2026-hikecount-2               n=7182 gross>0=13.3% net>0=1.6% episodes=1 longest=112 maxNet=$0.09 grossEdge p50=-0.003 p99=0.006 max=0.009
fed-2026-hikecount-3               n=7182 gross>0=3.2% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.007 p99=0.002 max=0.002
fed-2026-anycut                    n=7179 gross>0=38.9% net>0=25.4% episodes=39 longest=545 maxNet=$0.16 grossEdge p50=0.000 p99=0.006 max=0.006
cpi-2026nov-mom-le-m0.3            n=7175 gross>0=6.5% net>0=5.4% episodes=1 longest=386 maxNet=$0.36 grossEdge p50=-0.012 p99=0.009 max=0.009
cpi-2026nov-mom-ge0.6              n=7171 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.009 p99=-0.009 max=-0.009
cpi-2026nov-yoy-le3.3              n=7170 gross>0=2.8% net>0=2.8% episodes=1 longest=198 maxNet=$0.04 grossEdge p50=-0.008 p99=0.003 max=0.003
cpi-2026nov-yoy-ge4.4              n=7171 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.009 p99=-0.009 max=-0.009
cpi-2026nov-coremom-le0.1          n=7171 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.010 p99=0.000 max=0.000
cpi-2026nov-coremom-ge0.7          n=7170 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.009 p99=-0.009 max=-0.009
cpi-2026nov-coreyoy-le2.3          n=7171 gross>0=2.9% net>0=2.9% episodes=2 longest=108 maxNet=$1.49 grossEdge p50=-0.009 p99=0.006 max=0.006
cpi-2026nov-coreyoy-ge3.2          n=7172 gross>0=51.2% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=0.001 p99=0.001 max=0.001
jobs-2026nov-nfp-ge150k            n=7171 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.010 p99=0.000 max=0.000
jobs-2026nov-u3-le3.8              n=7171 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.007 p99=-0.006 max=-0.001
jobs-2026nov-u3-ge4.6              n=7171 gross>0=0.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.009 p99=-0.008 max=-0.008
recession-2026                     n=7172 gross>0=41.6% net>0=41.1% episodes=3 longest=2943 maxNet=$0.38 grossEdge p50=-0.001 p99=0.008 max=0.008
ust10y-2026dec-below4.8            n=7171 gross>0=48.7% net>0=23.6% episodes=22 longest=349 maxNet=$9.77 grossEdge p50=0.000 p99=0.050 max=0.090
ust10y-2026dec-below4.7            n=7171 gross>0=63.9% net>0=60.9% episodes=18 longest=1166 maxNet=$7.82 grossEdge p50=0.010 p99=0.070 max=0.080
spx-2026eoy-gt8000                 n=7171 gross>0=0.4% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.025 p99=-0.005 max=0.004
btc-2026-dip55k                    n=6152 gross>0=40.0% net>0=1.0% episodes=11 longest=34 maxNet=$0.01 grossEdge p50=0.000 p99=0.159 max=0.159
btc-2026-dip50k                    n=7172 gross>0=55.7% net>0=1.0% episodes=17 longest=17 maxNet=$30.82 grossEdge p50=0.002 p99=0.116 max=0.319
btc-2026-dip45k                    n=7171 gross>0=73.1% net>0=47.7% episodes=105 longest=698 maxNet=$501.67 grossEdge p50=0.008 p99=0.056 max=0.169
btc-2026-dip40k                    n=7171 gross>0=22.9% net>0=10.3% episodes=16 longest=178 maxNet=$250.85 grossEdge p50=-0.003 p99=0.034 max=0.053
btc-2026-reach100k                 n=7171 gross>0=19.2% net>0=0.1% episodes=1 longest=6 maxNet=$0.01 grossEdge p50=0.000 p99=0.003 max=0.003
btc-2026dec-dip55k                 n=6126 gross>0=17.7% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=-0.010 p99=0.070 max=0.119
btc-2026dec-reach65k               n=7170 gross>0=70.3% net>0=24.2% episodes=97 longest=241 maxNet=$56.90 grossEdge p50=0.010 p99=0.040 max=0.050
btc-2026dec-reach70k               n=7170 gross>0=21.3% net>0=11.4% episodes=11 longest=507 maxNet=$22.22 grossEdge p50=0.000 p99=0.020 max=0.030
eth-2026-dip1500                   n=6578 gross>0=67.5% net>0=0.2% episodes=5 longest=6 maxNet=$0.02 grossEdge p50=0.008 p99=0.051 max=0.160
eth-2026-dip1250                   n=7171 gross>0=25.6% net>0=2.7% episodes=6 longest=109 maxNet=$0.94 grossEdge p50=0.000 p99=0.040 max=0.130
eth-2026-dip1000                   n=7172 gross>0=75.6% net>0=70.6% episodes=19 longest=2514 maxNet=$9.88 grossEdge p50=0.007 p99=0.016 max=0.023
pol-venezuela-leader-2026-maduro   n=7171 gross>0=100.0% net>0=100.0% episodes=1 longest=7171 maxNet=$229.28 grossEdge p50=0.017 p99=0.037 max=0.037
pol-venezuela-leader-2026-rodriguez n=7172 gross>0=63.8% net>0=28.5% episodes=5 longest=560 maxNet=$2.82 grossEdge p50=0.004 p99=0.013 max=0.013
pol-france-pres-2027-lepen         n=7171 gross>0=99.6% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=0.004 p99=0.024 max=0.025
pol-france-pres-2027-lisnard       n=7170 gross>0=45.2% net>0=7.9% episodes=1 longest=563 maxNet=$39.42 grossEdge p50=0.000 p99=0.027 max=0.034
pol-france-pres-2027-melenchon     n=7170 gross>0=100.0% net>0=0.0% episodes=0 longest=0 maxNet=$0.00 grossEdge p50=0.010 p99=0.010 max=0.010
pol-france-pres-2027-hollande      n=7171 gross>0=90.0% net>0=35.2% episodes=4 longest=2387 maxNet=$0.70 grossEdge p50=0.004 p99=0.013 max=0.013
```

</details>

## Limitations

- Equal quantities on every logical leg limit this model to baskets that can be bought in that ratio. Quoted sizes can be fractional. A real venue may impose lot sizes, order minima or position limits.
- Routing uses the cheapest displayed premium at each step. Fees enter when evaluating the resulting basket. A different allocation could reduce fees or preserve coverage by paying more on an exhaustive venue. The all-zero row conservatively applies to the entire mixed fill once any non-exhaustive venue contributes.
- Cross-venue execution carries legging risk. Quotes can move before every order fills, including within the timestamp window. Repeated positive observations can describe the same resting liquidity.
- The shutdown floor depends on the catalog judgment about Kalshi YES and Polymarket NO. A different interpretation or oracle ruling could produce the excluded loss. Bucket floors likewise depend on the catalog's partition and resolution assumptions.
- Replay fees come from the public fee metadata retrieved for this run. The annualized return uses the catalog settlement time. Disputes, later redemption and capital transfer delays can extend the holding period.
