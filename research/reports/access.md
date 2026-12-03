# Venue Access and Legal Research: Kalshi, International Polymarket, and Polymarket US

*Disclaimer: This research note is for informational purposes only and is not legal advice. Consult qualified US derivatives and gaming counsel before opening accounts or trading.*

## Summary

1. **International Polymarket & US persons — VERIFIED (terms, geoblock, CEA swap rule); UNVERIFIED (2022 CFTC order primary text):** US residents, citizens, and persons located in the US are flatly prohibited from trading on `polymarket.com` / `clob.polymarket.com` under Polymarket's Terms of Use (effective Aug 11, 2026) and geoblock policy (close-only on frontend and API; VPNs strictly prohibited); under the CEA, retail off-exchange swaps are unlawful outside a DCM. *(Specific details of the Jan 3, 2022 CFTC Blockratize order rely on a secondary legal alert because `cftc.gov` returned HTTP 403 and are therefore **UNVERIFIED** from a primary CFTC copy.)*
2. **Polymarket US — VERIFIED (operator, registrations, eligibility, markets, fees); UNVERIFIED (exact CFTC order & waitlist launch dates):** Operated by **QCX LLC d/b/a Polymarket US** (CFTC-regulated DCM) and cleared by **QC Clearing LLC d/b/a Polymarket Clearing** (CFTC-regulated DCO) following Polymarket's $112M QCEX acquisition (July 21, 2025); open to verified individuals 18+ (age of majority) in permitted jurisdictions; lists USD-settled sports, politics, macro/economics (including FOMC), crypto, metals, oil/gas, weather, tech, and culture markets; API taker fee coefficient is `0.0695 × C × p × (1 − p)` (with a 70% API taker rebate promo Nov 21–Dec 31, 2026) and app/web Tier 1–4 coefficients run `0.11` to `0.0695`. *(Nov 2025 CFTC amended order and Dec 2025/Apr 2026 rollout dates are secondary-only and **UNVERIFIED**.)*
3. **Shared or separate liquidity — VERIFIED:** Polymarket US and International Polymarket are completely separate legal entities with separate order books, non-fungible contracts (single USD-cleared exchange instrument vs. Polygon ERC-1155 YES/NO tokens), different market IDs/slugs/tick sizes, and different resolution mechanisms (Exchange-determined vs. UMA Optimistic Oracle).
4. **Kalshi terms — VERIFIED (Member Agreement, Developer Agreement, rate limits); UNVERIFIED (Kalshi Rulebook text):** KalshiEX LLC requires age of majority, KYC, compliance with Applicable Law, and non-residence/non-location in restricted jurisdictions; the Developer Agreement (v1.1) restricts API use strictly to facilitating a Member's own trading, bars third-party data sharing, bars benchmarking/competitive monitoring, and grants Kalshi audit rights. *(The full Kalshi Rulebook could not be fetched and is **UNVERIFIED**.)*
5. **Implications for arbitrage & state risk — VERIFIED (structural gap); UNVERIFIED (trader's state applicability):** A US retail trader cannot lawfully/permissibly access the international Polymarket CLOB leg; price gaps measured between Kalshi and `clob.polymarket.com` do not establish executable arbitrage on Polymarket US, which has separate books, quotes, tick sizes, fees, and resolution rules. Because the trader's US state is unknown, state-level legality is undetermined; active state enforcement/geofencing already affects Nevada, Washington, and Utah (verified from primary state/court sources) and is contested in other states.

---

## International Polymarket and US persons

### What Polymarket's own terms and technical docs say

International Polymarket (`polymarket.com`, `clob.polymarket.com`, `gamma-api.polymarket.com`) is operated by **Adventure One QSS, Inc.** (governed by Panama law), licensing software developed by **Blockratize Inc.** Its footer on [polymarket.com/tos](https://polymarket.com/tos) (Effective as of August 11, 2026; accessed 2026-12-02) explicitly separates it from Polymarket US:

> "Polymarket operates globally through separate legal entities. Polymarket US is operated by QCX LLC d/b/a Polymarket US, a CFTC-regulated Designated Contract Market. This international platform is not regulated by the CFTC and operates independently."

The Terms of Use flatly bar US persons and US-located users from trading, including via proxies, third parties, or VPNs:

> "USE OF THE SITE, PLATFORM OR TECHNOLOGY FEATURES FOR TRADING IS NOT PERMITTED BY PERSONS OR ENTITIES WHO RESIDE IN, ARE LOCATED IN, ARE INCORPORATED IN, HAVE A REGISTERED OFFICE IN, OR HAVE THEIR PRINCIPAL PLACE OF BUSINESS IN THE UNITED STATES OF AMERICA ... (ANY SUCH PERSON OR ENTITY FROM THESE JURISDICTIONS, A 'RESTRICTED PERSON'). ADDITIONALLY, USE OF THE SITE, PLATFORM OR TECHNOLOGY FEATURES FOR TRADING IS NOT PERMITTED BY PERSONS OR ENTITIES (I) ON BEHALF OF ANY RESTRICTED PERSON(S) OR (II) DIRECTED, COORDINATED OR CONTROLLED BY ANY RESTRICTED PERSON..."

> "THERE ARE NO EXCEPTIONS; THEREFORE, IF YOU ARE A RESTRICTED PERSON, THEN DO NOT ATTEMPT TO USE THE SITE, PLATFORM OR ANY OF THE TECHNOLOGY FEATURES TO TRADE. USE OF A VIRTUAL PRIVATE NETWORK ('VPN') OR ANY SIMILAR TOOL TO ATTEMPT TO OR TO CIRCUMVENT THE RESTRICTIONS SET FORTH HEREIN IS STRICTLY PROHIBITED. ANY PERSON IN VIOLATION OF THESE TERMS MAY HAVE THEIR WALLETS PLACED IN CLOSE-ONLY MODE AND BE PROHIBITED FROM ACCESSING THE TECHNOLOGY FEATURES IN OUR SOLE DISCRETION."

Section "Restricted Jurisdictions" of the same Terms adds US **citizenship** as well:

> "You acknowledge and agree that you are not permitted to access, use or trade with the Contracts on the Platform if you are residing in, a citizen of, organized in or located in any jurisdiction identified as a restricted jurisdiction on the list published at https://docs.polymarket.com/api-reference/geoblock..."

On the API side, [docs.polymarket.com/api-reference/geoblock](https://docs.polymarket.com/api-reference/geoblock) (accessed 2026-12-02; no last-updated date displayed) lists **United States (`US`)** and **United States Minor Outlying Islands (`UM`)** under **"Regulatory-Restricted Jurisdictions (Close-Only on Frontend and API)"**:

> "Users can close existing positions but cannot open new ones, on both the frontend and the API."
> "Orders submitted from blocked regions will be rejected."

### What US law and federal regulators (CFTC) state

Under federal commodities law—quoted verbatim in the U.S. Court of Appeals for the Ninth Circuit's published opinion in *KalshiEX, LLC v. Assad*, No. 25-7516 (Aug 28, 2026) at [cdn.ca9.uscourts.gov/.../25-7516.pdf](https://cdn.ca9.uscourts.gov/datastore/opinions/2026/08/28/25-7516.pdf)—Dodd-Frank amended the Commodity Exchange Act (CEA) to make it:

> "unlawful for any person, other than an eligible contract participant, to enter into a swap unless the swap is entered into on, or subject to the rules of, a [DCM]."

Because international `polymarket.com` explicitly states it is *"not regulated by the CFTC"* and is not a CFTC-registered Designated Contract Market (DCM), a non-ECP US retail individual entering event-contract swaps on that venue faces both contractual prohibition and federal CEA illegality.

Regarding the CFTC's specific enforcement history against Polymarket: **UNVERIFIED** (primary `cftc.gov` URLs returned HTTP 403 Forbidden during this research). According to a secondary legal client alert by Proskauer Rose LLP ([proskauer.com](https://www.proskauer.com/blog/cftc-issues-cease-and-desist-order-to-binary-options-operator-using-smart-contracts), undated, accessed 2026-12-02):

> "On January 3, 2022, the Commodity Futures Trading Commission (the 'CFTC') entered an order charging Blockratize, Inc. (d/b/a Polymarket.com) ('Polymarket') with offering off-exchange binary options contracts and failing to register with the CFTC as a designated contract market or swap execution facility as required under the Commodity Exchange Act (the 'CEA'). (*In re Blockratize, Inc. d/b/a Polymarket.com*, CFTC Docket No. 22-09 (Order Jan. 3, 2022)). The CFTC ordered Polymarket to cease and desist all such unregistered market making activities and issued a $1.4 million fine..."

*(Note: Proskauer's summary also quotes then-Acting Director of Enforcement Vincent McGonagle: "all derivatives markets must operate within the bounds of the law regardless of the technology used." Because the underlying CFTC PDF on `cftc.gov` could not be fetched directly, exact order terms and any subsequent 2024–2025 DOJ/CFTC inquiry closures remain **UNVERIFIED** from primary government files.)*

---

## Polymarket US: operator, registration, launch, eligibility, markets, fees

### Operator and CFTC registrations

From the official exchange site [polymarketexchange.com](https://polymarketexchange.com/), [polymarketexchange.com/regulatory.html](https://www.polymarketexchange.com/regulatory.html), [polymarketexchange.com/clearing/](https://www.polymarketexchange.com/clearing/), the [Polymarket US Rulebook (Sept 30, 2026)](https://www.polymarketexchange.com/files/legal/Polymarket%20US%20Rulebook%20(2026.09.30).pdf), and the [Individual Participant and Clearing Member Agreement (Aug 6, 2026, v1.4)](https://www.polymarketexchange.com/files/legal/Polymarket%20-%20Individual%20Participant%20and%20Clearing%20Member%20Agreement%20(2026.08.06).pdf):

- **Exchange operator (DCM):** **QCX LLC d/b/a Polymarket US**, a Delaware LLC registered with and regulated by the CFTC as a Designated Contract Market (DCM). Under Rule 2.1 of the Rulebook: *"The equity interests of the Company are owned by QCL Quad Code USA Corp a Delaware c-corporation."* Under Rule 2.14, the exchange also contracts with the National Futures Association (NFA) under a Regulatory Services Agreement for surveillance and investigative functions.
- **Clearinghouse operator (DCO):** **QC Clearing LLC d/b/a Polymarket Clearing**, a CFTC-registered Derivatives Clearing Organization (DCO). Per [polymarketexchange.com/clearing/](https://www.polymarketexchange.com/clearing/):
  > "QC Clearing LLC d/b/a Polymarket Clearing is a registered Derivatives Clearing Organization subject to regulatory oversight by the CFTC. Polymarket Clearing clears only fully collateralized positions and does not employ a margin-setting methodology or maintain a financial resource package."
- **Acquisition background:** Per Polymarket's official press release on [PR Newswire (July 21, 2025)](https://www.prnewswire.com/news-releases/polymarket-acquires-cftc-licensed-exchange-and-clearinghouse-qcex-for-112-million-302509626.html):
  > "Polymarket, the world's largest prediction market, today announced that it has closed an acquisition of the holding company of a Commodity Futures Trading Commission-licensed derivatives exchange (QCX, LLC) and clearinghouse (QC Clearing LLC) (collectively 'QCEX') for $112 million."
- **CFTC swap-reporting framework (**UNVERIFIED** from primary `cftc.gov`):** According to a secondary Norton Rose Fulbright legal alert ([nortonrosefulbright.com](https://www.nortonrosefulbright.com/en/insights/publications/2026/05/cftc-issues-consolidated-no-action-relief-for-event-contract-reporting), May 2026), on May 13, 2026 CFTC staff issued **CFTC Letter No. 26-14**, consolidating 18 prior no-action letters into uniform relief from Part 43/45 swap data repository reporting for fully collateralized DCM/DCO event contracts, conditioned on CFTC Rule 16.02 reporting and prompt public trade publication.

### Launch timeline

- **Primary API evidence of initial markets:** On the public Polymarket US gateway (`https://gateway.polymarket.us/v1/markets?limit=5`, accessed 2026-12-02), the earliest market record (`id: "1"`, slug `aec-nfl-lac-ten-2025-11-02`) shows `startDate: "2025-10-29T22:00:01Z"` and `endDate: "2025-11-03T18:00:00Z"`.
- **CFTC Amended Order of Designation & rollout milestones — UNVERIFIED** (secondary sources only; `cftc.gov`, `theblock.co`, and `sbcamericas.com` returned HTTP 403):
  - Secondary reporting by [CryptoBriefing (Nov 25, 2025)](https://cryptobriefing.com/polymarket-secures-cftc-nod-us-market-qcx-llc-acquisition-2/) states Polymarket received an **amended order of designation** from the CFTC allowing it to operate as an intermediated exchange (onboarding brokerages/FCMs as well as direct users).
  - Secondary reporting by [DeFi Rate (Apr 8, 2026)](https://defirate.com/news/polymarket-us-posts-256m-march-launches-politics-built-to-scale/) states Polymarket US received its amended order on Nov 25, 2025, launched its app days later (initially sports-focused, gated by waitlist), and filed 16 CFTC contract certifications on March 31, 2026 to launch political and economic markets in early April 2026. The exact date any waitlist was lifted nationwide could not be verified from a fetched source (**UNVERIFIED**).

### Eligibility and onboarding

From the [Polymarket US Rulebook (Rule 3.1(c))](https://www.polymarketexchange.com/files/legal/Polymarket%20US%20Rulebook%20(2026.09.30).pdf), the [Individual Participant and Clearing Member Agreement (Section II)](https://www.polymarketexchange.com/files/legal/Polymarket%20-%20Individual%20Participant%20and%20Clearing%20Member%20Agreement%20(2026.08.06).pdf), and [docs.polymarket.us/learn/get-started/signup.md](https://docs.polymarket.us/learn/get-started/signup.md):

- Must be a natural person **at least 18 years of age** who has attained the age of majority in their state/country of residence.
- Must not be subject to statutory disqualification under CEA §§ 8a(2) or 8a(3).
- Must pass federal **KYC/AML verification**: date of birth, phone number, legal name, current residential address, and Social Security number (plus unexpired physical driver's license, state ID, or passport and selfie if requested).
- Must represent under Section II.8 of the Individual Participant Agreement:
  > "You are not domiciled, a resident of, or located in any jurisdiction in which access to, use of, or trading on the System is prohibited under Applicable Law or by PMUS policy."
  *(Section II.8 also bars OFAC-sanctioned jurisdictions, FATF black/grey-list jurisdictions, and countries banning retail binary options, and states PMUS may update covered jurisdictions without notice.)*
- **API eligibility / conformance:** Section I.19 of the Individual Participant Agreement imposes a notable API gate:
  > "You shall comply with all conformance tests and procedures required by Polymarket US when connecting to the System via API. You shall not access or use the System in a live production environment unless and until you have received written approval to do so from Polymarket US."
- **Market integrity exclusions:** Under [docs.polymarket.us/learn/trading/access-and-limits/trading-restrictions.md](https://docs.polymarket.us/learn/trading/access-and-limits/trading-restrictions.md), employees of sell-side and buy-side financial firms are generally permitted unless barred by their own firm's policies, while insider trading (breaching a duty of trust/confidence), trading on illegal tips, and trading by anyone holding authority/influence over the outcome are strictly prohibited.

### Markets listed

Per [docs.polymarket.us/learn/get-started/browse.md](https://docs.polymarket.us/learn/get-started/browse.md) and [what-is-polymarket-us.md](https://docs.polymarket.us/getting-started/what-is-polymarket-us.md):

> "Polymarket US offers markets on sports (NFL, NBA, NHL, MLB, MLS, college sports, tennis, golf, and more), politics, crypto, economics, weather, tech, and culture."

Live inspection of the public unauthenticated gateway (`https://gateway.polymarket.us/v1/search?query=Fed` and `https://gateway.polymarket.us/v1/events/slug/usfed-fomc-2026-12-09`, accessed 2026-12-02) confirms that Polymarket US actively lists **macro / Federal Reserve FOMC rate-decision markets** (e.g., event `usfed-fomc-2026-12-09`, *"Fed Decision in December"*, with contracts for 50+ bps hike, 25 bps hike, no change, 25 bps cut, and 50+ bps cut, plus year-end Fed Funds Rate and Fed governor markets), as well as gold/silver and WTI crude/natural gas price contracts (`market-resolution.md`).

### Fees

Per [docs.polymarket.us/fees.md](https://docs.polymarket.us/fees.md) (noted *"Effective exchange-wide from 09:45 PM ET, Wednesday, November 25, 2026"*, accessed 2026-12-02):

- **Formula (standard straight contracts):** `Fee = Θ × C × p × (1 − p)`, where `C` is contracts, `p` is execution price (`$0.01` to `$0.99`), and `Θ` is the fee coefficient.
- **Taker fee coefficients (`Θ`):**
  - **All API traders:** flat `Θ = 0.0695` regardless of volume (`$1.74` max per 100 contracts at `p = $0.50`).
  - **Promotional API taker rebate (Nov 21 – Dec 31, 2026):**
    > "Starting at 12:01 AM ET on Saturday, November 21, 2026, all taker trades placed through the Polymarket US API will be charged a standard taker fee coefficient of **0.0695** and receive a **70% rebate on those fees**. The program will run through December 31, 2026."
    *(Effective net API taker coefficient during promo = `0.02085`, or ~$0.52 per 100 contracts at `p = $0.50`, for straight trades.)*
  - **App / web traders (trailing 30-day taker dollar volume):** Tier 1 (`<$10k`): `0.11`; Tier 2 (`$10k–<$50k`): `0.10`; Tier 3 (`$50k–<$250k`): `0.09`; Tier 4 (`$250k+`): `0.0695`. New accounts receive `0.0695` for Days 1–7.
- **Maker fees / rebates:** Makers pay **0%** fee; maker rebates apply only at high maker volumes (Tier 1 `<$10M`: 0%; Tier 2 `$10M–$49.99M`: `-0.0035`; Tier 3 `$50M–$199.99M`: `-0.0070`; Tier 4 `$200M+`: `-0.0104`, up to ~15% of standard taker fee). Volume-based taker rebates (3%–30%) begin at `$250,000` trailing 30-day taker volume.

---

## Shared or separate liquidity

**Order books, liquidity, contracts, identifiers, clearing, and resolution rules are completely separate.** No positions or contracts are fungible between Polymarket US and International Polymarket.

| Dimension | Polymarket US (`polymarket.us`) | International Polymarket (`polymarket.com`) | Primary source evidence |
| :--- | :--- | :--- | :--- |
| **Legal entity & regulation** | QCX LLC (CFTC DCM) & QC Clearing LLC (CFTC DCO) | Adventure One QSS, Inc. (Panama law; not CFTC-regulated) | [polymarket.com/tos](https://polymarket.com/tos); [polymarketexchange.com](https://polymarketexchange.com/) |
| **Collateral & settlement** | USD fiat (fully collateralized at QC Clearing LLC) | Crypto collateral (`pUSD`/USDC) on Polygon blockchain, self-hosted wallets | [what-is-polymarket-us.md](https://docs.polymarket.us/getting-started/what-is-polymarket-us.md); [positions-tokens.md](https://docs.polymarket.com/concepts/positions-tokens.md) |
| **Contract / instrument model** | **Single instrument per outcome** (buy = YES; short = synthetic NO). *"There are no separate YES and NO tokens."* | Separate on-chain **YES and NO outcome tokens** (splittable/mergeable on Polygon) | [buying-yes-vs-selling-no.md](https://docs.polymarket.us/learn/trading/basics/buying-yes-vs-selling-no.md); [positions-tokens.md](https://docs.polymarket.com/concepts/positions-tokens.md) |
| **API & auth stack** | `api.polymarket.us` (auth, Ed25519 keys) & `gateway.polymarket.us` (public) | `clob.polymarket.com` & `gamma-api.polymarket.com` (wallet signer) | [docs.polymarket.us/api-reference/introduction.md](https://docs.polymarket.us/api-reference/introduction.md); [docs.polymarket.com](https://docs.polymarket.com/developers/CLOB/introduction.md) |
| **Market / token IDs** | Exchange numeric IDs + slugs (e.g., `id: "1003038"`, `slug: "rdc-usfed-fomc-2026-12-09-hike25"`, `MARKET_SIDE_TYPE_INSTRUMENT`) | Different numeric IDs + slugs + hex `conditionId` + 77-digit ERC-1155 `clobTokenIds` (e.g., `id: "3215008"`, `slug: "will-the-fed-increase-interest-rates-by-25-bps-after-the-december-2026-meeting-20260729232808636"`) | Live unauthenticated read on `gateway.polymarket.us` & `gamma-api.polymarket.com` (2026-12-02) |
| **Resolution rules & authority** | **Exchange-determined** from named official sources; Rule 10.4 grants QCX *"full discretion in reviewing markets. Determinations made by the Company are final."* | **UMA Optimistic Oracle** (permissionless proposals, $750 bond, 2-hour challenge period, UMA token-holder DVM vote) and Chainlink TWAP for up-down markets | [Polymarket US Rulebook Rule 10.4](https://www.polymarketexchange.com/files/legal/Polymarket%20US%20Rulebook%20(2026.09.30).pdf); [market-resolution.md](https://docs.polymarket.us/learn/markets/market-resolution.md); [polymarket.com/tos](https://polymarket.com/tos); [docs.polymarket.com/concepts/resolution.md](https://docs.polymarket.com/concepts/resolution.md) |
| **Order books & liquidity** | **Separate CLOB** (observed live on 2026-12-02 for Dec 2026 FOMC 25 bps hike: `$0.01` tick, best bid `$0.9400` × 6,867.64, best offer `$0.9500` × 59,566.28; No-Change bid `$0.0200` / offer `$0.0300`) | **Separate CLOB** (observed live on 2026-12-02 for Dec 2026 FOMC 25 bps hike: `$0.001` tick, best bid `$0.946` × 9,544.05; No-Change best bid `$0.011` × 415.69) | Live unauthenticated read on `gateway.polymarket.us/v1/markets/.../book` & `clob.polymarket.com/book` (2026-12-02) |

Two additional governance details underscore operational separation:
1. Under **Rule 3.2(a)** of the [Polymarket US Rulebook](https://www.polymarketexchange.com/files/legal/Polymarket%20US%20Rulebook%20(2026.09.30).pdf), even if an affiliate trades on Polymarket US, the exchange must maintain separate physical operations, non-preferential access, and controls barring affiliate access to exchange order flow, servers, or databases.
2. Polymarket US runs a scheduled weekly maintenance window every **Thursday 6:00–8:00 AM ET** (effective Sept 24, 2026) during which **all open orders are canceled** and API requests return HTTP 503 ([general-faqs.md](https://docs.polymarket.us/faqs/general-faqs.md))—a cross-venue execution hazard that does not apply to the 24/7 international CLOB.

---

## Kalshi terms that matter

KalshiEX LLC ("Kalshi") is a CFTC-regulated DCM ([help.kalshi.com/en/articles/13823765-how-is-kalshi-regulated](https://help.kalshi.com/en/articles/13823765-how-is-kalshi-regulated), Mar 19, 2026). Key provisions from the [Kalshi Member Agreement](https://kalshi-public-docs.s3.amazonaws.com/regulatory/agreement/kalshi_member_agreement.pdf) (Last-Modified Oct 1, 2026, titled `10.1.26`) and the [Kalshi Developer Agreement (v1.1)](https://kalshi-public-docs.s3.amazonaws.com/Kalshi-Developer-Agreement.pdf) (Last-Modified Nov 9, 2023) that directly bear on cross-venue and automated trading:

### Eligibility, identity, and lawful-access covenants (Member Agreement)

- **Age & KYC:** Individual members must be at least 18 and of the age of majority in their state of residence (Section VI; [help.kalshi.com/en/articles/13823778-signing-up-as-an-individual](https://help.kalshi.com/en/articles/13823778-signing-up-as-an-individual), Mar 10, 2026) and complete USA PATRIOT Act identity verification (Section XIX; [help.kalshi.com/en/articles/13823782-what-information-is-required-to-verify-my-kalshi-account](https://help.kalshi.com/en/articles/13823782-what-information-is-required-to-verify-my-kalshi-account)—no PO boxes or commercial addresses).
- **No third-party access:** Section V.E: *"You hereby agree that You will not allow any person not identified to Kalshi to access or use these Services."*
- **Ongoing representation on every order:** Under Section VI, **each time you enter an order**, you represent and warrant that:
  > "You are and will be in compliance with all material respects of the CEA, CFTC regulations and all other applicable laws, rules, regulations, judgments, orders and rulings of any governmental authority or self-regulatory organization, authority, agency, court or body, including the laws of any jurisdiction applicable to an order or transaction (collectively, 'Applicable Law')..."
  > "You are not domiciled in, organized in, or located in any jurisdiction in which trading Event Contracts on the Platform is prohibited under Applicable Law or by Kalshi policy."
  *(Section VI enumerates 54 restricted foreign jurisdictions and US-sanctioned territories; it does not list US states by name, relying instead on the general "Applicable Law or by Kalshi policy" clause and dynamic geofencing.)*
- **Cross-venue / regulatory data sharing:** Under Section VI (Acknowledgements M & N), you authorize other exchanges/regulators to share information about you with Kalshi, and authorize Kalshi to share information about you with regulators or other exchanges upon proper authority and need. Under Section V.C, you must respond to written information requests from Kalshi within **five Business Days**.
- **Unilateral amendment, suspension, and affiliate/MM disclosures:** Kalshi may amend the Member Agreement unilaterally upon notice (Acknowledgement E), suspend or terminate access at its sole discretion for noncompliance (Acknowledgement S), and discloses that affiliate **Kalshi Trading LLC** trades on the exchange (Acknowledgement C) and that designated **market makers** may receive fee rebates, higher throughput, and cancel-on-disconnect protections unavailable to regular members (Acknowledgement T).
- **Funding lock-in:** ACH deposits may only be withdrawn back to the originating bank account within **90 days** of funding (Acknowledgement J), which affects cross-venue capital rebalancing.
- **No prohibition on cross-venue hedging per se in the Member Agreement:** Nothing in the fetched Member Agreement prohibits holding offsetting positions on another lawful CFTC-regulated venue. However, the **Kalshi Rulebook** (which governs in any conflict under Section V.B) could not be fetched directly (`kalshi.com/regulatory` returned HTTP 429), so any Rulebook-specific position limits, market-integrity rules, or cross-market provisions remain **UNVERIFIED**.

### Automated / API trading restrictions (Developer Agreement v1.1 & API Docs)

From [Kalshi-Developer-Agreement.pdf](https://kalshi-public-docs.s3.amazonaws.com/Kalshi-Developer-Agreement.pdf):

- **Strict own-trading-only scope (Section 3):**
  > "Use of Kalshi APIs is expressly limited to facilitating a members own trading on the Exchange; all other usages are disallowed and may result in account suspension."
- **Data caching / sharing restriction (Section 3.1):**
  > "Collecting, caching, aggregating, or storing data or content accessed via the API except for purposes of facilitating your own trading on Kalshi. You may not share such data or content with third parties in any manner without prior written authorization from Kalshi."
  *(Critically, storing Kalshi order-book snapshots to run a **personal** cross-venue trading strategy on Kalshi falls within facilitating your own trading, but redistributing, publishing, or using Kalshi API data for a third-party service—or purely to trade elsewhere without trading on Kalshi—violates Section 3/3.1.)*
- **No benchmarking / competitive monitoring (Section 3.5):** Prohibits *"Accessing the API for purposes of monitoring the availability, performance, or functionality of any of Kalshi's services or for any other benchmarking or competitive purposes."*
- **Market integrity & legality (Section 3.3):** Prohibits *"Using the API to undermine the integrity of the markets, e.g. spoofing or wash sales, or to facilitate any other violation of Kalshi's Rules or other illegal activity."* (Note: running an automated cross-venue bot whose second leg is an unlawful off-exchange trade on international Polymarket risks tripping both Section 3.3 and Member Agreement Section VI.)
- **Audit rights, retries, and liability cap (Sections 4.3, 4.4, 9.2):** Requires exponential backoff on rate-limit errors, responsiveness to Kalshi inquiries, grants Kalshi an explicit **right to inspect and audit** your API records/activity upon notice, and caps Kalshi's aggregate liability under the Developer Agreement at **$50.00 USD**.
- **Rate limits:** Per [docs.kalshi.com/getting_started/rate_limits.md](https://docs.kalshi.com/getting_started/rate_limits.md), authenticated API access uses separate Read and Write token buckets (default 10 tokens/request), shared across REST and FIX.

---

## State-level restrictions found

**State applicability has NOT been determined because the trader's US state is unknown.** Neither Kalshi's Member Agreement nor Polymarket US's Rulebook or Individual Participant Agreement publishes a static list of restricted US states; instead, restrictions are enforced dynamically via geofencing and emergency filings amid active federal-versus-state litigation over whether the CEA preempts state gambling laws.

### Primary-verified state restrictions and court orders

1. **Nevada — Kalshi AND Polymarket enjoined (Primary: NGCB timeline & 9th Circuit opinion):**
   - Per the Nevada Gaming Control Board's official timeline ([gaming.nv.gov](https://www.gaming.nv.gov/about-us/press-releases-public-statements/timeline-of-nevada-gaming-control-board-ngcb-actions-against-prediction-markets/), Last updated 11/09/2026):
     - **Kalshi:** NGCB sent a cease-and-desist letter on Mar 4, 2025; federal district court dissolved Kalshi's preliminary injunction on Nov 25, 2025; Nevada state court enjoined Kalshi from offering prohibited event contracts on Apr 3, 2026 and on **July 24, 2026** ordered Kalshi *"to implement geofencing technology to prevent users in Nevada from purchasing prohibited event contracts by Aug. 12, 2026."* On **Aug 28, 2026**, the U.S. Court of Appeals for the Ninth Circuit affirmed (*KalshiEX, LLC v. Assad*, No. 25-7516, [cdn.ca9.uscourts.gov/.../25-7516.pdf](https://cdn.ca9.uscourts.gov/datastore/opinions/2026/08/28/25-7516.pdf)), holding that *"the CEA likely does not preempt Nevada's gaming regulations as applied to Kalshi's sports event contracts"* because sports event contracts are sports bets rather than CEA "swaps." Rehearing en banc was denied **Nov 4, 2026**.
     - **Polymarket:** NGCB filed a state-court enforcement action on Jan 16, 2026; Nevada state court issued a TRO on Jan 29, 2026 and a preliminary injunction on **May 29, 2026** *"barring Polymarket from offering prohibited event contracts"* in Nevada.
2. **Washington — Kalshi enjoined across broad contract categories (Primary: Washington AG release):**
   - Per the Washington Attorney General's Office ([atg.wa.gov](https://www.atg.wa.gov/news/news-releases/judge-orders-kalshi-cease-numerous-washington-operations), Aug 13, 2026), a King County Superior Court judge issued a final preliminary-injunction order requiring Kalshi to stop offering, accepting, or facilitating wagers on **"sports, elections, politics, entertainment, culture, tech and science, or mentions"** in Washington, with IP/residency geofencing required by Aug 19, 2026 and multi-source geofencing by Sept 2, 2026. *(Note: the release explicitly observes this "does not include all the wagers offered on Kalshi," leaving pure macroeconomic/financial contracts potentially distinct—confirm with counsel/Kalshi.)*
3. **Utah — Kalshi blocked statewide; Polymarket US restricted (Primary for Kalshi; Secondary / UNVERIFIED for Polymarket US):**
   - Per the Office of the Utah Attorney General ([attorneygeneral.utah.gov](https://attorneygeneral.utah.gov/utah-dismiss-kalshi-criminal-case/), Nov 24, 2026), Utah filed **14 criminal charges** against Kalshi on Oct 28, 2026; Kalshi agreed to geofence Utah and monitor Utah IP addresses, prompting the AG to move to dismiss without prejudice while warning *"if it returns, so will the charges."* The AG added: *"Including Kalshi, seven companies have agreed to stop operating in Utah."*
   - **UNVERIFIED (secondary only):** Local news outlet [KSL.com (Dec 1, 2026)](https://www.ksl.com/article/51649194/polymarket-places-restrictions-on-utah-users-just-days-after-kalshi-does-the-same) reports that Polymarket US barred Utah users from sports, politics, entertainment, and culture markets, quoting a Polymarket US emergency filing to federal regulators citing cease-and-desist letters from Utah's Criminal Deputy AG under Utah Code § 76-9-1404 and Utah Const. art. VI, § 27.

### Additional contested states (Secondary-only — UNVERIFIED)

- **Arizona, Connecticut, and Illinois — UNVERIFIED (secondary only):** Per [PBS NewsHour / AP (Apr 3, 2026)](https://www.pbs.org/newshour/politics/federal-government-sues-three-states-for-trying-to-regulate-prediction-markets), all three states sent cease-and-desist orders to prediction market operators including Kalshi and Polymarket, Arizona filed criminal charges against Kalshi for allegedly violating state gambling and election-betting laws, and the federal government (DOJ/CFTC) sued Connecticut, Arizona, and Illinois to assert exclusive CFTC jurisdiction.
- **Other states (e.g., Maryland, Massachusetts, Michigan, Montana, Ohio, Tennessee):** Search summaries referenced litigation or product restrictions in several of these states, but primary state orders or venue restriction lists were not fetched for them during this review; availability in all states beyond the verified cases above is **UNVERIFIED**.
- **Scope nuance for FOMC / macroeconomic contracts:** Notably, the 9th Circuit's *Assad* holding turned on sports contracts failing the CEA "swap" definition (*"associated with a potential financial, economic, or commercial consequence"*), whereas FOMC rate-decision contracts squarely involve macroeconomic consequences. Even so, blanket state geofences (such as Utah's criminal enforcement posture) can block an entire account regardless of contract category.

---

## Implications for the Kalshi/Polymarket arbitrage research

1. **The international Polymarket leg of the measured gaps is NOT reachable by a US-based individual.** Every historical or live spread measured between Kalshi and `clob.polymarket.com` assumes execution on a venue that explicitly bars US residents, US citizens, and US-located persons under its Terms of Use (with no exceptions and an explicit VPN ban), rejects US-IP API orders as close-only, and operates outside CFTC DCM registration in conflict with the CEA's retail swap rules. Attempting to reach that leg via VPN or offshore nominee violates Polymarket's Terms (risking close-only freeze), exposes the trader to CEA/regulatory risk, and potentially breaches Kalshi's own Member Agreement (Section VI Applicable Law covenant) and Developer Agreement (Section 3.3).
2. **Only Polymarket US (`polymarket.us` / `api.polymarket.us`) is federally reachable—subject to state eligibility.** Polymarket US *does* list macroeconomic FOMC rate-decision markets (verified live on 2026-12-02 for the Dec 8–9, 2026 FOMC meeting), so Kalshi vs. Polymarket US is a potentially real cross-venue pair at the federal level.
3. **Measured international-CLOB gaps say NOTHING reliable about what is executable on Polymarket US.** Because Polymarket US runs a completely separate order book, clearinghouse, and participant pool:
   - **Different prices, depth, and tick sizes:** Live reads on 2026-12-02 showed the exact same Dec 2026 FOMC 25 bps hike contract trading at `$0.9400 / $0.9500` (`$0.01` tick) on Polymarket US vs. `$0.946` best bid (`$0.001` tick) on international `clob.polymarket.com` (and No-Change bid `$0.0200` on US vs. `$0.011` on international). Any spread measured against `clob.polymarket.com` must be discarded and re-measured directly against `gateway.polymarket.us` / `api.polymarket.us`.
   - **Different fee drag:** International Polymarket's fee model does not apply to Polymarket US. On Polymarket US, API takers pay `0.0695 × C × p × (1 − p)` (with a temporary 70% rebate through Dec 31, 2026, after which full `0.0695` applies unless extended), plus Kalshi's own taker/maker fees on the other leg.
   - **Different basis / resolution risk:** Polymarket US resolves via QCX LLC's exchange determination (Rule 10.4) rather than international Polymarket's UMA Optimistic Oracle—which actually *reduces* UMA-governance divergence risk versus Kalshi, but still requires line-by-line comparison of Kalshi's exact settlement source/edge-case rules against Polymarket US's contract specifications (e.g., upper bound vs. range, emergency inter-meeting moves, or delayed releases).
   - **Different operational hazards:** Polymarket US requires written approval and conformance testing before live API use (Individual Participant Agreement § I.19), cancels all open orders every Thursday 6:00–8:00 AM ET during maintenance, and both venues impose KYC/geofencing and ACH withdrawal/rebalancing friction (e.g., Kalshi's 90-day return-to-originating-account ACH rule).

---

## Open questions the trader should put to a lawyer or to the venues

1. **State legality (for a lawyer & both venues):** Given the trader's specific US state of residence and physical trading location, are (a) Kalshi and (b) Polymarket US currently accepting accounts and permitting **macroeconomic/FOMC** event contracts (as distinct from sports/politics/mentions) without state gaming-law risk?
2. **Polymarket US live API approval (for Polymarket US):** Under Section I.19 of the Individual Participant Agreement (*"You shall not access or use the System in a live production environment unless and until you have received written approval to do so from Polymarket US"*), what conformance tests and approval process apply to an individual retail API trader?
3. **Polymarket US post-2026 fee schedule (for Polymarket US):** Will the 70% API taker rebate running through December 31, 2026 be extended, or should arbitrage models assume the full `Θ = 0.0695` API taker coefficient from January 1, 2027 onward?
4. **Kalshi Rulebook verification (for Kalshi / lawyer):** Because `kalshi.com/regulatory` and the Kalshi Rulebook could not be fetched directly, obtain the current **KalshiEX Rulebook** and **Kalshi Klear Rulebook** to verify position limits, wash-trade/cross-venue conduct rules, API/automated trading rules, and outcome-review / cancellation rules for FOMC contracts.
5. **Kalshi Developer Agreement data-use boundary (for lawyer / Kalshi):** Confirm that logging and storing Kalshi order-book/trade data alongside Polymarket US data strictly to execute one's own automated trades on Kalshi complies with Developer Agreement Sections 3, 3.1, and 3.5 (and does not trigger "benchmarking" or unauthorized caching objections).
6. **Contract-rule equivalence (for trader / lawyer):** Before trading any specific Kalshi vs. Polymarket US pair (e.g., FOMC rate decision), compare the exact CFTC product certifications and settlement language on both exchanges—including inter-meeting rate changes, postponed meetings, and each exchange's discretionary review authority (Polymarket US Rule 10.4 vs. Kalshi's equivalent).
7. **Tax and accounting treatment (for tax counsel / CPA):** Both Polymarket US (Participant Agreement § I.23 notes IRS Form 1099-B) and Kalshi are US-regulated exchanges; confirm how offsetting event-contract gains/losses across two DCMs are reported (e.g., Section 1256 vs. ordinary/capital treatment, straddle rules) and whether non-fungible cross-venue hedges create adverse tax timing.

---

## Sources

| URL | Document title | Publisher | Last-updated date shown on page | Date accessed | Primary or secondary |
| :--- | :--- | :--- | :--- | :--- | :--- |
| https://polymarket.com/tos | Terms of Use \| Polymarket | Adventure One QSS, Inc. (Polymarket) | Effective as of August 11, 2026 | 2026-12-02 | Primary |
| https://docs.polymarket.com/api-reference/geoblock | Geographic Restrictions - Polymarket Documentation | Polymarket | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.com/concepts/positions-tokens.md | Positions & Tokens | Polymarket | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.com/concepts/resolution.md | Resolution | Polymarket | Not shown | 2026-12-02 | Primary |
| https://www.polymarketexchange.com/ | Polymarket US - CFTC Regulated Designated Contract Market (DCM) | QCX LLC d/b/a Polymarket US | Not shown (© 2026) | 2026-12-02 | Primary |
| https://www.polymarketexchange.com/regulatory.html | Regulatory Information - Polymarket US | QCX LLC d/b/a Polymarket US | Not shown | 2026-12-02 | Primary |
| https://www.polymarketexchange.com/clearing/ | Polymarket Clearing - CFTC Regulated DCO | QC Clearing LLC d/b/a Polymarket Clearing | Not shown (© 2026) | 2026-12-02 | Primary |
| https://www.polymarketexchange.com/market-integrity.html | Market Integrity - Polymarket US | QCX LLC d/b/a Polymarket US | Not shown | 2026-12-02 | Primary |
| https://www.polymarketexchange.com/files/legal/Polymarket%20US%20Rulebook%20(2026.09.30).pdf | Polymarket US Rulebook | QCX LLC d/b/a Polymarket US | September 30, 2026 | 2026-12-02 | Primary |
| https://www.polymarketexchange.com/files/legal/Polymarket%20-%20Individual%20Participant%20and%20Clearing%20Member%20Agreement%20(2026.08.06).pdf | Individual Participant and Clearing Member Agreement (v1.4) | QCX LLC & QC Clearing LLC | Last updated: August 6, 2026 | 2026-12-02 | Primary |
| https://docs.polymarket.us/getting-started/what-is-polymarket-us.md | What is Polymarket US? | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.us/fees.md | Fee Schedule | Polymarket US | Effective Nov 25, 2026 (API promo Nov 21–Dec 31, 2026) | 2026-12-02 | Primary |
| https://docs.polymarket.us/learn/get-started/signup.md | Create an Account | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.us/learn/get-started/browse.md | Browse Markets | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.us/learn/trading/access-and-limits/trading-restrictions.md | Trading Restrictions | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.us/learn/trading/basics/buying-yes-vs-selling-no.md | Market Structure (Single Instrument) | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.us/learn/markets/market-resolution.md | Market Resolution | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.us/learn/markets/contract-settlement.md | Market Settlement | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://docs.polymarket.us/faqs/general-faqs.md | General FAQs | Polymarket US | Not shown (notes Sept 24, 2026 maintenance change) | 2026-12-02 | Primary |
| https://docs.polymarket.us/api-reference/introduction.md | Introduction - Polymarket US API | Polymarket US | Not shown | 2026-12-02 | Primary |
| https://gateway.polymarket.us/v1/events/slug/usfed-fomc-2026-12-09 | Live Public Market Metadata & Order Book (`gateway.polymarket.us`) | Polymarket US | Live API response (`updatedAt: 2026-12-02`) | 2026-12-02 | Primary |
| https://gamma-api.polymarket.com/events?slug=fed-decision-in-december-20260729232808632 | Live Public Market Metadata & CLOB Book (`gamma-api.polymarket.com` / `clob.polymarket.com`) | Polymarket (International) | Live API response | 2026-12-02 | Primary |
| https://www.prnewswire.com/news-releases/polymarket-acquires-cftc-licensed-exchange-and-clearinghouse-qcex-for-112-million-302509626.html | Polymarket Acquires CFTC-Licensed Exchange and Clearinghouse QCEX for $112 Million | Polymarket (via PR Newswire) | July 21, 2025 | 2026-12-02 | Primary (company press release) |
| https://kalshi-public-docs.s3.amazonaws.com/regulatory/agreement/kalshi_member_agreement.pdf | Kalshi Member Agreement | KalshiEX LLC | Not printed on page (PDF title `10.1.26`; HTTP `Last-Modified: 2026-10-01`) | 2026-12-02 | Primary |
| https://kalshi-public-docs.s3.amazonaws.com/Kalshi-Developer-Agreement.pdf | Kalshi Developer Agreement (v1.1) | KalshiEX LLC | Not printed on page (HTTP `Last-Modified: 2023-11-09`) | 2026-12-02 | Primary |
| https://kalshi-public-docs.s3.amazonaws.com/regulatory/notices/Kalshi%20Exchange%20Notice%20(Updated%20Member%20Agreement)%20(4%20November%202025).pdf | Kalshi Exchange Notice (Updated Member Agreement) | KalshiEX LLC | November 4, 2025 | 2026-12-02 | Primary |
| https://kalshi-public-docs.s3.amazonaws.com/regulatory/notices/Kalshi%20Klear%20Notice%20(Updated%20Member%20Agreement)%20(22%20June%202026).pdf | Kalshi Clearinghouse Notice (Updated Member Agreement) | Kalshi Klear LLC | June 22, 2026 | 2026-12-02 | Primary |
| https://help.kalshi.com/en/articles/13823778-signing-up-as-an-individual | Signing Up as an Individual | Kalshi Help Center | March 10, 2026 | 2026-12-02 | Primary |
| https://help.kalshi.com/en/articles/13823765-how-is-kalshi-regulated | How is Kalshi regulated? | Kalshi Help Center | March 19, 2026 | 2026-12-02 | Primary |
| https://help.kalshi.com/en/articles/13823782-what-information-is-required-to-verify-my-kalshi-account | What information is required to verify my Kalshi account? | Kalshi Help Center | Not shown | 2026-12-02 | Primary |
| https://help.kalshi.com/en/articles/13823854-kalshi-api | Kalshi API | Kalshi Help Center | Not shown | 2026-12-02 | Primary |
| https://docs.kalshi.com/getting_started/rate_limits.md | Rate Limits and Tiers | Kalshi API Docs | Not shown | 2026-12-02 | Primary |
| https://cdn.ca9.uscourts.gov/datastore/opinions/2026/08/28/25-7516.pdf | *KalshiEX, LLC v. Assad*, No. 25-7516 (Opinion) | U.S. Court of Appeals for the Ninth Circuit | Filed August 28, 2026 | 2026-12-02 | Primary |
| https://www.gaming.nv.gov/about-us/press-releases-public-statements/timeline-of-nevada-gaming-control-board-ngcb-actions-against-prediction-markets/ | Timeline of Nevada Gaming Control Board (NGCB) Actions Against Prediction Markets | Nevada Gaming Control Board | Last updated 11/09/2026 | 2026-12-02 | Primary |
| https://www.atg.wa.gov/news/news-releases/judge-orders-kalshi-cease-numerous-washington-operations | Judge orders Kalshi cease numerous Washington operations | Washington State Office of the Attorney General | August 13, 2026 | 2026-12-02 | Primary |
| https://attorneygeneral.utah.gov/utah-dismiss-kalshi-criminal-case/ | Utah moves to dismiss Kalshi criminal case after company blocks Utah users | Office of the Utah Attorney General | November 24, 2026 | 2026-12-02 | Primary |
| https://www.proskauer.com/blog/cftc-issues-cease-and-desist-order-to-binary-options-operator-using-smart-contracts | CFTC Issues Cease and Desist Order to Binary Options Operator Using Smart Contracts | Proskauer Rose LLP | Not shown | 2026-12-02 | Secondary |
| https://www.nortonrosefulbright.com/en/insights/publications/2026/05/cftc-issues-consolidated-no-action-relief-for-event-contract-reporting | CFTC issues consolidated no-action relief for event contract reporting | Norton Rose Fulbright | May 2026 | 2026-12-02 | Secondary |
| https://cryptobriefing.com/polymarket-secures-cftc-nod-us-market-qcx-llc-acquisition-2/ | Polymarket gains CFTC approval to launch regulated US prediction markets | CryptoBriefing | November 25, 2025 | 2026-12-02 | Secondary |
| https://defirate.com/news/polymarket-us-posts-256m-march-launches-politics-built-to-scale/ | Polymarket US Posts $256M March, Launches Politics and Is Built to Scale | DeFi Rate | April 8, 2026 | 2026-12-02 | Secondary |
| https://www.pbs.org/newshour/politics/federal-government-sues-three-states-for-trying-to-regulate-prediction-markets | Federal government sues three states for trying to regulate prediction markets | PBS NewsHour / Associated Press | April 3, 2026 | 2026-12-02 | Secondary |
| https://www.ksl.com/article/51649194/polymarket-places-restrictions-on-utah-users-just-days-after-kalshi-does-the-same | Polymarket places restrictions on Utah users just days after Kalshi does the same | KSL.com | December 1, 2026 | 2026-12-02 | Secondary |
