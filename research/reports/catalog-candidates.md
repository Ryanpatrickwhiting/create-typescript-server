# Prediction-Market Resolution-Rule Audit & Candidate Pair Catalog

> **Provenance and verification (added 2026-12-03).** This audit was produced by a Gemini subagent on 2026-12-02
> from the venues' public APIs. It was then checked independently: every ticker, slug, condition id, token id and
> rule text in `data/catalog-candidates.json` was re-fetched from the live APIs and compared (496 of 496 fields
> matched), and the quotes attributed to the Kalshi `FEDDECISION.pdf` and Polymarket US `RDC.pdf` contract terms were
> read against those PDFs. The classifications (`equivalent_with_caveats` / `not_equivalent`) are the subagent's
> judgement and were spot-checked only. `src/pairs/catalogAudited.ts` is generated from the JSON file by
> `scripts/gen-audited-pairs.ts`.

**Date:** 2026-12-02  
**Venues audited:** Kalshi (`api.elections.kalshi.com`), Polymarket International (`gamma-api.polymarket.com`), Polymarket US (`gateway.polymarket.us`)  
**Total candidate pairs:** 50 (`equivalent`: 0, `equivalent_with_caveats`: 40, `not_equivalent`: 10)

---

## Part 1: FOMC Rate-Decision Audit (December 2026 & January 2027)

### Coverage Check
- **December 9, 2026 FOMC meeting:** Listed on all three venues — Kalshi (`KXFEDDECISION-26DEC`), Polymarket International (`fed-decision-in-december-20260729232808632`), and Polymarket US (`usfed-fomc-2026-12-09`).
- **January 27, 2027 FOMC meeting:** Listed on Kalshi (`KXFEDDECISION-27JAN`) and Polymarket International (`fed-decision-in-january-20260729233815502`). **Confirmed NOT listed on Polymarket US** as of 2026-12-02 (`GET /v1/events/slug/usfed-fomc-2027-01-27` returned HTTP 404; `/v1/events?tagSlug=fed&active=true&closed=false` returned 7 active Fed events, only Dec 2026 FOMC; `/v1/search?query=Fed%20Decision` returned only `usfed-fomc-2026-12-09`).
- **Contract-terms PDFs fetched & audited:** Kalshi `https://assets.kalshi.com/contract_terms/FEDDECISION.pdf` (and CFTC certification `.../product-certifications/FEDDECISION.pdf`) and Polymarket US `https://www.polymarketexchange.com/files/product-terms/RDC.pdf`.

### Question 1: Which rate defines the change?
- **Kalshi:** Defines the underlying as the **target federal funds rate range** as a whole and does **not** specify upper bound vs. lower bound in `rules_primary`, `rules_secondary`, or `FEDDECISION.pdf`.
  > *"The Underlying for this Contract is Federal Open Market Committee (“FOMC”) decisions to change (or not change) the target federal funds rate range."* (`FEDDECISION.pdf`)
- **Polymarket International:** Explicitly specifies the **upper bound** of the target federal funds range.
  > *"The FED interest rates are defined in this market by the upper bound of the target federal funds range. ... This market will resolve to the amount of basis points the upper bound of the target federal funds rate is changed by versus the level it was prior to the Federal Reserve's December 2026 meeting."* (`description`)
- **Polymarket US:** Explicitly specifies the **upper bound** of the target federal funds rate range in both API market descriptions and `RDC.pdf`.
  > *"This market will settle to Yes if the Federal Reserve increases the upper bound of the target federal funds rate by 25 basis points at the December 2026 Federal Open Market Committee (FOMC) meeting, currently scheduled for December 8-9."* (`description`)  
  > *"US Federal Reserve: the upper bound of the target federal funds rate range. ... If {rate} is defined by an upper and lower bound, the relevant change is the change to the upper bound."* (`RDC.pdf`)
- **Risk:** If the FOMC narrowed or widened the target range by moving only one bound (or shifted to a single point target), Polymarket International and Polymarket US resolve unambiguously on the upper bound, whereas Kalshi's rule text is ambiguous.

### Question 2: Bucket boundaries & non-25-bps moves
All three venues list five buckets: `Cut >25bps` / `50+ bps decrease`, `Cut 25bps` / `25 bps decrease`, `No change` (`Hike 0bps`), `Hike 25bps` / `25 bps increase`, and `Hike >25bps` / `50+ bps increase`. **However, each venue applies a different boundary/rounding rule for moves that are not multiples of 25 bps:**

- **Kalshi (`-C26`, `-C25`, `-H0`, `-H25`, `-H26`):** Uses strict `>25bps` for the outer buckets (note: the API strips the `>` symbol to spaces in `rules_primary` and `rules_secondary`, e.g., `"Hike   25 bps"`, while `title` and `yes_sub_title` show `>25bps`). Kalshi has **no rounding rule** and states `"at most one"` bucket can resolve Yes.
  > *"The outcomes are mutually exclusive: at most one can resolve to Yes. For example, a 50-basis-point hike resolves “Hike   25 bps” to Yes and “Hike 25 bps” to No."* (`rules_secondary`)
- **Polymarket International:** Labels the outer buckets `50+ bps`, but **rounds non-displayed moves UP to the nearest 25 bps**.
  > *"If the target federal funds rate is changed to a level not expressed in the displayed options, the change will be rounded up to the nearest 25 and will resolve to the relevant bracket. (e.g. if there's a cut/increase of 12.5 bps it will be considered to be 25 bps)"* (`description`)
- **Polymarket US:** Labels the outer buckets `50+ bps`, rounds moves **smaller than 25 bps** to 25 bps, and rounds moves **greater than 25 bps** to the **nearest** displayed option (with midpoint **37.5 bps** rounded away from zero).
  > *"If the change in the specified rate does not precisely match the displayed options, changes smaller than the smallest option of the same direction (increase/decrease) will be rounded to that smallest option, and changes greater than the smallest option of the same direction will be rounded to the nearest displayed option, with values exactly halfway between options being rounded away from zero."* (`description`; `RDC.pdf` adds: *"a decrease of 10 bps would be rounded to a decrease of 25 bps, and a decrease of 37.5 bps would be rounded to a decrease of 50+ bps."*)

| Hypothetical FOMC Move | Kalshi | Polymarket Intl | Polymarket US |
| --- | --- | --- | --- |
| `0`, `±25`, `±50`, `±75` bps | Exact matching bucket | Exact matching bucket | Exact matching bucket |
| `±10` or `±12.5` bps (in `(0, 25)`) | **No rounding rule** (all 5 may resolve No) | `25 bps` bucket | `25 bps` bucket |
| `±30` or `±35` bps (in `(25, 37.5)`) | **`>25bps` bucket** | **`50+ bps` bucket** (rounds up) | **`25 bps` bucket** (rounds to nearest!) |
| `±37.5` or `±40` bps (in `[37.5, 50)`) | `>25bps` bucket | `50+ bps` bucket | `50+ bps` bucket |

Thus Kalshi `Hike >25bps` and Polymarket International `50+ bps increase` match on all moves `>25 bps` (assuming UMA interprets "rounded up" symmetrically away from zero for cuts too), **but Polymarket US diverges from both on any move in `(25, 37.5)` bps**, and **Kalshi diverges from both Polymarkets on any move in `(0, 25)` bps**.

### Question 3: Cancelled, postponed, or unscheduled meetings
- **Cancellation:** All three resolve the `No change` (`0 bps`) bucket to Yes and all other buckets to No — but on **different timelines**.
  - **Kalshi:**
    > *"If the scheduled FOMC meeting is canceled and does not occur on its scheduled date, “Fed maintains rate” resolves to Yes and all other outcomes resolve to No."* (`rules_secondary`)  
    > *"Expiration Date: The Expiration Date of the Contract shall be the sooner of the date of the first 2:05 PM ET following the release of a decision for <meeting> or three months after <date>."* (`FEDDECISION.pdf` — note the tension between `rules_secondary` tying cancellation to the scheduled date vs. `FEDDECISION.pdf`'s 3-month expiration cap.)
  - **Polymarket International:** Waits only until the **end date of the next scheduled meeting** (Jan 27, 2027 for Dec 2026; Mar 17, 2027 for Jan 2027).
    > *"If no statement is released by the end date of the next scheduled meeting, this market will resolve to the "No change" bracket."* (`description`)
  - **Polymarket US:** Explicitly follows a postponed/rescheduled meeting up to **three months** after the scheduled date.
    > *"Delayed Release: If {meeting} is postponed or rescheduled to any date before the Expiration Date, the Contract shall concern the rescheduled meeting and the Expiration Date will be amended to align with the new meeting date, unless otherwise specified in the Contract Terms."*  
    > *"Cancelation/Indefinite Delay/No Data by Expiration Date: If {meeting} is canceled outright, or does not occur by the Expiration Date, the “0 bps” or “No change” Contract will settle at $1.00 and all other Contracts will settle at $0.00."* (`RDC.pdf`; max Expiration Date = 3 months after scheduled date.)
- **Unscheduled / emergency meeting before or after:**
  - **Polymarket US (`RDC.pdf`):** Explicitly excludes emergency decisions from settling the contract, while updating the pre-meeting baseline:
    > *"Emergency Decisions: If {entity} makes an unscheduled rate decision outside of {meeting}, such decision does not affect settlement of Contracts referencing {meeting}. However, the unscheduled rate change will be reflected in the baseline rate used to measure the {rate decision} at {meeting} (i.e., {rate decision} is always measured relative to the rate in effect immediately prior to {meeting})."*
  - **Polymarket International:** Measures change *"versus the level it was prior to the Federal Reserve's December 2026 meeting"* using *"the FOMC’s statement after its meeting scheduled for December 8-9, 2026"*, which likewise updates the baseline without settling on an inter-meeting emergency move.
  - **Kalshi:** Does not explicitly address unscheduled/emergency meetings in `rules_primary`, `rules_secondary`, or `FEDDECISION.pdf`.

### Question 4: Settlement source, time, and decision authority
- **Kalshi:**
  - **Source:** Federal Reserve System (`https://www.federalreserve.gov`; `fomccalendars.htm` is cited only as non-binding convenience instructions in the CFTC certification).
  - **Time:** Trading closes **before** the 2:00 PM ET FOMC release (`close_time`: `2026-12-09T18:59:00Z` / 1:59 PM ET in API; `FEDDECISION.pdf` specifies `Last Trading Time will be 1:55 PM ET`). Expiration time is `2:05 PM ET` (`expected_expiration_time`: `19:05:00Z`), with settlement no later than the following day.
  - **Authority:** **KalshiEX LLC (CFTC-regulated exchange)** in its sole discretion (`Rule 6.3(d)` review / `Rule 6.3(b)` payout determination).
- **Polymarket International:**
  - **Source:** Official FOMC statement via `https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm` (and `openmarket.htm`).
  - **Time:** `endDate` is `2026-12-09T23:59:00Z` (6:59 PM ET Dec 9) for Dec 2026 and `2027-01-28T04:59:00Z` (11:59 PM ET Jan 27) for Jan 2027; trading continues through the 2:00 PM ET release until oracle resolution.
  - **Authority:** **UMA Optimistic Oracle** on Polygon (`resolvedBy`: `0x69c47De9D4D3Dad79590d61b9e05918E03775f24`, `umaBond`: `$500`, `umaReward`: `$5`, `negRisk: true`).
- **Polymarket US:**
  - **Source:** Federal Reserve primary; `RDC.pdf` also authorizes **Secondary Sources**:
    > *"Secondary Sources: Reuters, Associated Press, Bloomberg News, Financial Times, The Wall Street Journal, and other widely recognized financial news organizations with dedicated central bank coverage."*
  - **Time:** Event `endDate` is `2026-12-10T04:59:00Z` (11:59 PM ET Dec 9), market API `endDate` is `2026-12-24T04:00:00Z`, and `RDC.pdf` sets Expiration Time to `11:59:59 PM ET` on the calendar day of the official declaration (with Last Trading Date and Time equal to Expiration Date and Time).
  - **Authority:** **Polymarket US Exchange (CFTC-regulated DCM)** pursuant to the PMUS Rulebook (`Contract Outcome Review Process`).

### Question 5: Can the market close or settle early?
- **Kalshi:** **Yes.** API `can_close_early: true`; `FEDDECISION.pdf` sets Expiration Date to *"the sooner of the date of the first 2:05 PM ET following the release of a decision for <meeting> or three months after <date>"*, and trading closes before the release.
- **Polymarket International:** **Yes.**
  > *"This market may resolve as soon as the FOMC’s statement for their December meeting with relevant data is issued."*
- **Polymarket US:** **Yes.**
  > *"Early Release: Should {entity} announce the {rate decision} for the relevant period before the scheduled conclusion of {meeting}, the Expiration Date will be amended to the calendar day of the qualifying announcement."* (`RDC.pdf`)

### Question 6: Other differences that could split resolution
1. **Revisions / clerical errors:** Kalshi ignores revisions after 2:05 PM ET (*"Revisions to the Underlying made after Expiration will not be accounted for in determining the Expiration Value."* — `FEDDECISION.pdf`); Polymarket US evaluates the initial release and deems Exchange settlement final (`RDC.pdf`); Polymarket International has no anti-revision clause and UMA's challenge window could incorporate a same-day correction.
2. **Winner-take-all vs. "at most one":** Polymarket International uses `negRisk: true` (structurally enforcing exactly one winner); Kalshi states *"at most one can resolve to Yes"*, leaving an unmapped gap for moves in `(0, 25)` bps.
3. **Discretionary override / reformulated rate:** Both Kalshi (`Rule 7.2`) and Polymarket US (`Clarifications`, `Reformulated Rate`, `Split Decisions` in `RDC.pdf`) reserve unilateral exchange discretion to designate substitute source agencies or amend specifications; Polymarket International relies on decentralized UMA governance.
4. **Trading-cutoff asymmetry:** Kalshi halts trading before 2:00 PM ET (1:59 PM ET API / 1:55 PM ET PDF), whereas both Polymarket venues remain open through the announcement — creating leg/execution risk if unwinding rather than holding to settlement.

---

## Part 2: Candidate Pairs by Category

### 1. FOMC (`fomc` — Dec 2026, Jan 2027, Mar 2027, Apr 2027)
*Note: June 2027+ FOMC meetings are listed on Kalshi (`KXFEDDECISION-27JUN` through `28JAN`) but not yet listed on Polymarket International or Polymarket US.*

| ID | Venues Present | Classification | Single Most Important Caveat |
| --- | --- | --- | --- |
| `fomc-2026-12-cut50` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Non-25-bps move boundary and rounding rules |
| `fomc-2026-12-cut25` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Non-25-bps move boundary and rounding rules |
| `fomc-2026-12-nochng` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Cancellation and postponement horizon |
| `fomc-2026-12-hike25` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Non-25-bps move boundary and rounding rules |
| `fomc-2026-12-hike50` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Non-25-bps move boundary and rounding rules |
| `fomc-2027-01-cut50` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Bucket label '>25bps' vs '50+ bps' (aligned via rounding-up rule, but relies on rounding clause) |
| `fomc-2027-01-cut25` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Non-25-bps move rounding in (0, 25) bps |
| `fomc-2027-01-nochng` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Cancellation and postponement horizon |
| `fomc-2027-01-hike25` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Non-25-bps move rounding in (0, 25) bps |
| `fomc-2027-01-hike50` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Bucket label '>25bps' vs '50+ bps' (aligned via rounding-up rule, but relies on rounding clause) |
| `fomc-2027-03-cut50` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Bucket label '>25bps' vs '50+ bps' (depends on rounding-up clause) |
| `fomc-2027-03-cut25` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Non-25-bps move rounding in (0, 25) bps |
| `fomc-2027-03-nochng` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Cancellation and postponement horizon |
| `fomc-2027-03-hike25` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Non-25-bps move rounding in (0, 25) bps |
| `fomc-2027-03-hike50` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Bucket label '>25bps' vs '50+ bps' (depends on rounding-up clause) |
| `fomc-2027-04-cut25` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Non-25-bps move rounding in (0, 25) bps |
| `fomc-2027-04-nochng` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Cancellation and postponement horizon |
| `fomc-2027-04-hike25` | Kalshi, Polymarket Intl | `equivalent_with_caveats` | Non-25-bps move rounding in (0, 25) bps |

### 2. US CPI (`cpi` — November 2026 release, scheduled Dec 10, 2026)
*Note: December 2026 CPI is currently listed on Kalshi (`KXCPI-26DEC`, `KXCPIYOY-26DEC`, `KXCPICORE-26DEC`, `KXCPICOREYOY-26DEC`), but not yet listed on Polymarket International or Polymarket US. Polymarket International lists point buckets (`0.1%`, `0.2%`, ...) whose upper tail (`>= X+0.1%`) matches Kalshi and Polymarket US (`> X`) at 1-decimal BLS precision.*

| ID | Venues Present | Classification | Single Most Important Caveat |
| --- | --- | --- | --- |
| `cpi-2026-11-mom-gt0pt5` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |
| `cpi-2026-11-yoy-gt4pt3` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |
| `cpi-2026-11-core-mom-gt0pt6` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |
| `cpi-2026-11-core-yoy-gt3pt1` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |
| `cpi-2026-11-mom-gt0pt2` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |
| `cpi-2026-11-mom-gt0pt3` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |
| `cpi-2026-11-yoy-gt3pt8` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |
| `cpi-2026-11-core-yoy-gt2pt8` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delayed release / government shutdown fallback divergence |

### 3. US Nonfarm Payrolls & Unemployment Rate (`nfp` — November 2026 release, scheduled Dec 4, 2026)
*Note: December 2026 NFP is listed only on Kalshi (`KXPAYROLLS-26DEC`), not yet on Polymarket International or Polymarket US.*

| ID | Venues Present | Classification | Single Most Important Caveat |
| --- | --- | --- | --- |
| `nfp-2026-11-gt150k` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Strict '>' vs inclusive '>=' at exact 150,000 boundary — BLS reports monthly nonfarm payroll changes in whole thousands, making an exact print of +150,000 plausible. |
| `nfp-2026-11-gt50k` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delay fallback and trading cutoff |
| `nfp-2026-11-gt100k` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delay fallback and trading cutoff |
| `nfp-2026-11-gt125k` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delay fallback and trading cutoff |
| `nfp-2026-11-u3-gt4pt5` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Delayed-release fallback window divergence |
| `nfp-2026-11-u3-gt4pt1` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delay fallback window, revisions, and trading cutoff |
| `nfp-2026-11-u3-gt4pt2` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delay fallback window, revisions, and trading cutoff |
| `nfp-2026-11-u3-gt4pt3` | Kalshi, Polymarket US | `equivalent_with_caveats` | Delay fallback window, revisions, and trading cutoff |

### 4. Crypto — BTC & ETH (`crypto` — Dec 2026 one-touch & End-of-2026 fixed-date)
*Note: Fixed-date end-of-January 2027 BTC/ETH price markets were not listed on two or more venues as of 2026-12-02 (Kalshi `KXBTCD`/`KXETHD` currently extend to Dec 4, 2026; year-end Dec 31, 2026 BTC price ranges exist on Kalshi and Polymarket US).*

| ID | Venues Present | Classification | Single Most Important Caveat |
| --- | --- | --- | --- |
| `crypto-btc-eoy2026-60k-65k` | Kalshi, Polymarket US | `equivalent_with_caveats` | Simple average vs 20% trimmed mean over the final 60 seconds of BRTI |
| `crypto-btc-eoy2026-65k-70k` | Kalshi, Polymarket US | `equivalent_with_caveats` | Simple average vs 20% trimmed mean over the final 60 seconds of BRTI |
| `crypto-btc-eoy2026-70k-75k` | Kalshi, Polymarket US | `equivalent_with_caveats` | Simple average vs 20% trimmed mean over the final 60 seconds of BRTI |
| `crypto-btc-dec2026-hit-70k` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Different price oracle & aggregation (Binance BTC/USDT 1m High vs CF Benchmarks BRTI 60s 20% trimmed mean) — Polymarket Intl settles on any single Binance BTC/USDT 1-minute candle High >= strike (single-exchange USDT quote, unsmoothed wick). |
| `crypto-btc-dec2026-hit-75k` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Different price oracle & aggregation (Binance BTC/USDT 1m High vs CF Benchmarks BRTI 60s 20% trimmed mean) — Polymarket Intl settles on any single Binance BTC/USDT 1-minute candle High >= strike (single-exchange USDT quote, unsmoothed wick). |
| `crypto-btc-dec2026-dip-55k` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Different price oracle & aggregation (Binance BTC/USDT 1m Low vs CF Benchmarks BRTI 60s 20% trimmed mean) — Polymarket Intl resolves Yes on any single Binance BTC/USDT 1-minute candle Low <= $55,000, whereas Kalshi and Polymarket US require the CF Benchmarks BRTI 60-second 20%/20% trimmed mean to breach $55,000. |
| `crypto-eth-dec2026-hit-2000` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Different price oracle & aggregation (Binance ETH/USDT 1m High vs CF Benchmarks ETHUSD_RTI 60s 20% trimmed mean) — Polymarket Intl resolves Yes on any Binance ETH/USDT 1-minute candle High >= strike, whereas Kalshi and Polymarket US use CF Benchmarks ETHUSD_RTI (USD spot index) 60-second 20%/20% trimmed mean. |
| `crypto-eth-dec2026-hit-2500` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Different price oracle & aggregation (Binance ETH/USDT 1m High vs CF Benchmarks ETHUSD_RTI 60s 20% trimmed mean) — Polymarket Intl resolves Yes on any Binance ETH/USDT 1-minute candle High >= strike, whereas Kalshi and Polymarket US use CF Benchmarks ETHUSD_RTI (USD spot index) 60-second 20%/20% trimmed mean. |

### 5. US Politics (`politics` — fixed settlement within 6 months)

| ID | Venues Present | Classification | Single Most Important Caveat |
| --- | --- | --- | --- |
| `pol-cryptoleg-2026` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Resolution authority, credible reporting, and 1-minute end-of-year boundary |
| `pol-rubio-out-2026` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Effective-date horizon on announced departures (18 months on Polymarket US vs unlimited on Kalshi/Poly Intl) |
| `pol-alito-retire-2026` | Kalshi, Polymarket Intl, Polymarket US | `equivalent_with_caveats` | Death in office, non-retirement departure, and 18-month effective-date cap |
| `pol-powell-gov-out-2026` | Kalshi, Polymarket US | `equivalent_with_caveats` | 12-month vs 18-month maximum effective-date horizon for announced departures |
| `pol-hegseth-out-2026` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Actual vacation of office (Kalshi) vs announcement of departure (Polymarket Intl & US) — Kalshi requires Pete Hegseth to have 'an actual departure date and vacate the role within the time period' (before Jan 1, 2027). |
| `pol-lisacook-out-2026` | Kalshi, Polymarket US | `not_equivalent` | Announcement qualifies (Kalshi) vs formal cessation required (Polymarket US) — Kalshi resolves Yes immediately if Lisa Cook announces before Jan 1, 2027 that she will leave office (as long as the departure is within 1 year of the statement). |
| `pol-saveact-2026` | Kalshi, Polymarket Intl, Polymarket US | `not_equivalent` | Bill scope: H.R. 22 only (Kalshi) vs any federal voter-citizenship bill including H.R. 7296 (Polymarket Intl & US) — Kalshi resolves Yes only if 'the SAVE Act (H. |
| `pol-btcreserve-2026` | Kalshi, Polymarket Intl | `not_equivalent` | Issuing an EO or law creating a reserve (Kalshi) vs actually holding non-confiscated BTC in reserves (Polymarket Intl) — Kalshi resolves Yes if Donald Trump issues an executive order or signs a bill 'creating a “Strategic Bitcoin Reserve,” “National Bitcoin Reserve,” or any other formal government-held stockpile of Bitcoin after Issuance and before Jan 1, 2027 (ET)'. |

---

## NOT FETCHED / Failed or Empty Requests

| URL | Status | Error / Finding |
| --- | --- | --- |
| `https://gateway.polymarket.us/v1/events/slug/usfed-fomc-2027-01-27` | `NOT FETCHED` | HTTP 404 Not Found (`{"code":5,"message":"The server was unable to process your request."}`) — confirms January 2027 FOMC is not listed on Polymarket US. |
| `https://gamma-api.polymarket.com/events?closed=false&tag_slug=crypto&limit=100` | `NOT FETCHED` | HTTP 406 Not Acceptable (`{"error":"gzip_required","hint":"send the header Accept-Encoding: gzip. /events and /events/keyset pages with limit above 50 are served compressed only."}`) — bypassed via `limit=50` and `/public-search`. |

*Empty-result checks (HTTP 200 returning `[]` / 0 open events, confirming non-listing as of 2026-12-02):*
- Polymarket International June 2027 FOMC (`fed-decision-in-june-2027`), December 2026 CPI (`december-inflation-us-monthly`, `december-inflation-us-annual`), December 2026 NFP/U-3 (`how-many-jobs-added-in-december-2026`, `december-unemployment-rate-2026`).
- Kalshi `KXMAXWELLPARDON` open events (`events: []`).

---

## Polymarket US Discovery Endpoints That Worked

All requests below were unauthenticated public `GET` requests under `https://gateway.polymarket.us/v1/` (HTTP 200):

1. **`GET /v1/events/slug/<slug>`** — Direct full event + markets + verbatim `description` + `contractTermsUrl` fetch (e.g., `/v1/events/slug/usfed-fomc-2026-12-09`, `/v1/events/slug/uscpi-nov-mom-2026-12-10`, `/v1/events/slug/btc-pricerange-yr-12-31-2026`, `/v1/events/slug/cryptoleg`).
2. **`GET /v1/events?tagSlug=<slug>&active=true&closed=false&limit=50&offset=<n>`** — **Best discovery endpoint.** Cleanly filters active open events by tag slug (`economics`, `fed`, `crypto`, `politics`, etc.) and supports `offset` pagination (e.g., `economics` returned 50 + 45 = 95 active events across two pages).  
   - *Note:* `category=macro` and `tag=fed-decision` query parameters returned HTTP 200 but were ignored by the backend (returning oldest closed NFL events from Nov 2025). Always use camelCase `tagSlug=...` with `active=true&closed=false`.
3. **`GET /v1/search?query=<text>`** — Full-text event search (returns up to 10 matching events; useful for `Fed%20Decision`, `CPI`, `Jobs`, `Unemployment`, `Bitcoin`, `Ethereum`).
4. **`GET /v1/tags`** — Returns tag objects (`id`, `slug`, `label`, `subtags`), though defaults to 100 tags heavily populated by sports/tennis tags.
5. **`GET /v1/categories`** — Returns top-level UI navigation tabs (`tabs` list, including `politics`, `weather`, and sports leagues).
6. **`GET /v1/markets?limit=10`** — Returns flat market list (HTTP 200).
7. **Contract-terms PDFs (linked via `contractTermsUrl` on market objects):** `GET https://www.polymarketexchange.com/files/product-terms/<CODE>.pdf` — verified HTTP 200 for `RDC.pdf` (Rate Decision Contracts) and `CPIC.pdf` (CPI Contracts); market responses also link `NFPC.pdf`, `URC.pdf`, and `CPC.pdf`.
