import fs from "node:fs";
import path from "node:path";

const DATA_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini";
const LOG_PATH = path.join(DATA_DIR, "fetch-log.jsonl");
const OUT_JSON = path.join(DATA_DIR, "computed-table.json");
const OUT_MD = path.join(DATA_DIR, "computed-table.md");

const BENCHMARK_CASH_APY = 0.039; // 3.9% project benchmark ($390/yr per $10,000)
const BENCHMARK_PER_10K = 10000 * BENCHMARK_CASH_APY; // $390.00
const HEDGE_COST_RATE_ON_PAYOUT = 0.004; // 0.4% of $1.00 payout (one measurement: novig-kalshi-pilot.md $1.001-$1.004)
const REF_PRICE = 0.50; // standard liquid binary mid-price

interface FetchLogEntry {
  venue: string;
  label: string;
  url: string;
  finalUrl: string | null;
  fetchedAtUtc: string;
  status: number | null;
  blocked: boolean;
  blockedReason: string | null;
}

type VenueFeeKey =
  | "kalshi"
  | "polymarket_us_d1_7"
  | "polymarket_us_app"
  | "gemini_predictions"
  | "og_cdna"
  | "novig_pregame"
  | "novig_live"
  | "fanatics_markets"
  | "prophetx_maker"
  | "forecastex"
  | "brokerage_zero_trade";

function takerFeePerContract(venue: VenueFeeKey, p: number): number {
  switch (venue) {
    case "kalshi":
      return 0.07 * p * (1 - p);
    case "polymarket_us_d1_7":
      return 0.0695 * p * (1 - p);
    case "polymarket_us_app":
      return 0.11 * p * (1 - p);
    case "gemini_predictions":
      return 0.07 * p * (1 - p);
    case "og_cdna":
      return 0.07 * p * (1 - p);
    case "novig_pregame":
      return 0.03 * p * (1 - p);
    case "novig_live":
      return 0.06 * p * (1 - p);
    case "fanatics_markets":
      if (p >= 0.20 && p <= 0.80) return 0.02;
      if (Math.abs(p - 0.90) < 1e-9 || Math.abs(p - 0.10) < 1e-9) return 0.016;
      return 0.02;
    case "prophetx_maker":
      return 0.00433 * p; // derived from docs.prophetx.co/docs/fees.md example ($0.13 fee on $30 maker order = 0.433% of stake; exact retail schedule blocked HTTP 403)
    case "forecastex":
      return 0.01;
    case "brokerage_zero_trade":
      return 0.0;
  }
}

function assumedSpread(venue: VenueFeeKey): { spread: number; reason: string } {
  switch (venue) {
    case "kalshi":
      return { spread: 0.01, reason: "1c spread (prompt-specified; observed on liquid sports/macro)" };
    case "polymarket_us_d1_7":
    case "polymarket_us_app":
      return { spread: 0.01, reason: "1c tick/spread (observed on FOMC/sports in access.md)" };
    case "gemini_predictions":
      return { spread: 0.01, reason: "1c spread on sports BBO (measured in venues-gemini.md; non-sports median 9c)" };
    case "og_cdna":
      return { spread: 0.01, reason: "1c tick/spread assumed (CDNA binary order book)" };
    case "novig_pregame":
    case "novig_live":
      return { spread: 0.005, reason: "0.5c spread (measured on 7/8 pre-game books in markets-beyond-gemini.md)" };
    case "fanatics_markets":
      return { spread: 0.01, reason: "1c spread assumed (routes to CDNA)" };
    case "prophetx_maker":
      return { spread: 0.01, reason: "1c spread assumed for RT comparison (exact retail fee table blocked HTTP 403; 0.433% maker fee from API docs example)" };
    case "forecastex":
      return { spread: 0.01, reason: "1c spread assumed (buy-only Yes/No matching engine)" };
    case "brokerage_zero_trade":
      return { spread: 0.0, reason: "no trading volume required" };
  }
}

type OfferCategory =
  | "ONE-TIME_NEW_ACCOUNT"
  | "ONE-TIME_REFERRER_1FRIEND"
  | "ONE-TIME_ALT_OR_OFFSET"
  | "RECURRING_YIELD_OR_MONTHLY"
  | "RECURRING_FEE_REBATE";

interface RawOffer {
  id: string;
  venue: string;
  offerName: string;
  offerType: string;
  cadence: "ONE-TIME" | "RECURRING";
  category: OfferCategory;
  countInHeadlineTotal: boolean;
  exclusionNote?: string;
  faceAmountUsd: number; // for RECURRING_YIELD_OR_MONTHLY, gross annual dollars on $10,000
  annualFeeUsd?: number; // e.g., $60 Robinhood Gold, $40 Webull Premium
  haircutPct: number; // 0 to 100
  haircutReason: string;
  feeKey: VenueFeeKey;
  evalPrice?: number; // default 0.50
  qualifyingVolUsd: number; // cash trading volume required to earn
  playthroughVolUsd: number; // credit trading volume required to convert to withdrawable cash
  capitalTiedUpUsd: number;
  daysTiedUp: number;
  requirementSummary: string;
  payoutType: string;
  expiryDate: string;
  eligibilityLimits: string;
  forbidsHedgingOrAbuse: boolean;
  antiAbuseQuote: string; // under 15 words verbatim quote or "not stated"
  clauseUrl: string;
  primaryUrl: string;
  notes?: string;
}

interface ComputedOffer extends RawOffer {
  fetchedAtUtc: string;
  clauseFetchedAtUtc: string;
  effectivePrice: number;
  roundTripRateOnOutlay: number;
  spreadAssumed: number;
  spreadReason: string;
  grossAdjustedUsd: number;
  costToUnlockRtUsd: number;
  costToUnlockHedgedUsd: number | null; // null if terms forbid hedging/abuse or N/A
  netValueRtUsd: number;
  netValueHedgedUsd: number | null;
  capitalTiedUpHedgedUsd: number | null;
  pctOfCapitalRt: number | null;
  annualizedPctRt: number | null;
  spreadVsBenchmarkPct: number | null; // vs 3.9%
  dollarsPerYearPer10k: number | null; // for RECURRING
  netPerHour1HrUsd: number; // assuming 1 hr for that venue/offer
}

function loadFetchMap(): Map<string, FetchLogEntry> {
  const map = new Map<string, FetchLogEntry>();
  const lines = fs.readFileSync(LOG_PATH, "utf8").trim().split("\n").filter(Boolean);
  for (const line of lines) {
    const rec = JSON.parse(line) as FetchLogEntry;
    if (rec.status === 200 && !rec.blocked) {
      map.set(rec.url, rec);
      if (rec.finalUrl) map.set(rec.finalUrl, rec);
    }
  }
  return map;
}

const RAW_OFFERS: RawOffer[] = [
  // ================= ONE-TIME: SINGLE NEW ACCOUNT (BEST NON-OVERLAPPING PER VENUE) =================
  {
    id: "webull-acats-match-10k",
    venue: "Webull (Event Contracts / Brokerage)",
    offerName: "2% ACATS Transfer Match (sized at $10,000 transfer; cap $5,000 at $250k)",
    offerType: "Deposit / transfer match",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 200.0, // 2% of $10,000 benchmark transfer (min $2k = $40; max $250k = $5,000)
    haircutPct: 0,
    haircutReason: "Paid in withdrawable cash (36 monthly installments); sized at $10,000 reference transfer",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 1095, // 36 monthly installments (retention required)
    requirementSummary: "Enroll & ACATS-transfer >= $2,000 ($10k shown; $250k max) into Individual Cash/Margin brokerage; retain 36 months",
    payoutType: "Withdrawable cash in 36 monthly installments starting 35 days after 2026-12-31",
    expiryDate: "2026-12-31",
    eligibilityLimits: "US brokerage accounts (Individual Cash/Margin); brokerage asset transfer, not direct FCM cash",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated (no trading required; retention rules apply)",
    clauseUrl: "https://www.webull.com/offers-promotions/match_promotion",
    primaryUrl: "https://www.webull.com/offers-promotions/match_promotion",
    notes: "Brokerage-level transfer match; 2% over 3 years = +0.67%/yr incremental on transferred assets (stacks with asset returns).",
  },
  {
    id: "tastytrade-referee-100",
    venue: "tastytrade (Coinbase Derivatives / Event Contracts FCM)",
    offerName: "Refer-a-Friend Welcome Bonus (Referee Side)",
    offerType: "Referral bonus (referee)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 100.0,
    haircutPct: 0,
    haircutReason: "Credited as USD cash; withdrawable after 6-month funding maintenance period",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 1000,
    daysTiedUp: 180,
    requirementSummary: "New US non-IRA account via referral link; deposit >= $1,000 within 60 days; maintain $1,000 for 6 months (0 trades required)",
    payoutType: "Cash bonus deposited within 45 days; withdrawable after 6 months",
    expiryDate: "not stated (Rules revised 2026-11-17)",
    eligibilityLimits: "New US customers 18+, non-IRA, one per person; cannot combine with other offers",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "disqualify Referrers/Referrals... if tastytrade believes a Referrer or Referral violated these Rules",
    clauseUrl: "https://tastytrade.com/referral/",
    primaryUrl: "https://tastytrade.com/referral/",
    notes: "No trading volume required, so hedging is not implicated; yields 10.0% in 180 days (20.3% ann.) on $1,000.",
  },
  {
    id: "fanatics-offer1-100",
    venue: "Fanatics Markets (CDNA FCM)",
    offerName: "Offer 1: 10-Day Daily Trade Match (up to $100 FanCash)",
    offerType: "Sign-up / trading-streak match",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 100.0,
    haircutPct: 25,
    haircutReason: "25% haircut on non-withdrawable FanCash loyalty credit (expires 7 days; usable on Fanatics Markets/merchandise)",
    feeKey: "fanatics_markets",
    qualifyingVolUsd: 100, // $10/day x 10 days
    playthroughVolUsd: 0, // haircut reflects non-cash credit conversion
    capitalTiedUpUsd: 100,
    daysTiedUp: 10,
    requirementSummary: "New user KYC by 2026-12-13; elect Offer 1; cash trade >= $10/day for 10 consecutive 24h days at price <= $0.90",
    payoutType: "Non-withdrawable FanCash credit (up to $10/day x 10); expires 7 days from issuance",
    expiryDate: "2026-12-13 (11:59 PM ET)",
    eligibilityLimits: "21+, new users in 21 states + 4 territories (AL,AK,CA,DE,FL,GA,HI,ID,ME,MN,MS,NE,NH,NM,ND,OK,OR,RI,SC,SD,TX+PR/VI/GU/AS); 1 offer max",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "withhold or reverse any Reward, if the person tampers with or abuses the Promotion",
    clauseUrl: "https://fanaticsmarkets.com/legal/tradeandget",
    primaryUrl: "https://fanaticsmarkets.com/legal/suo",
    notes: "Mutually exclusive with Offer 2 ($500 on $10k). At p=$0.90 cap, RT cost drops from $10.00 to $4.67.",
  },
  {
    id: "novig-nmdp-50",
    venue: "Novig (Ludlow Exchange LLC)",
    offerName: "New Member Deposit Program ($50 Trade Credits)",
    offerType: "Deposit match / sign-up bonus",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 50.0,
    haircutPct: 0,
    haircutReason: "Section 7: functions as buying power collateralizing contract like deposited funds; proceeds withdrawable with 0x extra playthrough (1x trade cost deducted)",
    feeKey: "novig_pregame",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 50, // five $10 take orders at p <= $0.60
    capitalTiedUpUsd: 10,
    daysTiedUp: 7, // 5 daily drops + 48h expiry
    requirementSummary: "New verified member (21+, never traded); deposit >= $10; deploy five $10 Trade Credits on take orders priced $0.01-$0.60 within 48h each",
    payoutType: "Five $10 non-withdrawable Trade Credits (Day 1 + 4 days at 6pm ET); proceeds settle as withdrawable cash (0x further playthrough)",
    expiryDate: "2027-10-01",
    eligibilityLimits: "21+, 1 per SSN, 47 states + DC (excl. AZ, MI, NV); no programmatic/automated deployment of Trade Credits",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "obtained or used it through fraud, abuse, or otherwise in breach of these Terms",
    clauseUrl: "https://support.novig.com/en/articles/16116457-new-member-deposit-program-terms-conditions",
    primaryUrl: "https://support.novig.com/en/articles/16116457-new-member-deposit-program-terms-conditions",
    notes: "If settlement returned profit-only (SNR), 50% haircut would reduce net to ~$23.00. Cross-venue hedging not explicitly named, but broad anti-abuse clause applies.",
  },
  {
    id: "gemini-referee-50",
    venue: "Gemini Predictions / Exchange",
    offerName: "Referral Program — Recruit Tier (Referee Side)",
    offerType: "Referral bonus (referee)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 50.0,
    haircutPct: 0,
    haircutReason: "Paid in withdrawable crypto of user's choice 32 days after sign-up (face value $50)",
    feeKey: "gemini_predictions",
    qualifyingVolUsd: 100,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 100,
    daysTiedUp: 32,
    requirementSummary: "New US Gemini user via referral link; KYC + trade >= $100 in revenue-generating trades (incl. derivatives/ActiveTrader) within 30 days",
    payoutType: "Withdrawable crypto ($50 USD value), credited 32 days after sign-up",
    expiryDate: "not stated (active since 2025-11-24)",
    eligibilityLimits: "New individual US accounts only (no joint/institutional); 1 per person",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "fraudulent, abusive, or manipulative behavior... self-referrals, duplicate accounts, coordinated trading schemes",
    clauseUrl: "https://www.gemini.com/legal/gemini-referral-rewards-program-terms",
    primaryUrl: "https://www.gemini.com/referrals",
    notes: "Priced conservatively using Gemini Predictions taker fee (9% RT = $9.00). Using Gemini ActiveTrader spot (~0.85% RT) would lower unlock cost to ~$0.85.",
  },
  {
    id: "ibkr-referee-10k",
    venue: "Interactive Brokers (ForecastTrader / ForecastEx)",
    offerName: "Refer-a-Friend Welcome Shares (Referee, $10,000 deposit)",
    offerType: "Referral bonus (referee)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 33.33, // $1 IBKR stock per $300 deposited ($10,000 / 300 = $33.33; max $1,000 at $300k)
    haircutPct: 0,
    haircutReason: "Withdrawable IBKR shares after 1-year holding period (sized at $10,000 deposit; max $1,000 at $300k)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 365,
    requirementSummary: "New individual/joint account via referral link; deposit >= $10,000 within 30 days & maintain 1 year ($1 IBKR stock per $300 deposited)",
    payoutType: "IBKR stock ($1 per $300 deposited, up to $1,000); 1-year balance hold",
    expiryDate: "not stated (ongoing)",
    eligibilityLimits: "New non-tax-deferred individual/joint US accounts; no family/same-address referrals",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated (no trading required; self-referrals and same-address family excluded)",
    clauseUrl: "https://www.interactivebrokers.com/en/trading/referral-member-to-member.php",
    primaryUrl: "https://www.interactivebrokers.com/en/trading/referral-member-to-member.php",
    notes: "0.33% on $10k/yr. Warning: idle USD cash <= $10k earns 0% at IBKR unless invested (e.g. ForecastEx 3.38% or T-bills).",
  },
  {
    id: "og-welcome-50",
    venue: "Crypto.com (CDNA / OG.com)",
    offerName: "Prediction Markets Welcome Offer (Trade $25, Get $50)",
    offerType: "Sign-up bonus",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 50.0, // $25 Bonus/Rebate + $25 100% Profit Boost
    haircutPct: 25, // $25 Bonus @ 100% ($25) + $25 Profit Boost @ 50% EV ($12.50) = $37.50 = 75% of $50
    haircutReason: "$25 Bonus/Rebate at 100% ($25) + $25 100% Profit Boost at 50% EV ($12.50 at p=0.50) = $37.50 (25% blended haircut)",
    feeKey: "og_cdna",
    qualifyingVolUsd: 25, // must settle within 7 days, price < $0.80
    playthroughVolUsd: 25, // deploy $25 bonus coupon on a < $0.80 trade
    capitalTiedUpUsd: 50, // $25 qualifying + $25 trade for profit boost
    daysTiedUp: 14, // Week 1 bonus + Week 2 boost (7d later)
    requirementSummary: "New KYC user (no code); >= $25 cumulative trades (incl. fees) on contracts < $0.80 settling within 7 days; no early close",
    payoutType: "$25 upfront trade bonus (cash rebate after settlement in NY) + $25 100% profit boost 7 days later; each expires in 7 days",
    expiryDate: "not stated (Help article dated 2026-10-26)",
    eligibilityLimits: "US verified new users; mutually exclusive with Refer-a-Friend; 1 per account; jurisdiction availability varies",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "Any activity intended to manipulate promo eligibility without genuine market intent",
    clauseUrl: "https://help.og.com/en/articles/16897429-welcome-offer",
    primaryUrl: "https://og.com/football/lp/promos-signup-bonus",
    notes: "Qualifying trades must settle (cannot close early). Profit boost has no probability cap.",
  },
  {
    id: "kalshi-signup-ev",
    venue: "Kalshi",
    offerName: "Sign-Up Referral / Promo Code Bonus (variable $15–$500; EV $25.05)",
    offerType: "Sign-up / referral bonus (referee)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 25.05, // exact EV: 0.70*15 + 0.24*35 + 0.05*75 + 0.0065*100 + 0.0035*500
    haircutPct: 0,
    haircutReason: "Expected value $25.05 from published odds (floor $15); withdrawable after 1x playthrough (1x trade cost deducted)",
    feeKey: "kalshi",
    qualifyingVolUsd: 25,
    playthroughVolUsd: 25.05, // must trade amount equal to bonus credit within 7 days
    capitalTiedUpUsd: 25,
    daysTiedUp: 7,
    requirementSummary: "New US user, KYC; transact >= $25 on Predictions within 7 days (referral) or 30 days (promo code); trade bonus 1x within 7 days",
    payoutType: "Non-withdrawable trading credit; becomes withdrawable after 1x playthrough; expires 7 days if unused",
    expiryDate: "not stated (ongoing)",
    eligibilityLimits: "US persons 18+ (state geofences incl. NV, WA, UT); 1 offer per account; Promo Code and Referral mutually exclusive",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "manipulation of transaction activity to artificially meet the $25 thresholds",
    clauseUrl: "https://kalshi-public-docs.s3.amazonaws.com/Kalshi+Referral_Promo+Code+Program.docx-2.pdf",
    primaryUrl: "https://kalshi-public-docs.s3.amazonaws.com/Kalshi+Referral_Promo+Code+Program.docx-2.pdf",
    notes: "70% get $15 (min net $11.40 RT), 24% $35, 5% $75, 0.65% $100, 0.35% $500. Exact EV = $25.05.",
  },
  {
    id: "pmus-deposit-25",
    venue: "Polymarket US",
    offerName: "Deposit Incentive Program (POLYBONUS / Campaign A)",
    offerType: "Deposit match / sign-up bonus",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 25.0,
    haircutPct: 25,
    haircutReason: "25% haircut: non-withdrawable reusable Promotional Trading Credit (profits cash out, credit returns to Bonus until 7-30d expiry)",
    feeKey: "polymarket_us_d1_7",
    qualifyingVolUsd: 0, // deposit-only unlock
    playthroughVolUsd: 25, // deploy $25 credit at least once
    capitalTiedUpUsd: 10,
    daysTiedUp: 7, // 3-4 business days ACH clearing + credit deployment
    requirementSummary: "New natural-person user; first deposit >= $10 within 7 days of onboarding (code POLYBONUS or no code)",
    payoutType: "Non-withdrawable Promotional Trading Credit ($25) credited within 24h; profits withdrawable; credit expires 7/10/30d",
    expiryDate: "2027-11-09 (CFTC PMX-2026-68 Program End Date)",
    eligibilityLimits: "US natural persons 18+ (state geofences incl. NV, UT); 1 per participant",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "transactions intended to create qualifying activity without bona fide market risk",
    clauseUrl: "https://www.polymarketexchange.com/files/notices/Exchange%20Notice%20-%20Amended%20Deposit%20Incentive%20Program%20(2026.10.26).pdf",
    primaryUrl: "https://docs.polymarket.us/incentives/user-programs.md",
    notes: "CFTC amendment effective 2026-11-09 removed prior 'existing cash used first' rule. Zero trade volume required to earn the credit.",
  },
  {
    id: "ibkr-pm-starter-10",
    venue: "Interactive Brokers (ForecastTrader / ForecastEx)",
    offerName: "IBKR Prediction Markets $10 Starter Credit",
    offerType: "Sign-up bonus",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 10.0,
    haircutPct: 0,
    haircutReason: "Explicitly withdrawable as cash or usable to trade any IBKR product (0% haircut)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 1,
    requirementSummary: "New IBLLC-US customer opening an account to trade prediction markets (no deposit or trade minimum stated)",
    payoutType: "Withdrawable cash credit ($10)",
    expiryDate: "not stated",
    eligibilityLimits: "New IBLLC-US customers only",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated",
    clauseUrl: "https://www.interactivebrokers.com/support/faq/content/ibkr-prediction-markets-incentive-program-1460015026",
    primaryUrl: "https://www.interactivebrokers.com/support/faq/content/ibkr-prediction-markets-incentive-program-1460015026",
    notes: "Stacks cleanly as zero-capital, zero-trade withdrawable cash.",
  },
  {
    id: "robinhood-signup-stock",
    venue: "Robinhood (Prediction Markets / Brokerage)",
    offerName: "Open Account, Pick Your Stock (EV $7.22; 99% get $7)",
    offerType: "Sign-up bonus",
    cadence: "ONE-TIME",
    category: "ONE-TIME_NEW_ACCOUNT",
    countInHeadlineTotal: true,
    faceAmountUsd: 7.22, // 0.99*7 + 0.009*10 + 0.001*200 = 6.93 + 0.09 + 0.20 = 7.22
    haircutPct: 0,
    haircutReason: "Withdrawable cash after 3-day stock sale wait & 60-day cash hold (EV $7.22; floor $7.00)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 1, // deposit > $0 required
    daysTiedUp: 60,
    requirementSummary: "New US brokerage customer; link bank/debit card & deposit > $0; claim stock within 60d, sell after 3 trading days, hold cash 60d",
    payoutType: "Fractional S&P 500 stock ($7-$200), sellable after 3 trading days, cash withdrawable after 60 days",
    expiryDate: "not stated (ongoing)",
    eligibilityLimits: "New US individual taxable brokerage customers; 1 per person",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "fraudulent activity or a violation of these Terms",
    clauseUrl: "https://robinhood.com/us/en/support/articles/open-account-pick-your-stock/",
    primaryUrl: "https://robinhood.com/us/en/support/articles/open-account-pick-your-stock/",
    notes: "Brokerage-level sign-up bonus (no standalone prediction-market sign-up bonus exists on Robinhood).",
  },

  // ================= ONE-TIME: REFERRER SIDE (1 FRIEND PER VENUE) =================
  {
    id: "ibkr-referrer-200",
    venue: "Interactive Brokers (ForecastTrader / ForecastEx)",
    offerName: "Refer-a-Friend Bonus (Referrer Side, 1 friend; cap 15/yr, 30 lifetime)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 200.0,
    haircutPct: 0,
    haircutReason: "Withdrawable cash ($200 per friend)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 2000, // referrer requires >= $2,000 NAV + 1 securities trade
    daysTiedUp: 365, // friend must hold $10k for 1 year
    requirementSummary: "Referrer holds >= $2,000 NAV + 1 securities trade; friend deposits >= $10,000 within 30d & maintains for 1 year",
    payoutType: "Cash ($200 per qualifying referral)",
    expiryDate: "not stated (ongoing)",
    eligibilityLimits: "Max 15/yr, 30 lifetime; no family or same-address referrals; non-IRA individual/joint accounts",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "Refer their own accounts... family members or others living at the same exact physical address",
    clauseUrl: "https://www.interactivebrokers.com/en/trading/referral-member-to-member.php",
    primaryUrl: "https://www.interactivebrokers.com/en/trading/referral-member-to-member.php",
  },
  {
    id: "tastytrade-referrer-100",
    venue: "tastytrade (Coinbase Derivatives / Event Contracts FCM)",
    offerName: "Refer-a-Friend Bonus (Referrer Side, 1 friend; cap 24/yr)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 100.0,
    haircutPct: 0,
    haircutReason: "Cash deposited within 45d; withdrawable after friend's 6-month hold",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 180,
    requirementSummary: "Active referrer; referred US friend deposits >= $1,000 within 60d & maintains 6 months",
    payoutType: "Withdrawable cash ($100) after friend's 6-month hold",
    expiryDate: "not stated (Rules revised 2026-11-17)",
    eligibilityLimits: "Max 24 bonuses/year; no self-referrals; non-IRA accounts",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "Referrers may not use their own Unique Referral Link... violated these Rules",
    clauseUrl: "https://tastytrade.com/referral/",
    primaryUrl: "https://tastytrade.com/referral/",
  },
  {
    id: "robinhood-referrer-50",
    venue: "Robinhood (Prediction Markets / Brokerage)",
    offerName: "Tiered Referrals Program (Referrer Side, 1st friend milestone; cap $15k/yr)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 50.0,
    haircutPct: 0,
    haircutReason: "S&P 500 stock sellable after 3 trading days; cash withdrawable after 60 days",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 60,
    requirementSummary: "Active brokerage referrer; friend opens individual brokerage account & settles deposit > $0 (milestones: 1=$50, 3=$150, 10=$800, 50=$4k, 200=$10k)",
    payoutType: "Stock reward ($50 at 1 referral), sellable after 3 trading days, withdrawable after 60 days",
    expiryDate: "not stated (active since 2026-09-01)",
    eligibilityLimits: "US residents, $15,000/yr cap; no automated bots/fake accounts",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "engaged in fraud, abuse, or manipulation of the referral program",
    clauseUrl: "https://robinhood.com/us/en/support/articles/tiered-referrals-program/",
    primaryUrl: "https://robinhood.com/us/en/referrals/",
  },
  {
    id: "gemini-referrer-50",
    venue: "Gemini Predictions / Exchange",
    offerName: "Referral Program — Recruit Tier (Referrer Side, 1 friend; cap $1,500)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 50.0,
    haircutPct: 0,
    haircutReason: "Withdrawable crypto ($50 USD value), credited 32 days after referee sign-up",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 32,
    requirementSummary: "Referrer in good standing; friend verifies ID & trades >= $100 within 30 days",
    payoutType: "Withdrawable crypto ($50 USD value) after 32 days",
    expiryDate: "not stated (active since 2025-11-24)",
    eligibilityLimits: "Max $1,500 total Recruit payouts (30 referrals); US individual accounts only",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "fraudulent, abusive, or manipulative behavior... coordinated trading schemes",
    clauseUrl: "https://www.gemini.com/legal/gemini-referral-rewards-program-terms",
    primaryUrl: "https://www.gemini.com/referrals",
  },
  {
    id: "kalshi-referrer-ev",
    venue: "Kalshi",
    offerName: "Referral Program (Referrer Side, 1 friend; EV $25.05; cap 40 friends)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 25.05,
    haircutPct: 0,
    haircutReason: "EV $25.05 (floor $15); withdrawable after 1x playthrough (1x trade cost deducted)",
    feeKey: "kalshi",
    qualifyingVolUsd: 0, // assumes referrer already met $25 threshold from own sign-up
    playthroughVolUsd: 25.05,
    capitalTiedUpUsd: 0,
    daysTiedUp: 7,
    requirementSummary: "Referrer has >= $25 prior Predictions volume; friend transacts >= $25 within 7 days; referrer trades credit 1x within 7 days",
    payoutType: "Trading credit ($15-$500, EV $25.05), withdrawable after 1x playthrough; expires 7d",
    expiryDate: "not stated (ongoing)",
    eligibilityLimits: "Max 40 referrals; US persons",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "manipulation of transaction activity to artificially meet the $25 thresholds",
    clauseUrl: "https://kalshi-public-docs.s3.amazonaws.com/Kalshi+Referral_Promo+Code+Program.docx-2.pdf",
    primaryUrl: "https://kalshi-public-docs.s3.amazonaws.com/Kalshi+Referral_Promo+Code+Program.docx-2.pdf",
  },
  {
    id: "novig-referrer-25",
    venue: "Novig (Ludlow Exchange LLC)",
    offerName: "Give $50, Get $25 Referral Program (Referrer Side, 1 friend; cap 5 friends)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 25.0,
    haircutPct: 0,
    haircutReason: "Five $5 Referral Credits (buying power per Sec. 7) + 2,500 Novig Points; 1x credit deployment + 1x playthrough cost deducted",
    feeKey: "novig_pregame",
    qualifyingVolUsd: 50, // referrer must risk >= $50 across >= 5 own-funds trades
    playthroughVolUsd: 50, // deploy $25 credits + $25 post-issuance trades to withdraw proceeds
    capitalTiedUpUsd: 50,
    daysTiedUp: 7,
    requirementSummary: "Referrer deposits >= $10 & completes >= 5 own-funds trades risking >= $50; friend deposits >= $10; 1x post-issuance playthrough",
    payoutType: "Five $5 Referral Credits (expire 7d, price $0.01-$0.60) + 2,500 Novig Points; withdrawable after 1x playthrough",
    expiryDate: "2027-10-22",
    eligibilityLimits: "21+, max 5 referrals ($125 + 12,500 pts); no automated trading of credits",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "disqualify Trades or activity inconsistent with the purpose of this Promotion",
    clauseUrl: "https://support.novig.com/en/articles/16116481-refer-a-friend",
    primaryUrl: "https://support.novig.com/en/articles/16116481-refer-a-friend",
  },
  {
    id: "pmus-referrer-25",
    venue: "Polymarket US",
    offerName: "Refer-A-Friend Incentive Program (Referrer Side, 1 friend; cap 50 friends)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 25.0,
    haircutPct: 25,
    haircutReason: "25% haircut on non-withdrawable reusable Promotional Trading Credit",
    feeKey: "polymarket_us_app", // post-Day 7 app taker rate 0.11 (API is 0.0695)
    qualifyingVolUsd: 0,
    playthroughVolUsd: 25,
    capitalTiedUpUsd: 0,
    daysTiedUp: 7,
    requirementSummary: "Friend registers with referrer username & deposits >= $10",
    payoutType: "Non-withdrawable Promotional Trading Credit ($25) within 7 days",
    expiryDate: "not stated (Campaign A active; CFTC filed)",
    eligibilityLimits: "Max 50 friend referrals ($1,250 credits); no self-referrals/linked accounts",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "Self-referrals, referring accounts you control, creating multiple accounts... prohibited",
    clauseUrl: "https://docs.polymarket.us/faqs/refer-a-friend-faqs.md",
    primaryUrl: "https://docs.polymarket.us/incentives/user-programs.md",
  },
  {
    id: "og-referrer-10",
    venue: "Crypto.com (CDNA / OG.com)",
    offerName: "Predictions Refer-a-Friend (Referrer Side, 1 friend; cap 40 lifetime)",
    offerType: "Referral bonus (referrer)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_REFERRER_1FRIEND",
    countInHeadlineTotal: true,
    faceAmountUsd: 10.0,
    haircutPct: 0,
    haircutReason: "$10 upfront trade bonus (cash rebate after settlement in NY); 1x trade cost deducted",
    feeKey: "og_cdna",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 10,
    capitalTiedUpUsd: 0,
    daysTiedUp: 7,
    requirementSummary: "Friend registers via code & trades/settles >= $10 on contracts < $0.80 within 30 days",
    payoutType: "$10 Bonus (or NY cash rebate) within 24h; expires 7 days",
    expiryDate: "not stated",
    eligibilityLimits: "Max 40 lifetime referral rewards; subject to Rule 5.19",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "subject to the provisions in the OG Prediction Markets Rules, including Rule 5.19",
    clauseUrl: "https://help.og.com/en/articles/13333913-refer-a-friend",
    primaryUrl: "https://help.og.com/en/articles/13333913-refer-a-friend",
  },

  // ================= ONE-TIME: MUTUALLY EXCLUSIVE / TARGETED / FEE-OFFSET (NOT DOUBLE-COUNTED) =================
  {
    id: "fanatics-offer2-500",
    venue: "Fanatics Markets (CDNA FCM)",
    offerName: "Offer 2: Trade $10,000, Get $500 FanCash (mutually exclusive w/ Offer 1)",
    offerType: "Sign-up volume bonus (alternative)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_ALT_OR_OFFSET",
    countInHeadlineTotal: false,
    exclusionNote: "Mutually exclusive with Offer 1 AND negative net value after fees",
    faceAmountUsd: 500.0,
    haircutPct: 25,
    haircutReason: "25% haircut on non-withdrawable FanCash (expires 7d) -> $375 adjusted gross",
    feeKey: "fanatics_markets",
    evalPrice: 0.70, // optimal permitted price cap (<= $0.70); at p=0.50 RT cost is $1,000!
    qualifyingVolUsd: 10000,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 7,
    requirementSummary: "Elect Offer 2 by 2026-12-13; trade >= $10,000 cumulative cash volume within 7 days at price <= $0.70",
    payoutType: "$500 FanCash (non-withdrawable, expires 7d)",
    expiryDate: "2026-12-13 (11:59 PM ET)",
    eligibilityLimits: "Same 21 states + 4 territories, 21+; mutually exclusive with Offer 1",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "withhold or reverse any Reward, if the person tampers with or abuses the Promotion",
    clauseUrl: "https://fanaticsmarkets.com/legal/tradeandget",
    primaryUrl: "https://fanaticsmarkets.com/legal/suo",
    notes: "Even at optimal cap p=$0.70 (14,286 cts), Fanatics $0.02/ct fee alone is $285.71/side ($714.29 RT w/ 1c spread) -> strictly negative net!",
  },
  {
    id: "pmus-cohort-dep-trade",
    venue: "Polymarket US",
    offerName: "Deposit & Trading Incentive Program (Cohort-Targeted Campaigns A–J: $10–$250)",
    offerType: "Deposit match (cohort-targeted)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_ALT_OR_OFFSET",
    countInHeadlineTotal: false,
    exclusionNote: "Targeted cohort only ('Participant qualifies only for the campaign presented to them')",
    faceAmountUsd: 250.0, // Campaign A ($1k->250) / Campaign F ($500->250)
    haircutPct: 25,
    haircutReason: "25% haircut on non-withdrawable Promotional Trading Credit (shown at Campaign F $500 -> $250)",
    feeKey: "polymarket_us_app",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 250,
    capitalTiedUpUsd: 500,
    daysTiedUp: 30,
    requirementSummary: "Only if presented to account cohort: deposit $25–$1,000 for $10–$250 Promotional Trading Credit (cap $1k/campaign, $2k/program)",
    payoutType: "Non-withdrawable Promotional Trading Credit (expires 1-30d)",
    expiryDate: "2027-05-09 (CFTC PMX-2026-65 Program End Date)",
    eligibilityLimits: "Targeted by prior deposit/trading activity cohort; not universally available on sign-up",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "transactions intended to create qualifying activity without bona fide market risk",
    clauseUrl: "https://www.polymarketexchange.com/files/notices/Exchange%20Notice%20-%20Amended%20Deposit%20and%20Trading%20Incentive%20Program%20(2026.10.26).pdf",
    primaryUrl: "https://docs.polymarket.us/incentives/user-programs.md",
  },
  {
    id: "tastytrade-futures-100-rebate",
    venue: "tastytrade (Coinbase Derivatives / Event Contracts FCM)",
    offerName: "First 100 Futures Contracts Commission Rebate (fee offset up to $75-$100)",
    offerType: "Fee rebate (one-time)",
    cadence: "ONE-TIME",
    category: "ONE-TIME_ALT_OR_OFFSET",
    countInHeadlineTotal: false,
    exclusionNote: "Commission rebate only (exchange/clearing/NFA fees still apply); $0 standalone profit",
    faceAmountUsd: 0.0, // fee offset only: $75 on 100 nano/micro ($0.75/side) or $100 on E-mini ($1/side)
    haircutPct: 0,
    haircutReason: "Fee offset only (not free cash; still pay exchange/clearing/NFA fees & spread); saves up to $75-$125 on organic trades",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 62,
    requirementSummary: "First-time futures trading approval between 2026-12-01 and 2027-01-31; commissions on first 100 contracts (open+close) rebated weekly",
    payoutType: "Weekly cash rebate of tastytrade standard commission only ($0.75 micro/nano, $1.00 E-mini)",
    expiryDate: "2027-01-31",
    eligibilityLimits: "US 18+, first futures approval across all accounts under Tax ID; no closed prior accounts",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "if trades were mainly to use up the 100 contracts",
    clauseUrl: "https://tastytrade.com/newsroom/news/100-futures-contracts-promotion/",
    primaryUrl: "https://tastytrade.com/newsroom/news/100-futures-contracts-promotion/",
  },

  // ================= RECURRING: INTEREST / YIELD / MONTHLY CASH (PER $10,000 / YEAR) =================
  {
    id: "kalshi-perps-7apy",
    venue: "Kalshi",
    offerName: "Perpetuals (Perps) 7.00% APY on Open Perps Positions (capped at $7M total payouts)",
    offerType: "Interest / yield on open positions",
    cadence: "RECURRING",
    category: "RECURRING_YIELD_OR_MONTHLY",
    countInHeadlineTotal: true,
    faceAmountUsd: 700.0, // 7.00% on $10,000
    haircutPct: 0,
    haircutReason: "Paid monthly in cash (variable rate; requires open perp position in BTC/ETH/HYPE/SOL/Gold/Silver/US Large Cap/Tech 100 + OI >= 1.5x)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 365,
    requirementSummary: "Avg monthly perps balance >= $250; hold qualifying perp position at daily snapshot & total OI >= 1.5x positions; SSN > $10/yr",
    payoutType: "Withdrawable cash paid monthly (daily accrual); cash portion earns 3.50%",
    expiryDate: "Ends when total platform payouts reach $7M ($100M eligible pool cap)",
    eligibilityLimits: "US & territories approved for Kalshi perps; $10M Month-1 per-user cap",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated (rate & qualifying assets may change at any time)",
    clauseUrl: "https://help.kalshi.com/en/articles/13823847-apy-on-kalshi",
    primaryUrl: "https://help.kalshi.com/en/articles/13823847-apy-on-kalshi",
    notes: "ONLY recurring yield beating the 3.9% cash benchmark (+3.10%, +$310/yr per $10k), but requires holding live perp exposure (market/funding risk unless hedged externally).",
  },
  {
    id: "kalshi-pred-350apy",
    venue: "Kalshi",
    offerName: "Prediction Market APY (3.50% on Cash & Open Positions)",
    offerType: "Interest / yield on cash & open positions",
    cadence: "RECURRING",
    category: "RECURRING_YIELD_OR_MONTHLY",
    countInHeadlineTotal: true,
    faceAmountUsd: 350.0, // 3.50% on $10,000
    haircutPct: 0,
    haircutReason: "Paid monthly in withdrawable cash (variable rate)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 365,
    requirementSummary: "Average monthly predictions balance (cash + open positions) >= $250; SSN required above $10/yr",
    payoutType: "Withdrawable cash paid monthly (accrued daily at 12am ET on cash + last-traded portfolio value)",
    expiryDate: "not stated (variable, subject to change)",
    eligibilityLimits: "Eligible US & territory users",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated",
    clauseUrl: "https://help.kalshi.com/en/articles/13823847-apy-on-kalshi",
    primaryUrl: "https://help.kalshi.com/en/articles/13823847-apy-on-kalshi",
    notes: "0.40% below 3.9% cash benchmark (-$40/yr per $10k), but pays on collateral locked in open positions.",
  },
  {
    id: "forecastex-coupon-338apy",
    venue: "Interactive Brokers (ForecastTrader / ForecastEx)",
    offerName: "ForecastEx Incentive Coupon (3.38% APY on Open Positions)",
    offerType: "Interest / yield on open positions",
    cadence: "RECURRING",
    category: "RECURRING_YIELD_OR_MONTHLY",
    countInHeadlineTotal: true,
    faceAmountUsd: 338.0, // 3.38% on $10,000
    haircutPct: 0,
    haircutReason: "Paid monthly in withdrawable cash regardless of YES/NO outcome (no $10k zero-interest floor unlike IBKR idle cash)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 365,
    requirementSummary: "Hold open ForecastEx event contracts via IBKR (accrues daily on closing market value; rate = IBKR Pro USD benchmark - 50 bps)",
    payoutType: "Withdrawable cash paid monthly",
    expiryDate: "not stated (variable rate: 3.38% APY on 2026-12-10)",
    eligibilityLimits: "US IBKR accounts eligible for ForecastEx",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated (ForecastEx FAQ explicitly cites hedging as a use case)",
    clauseUrl: "https://forecastex.com/faq",
    primaryUrl: "https://www.interactivebrokers.com/predictionmarkets/en/home.php",
    notes: "0.52% below 3.9% cash benchmark (-$52/yr per $10k). By contrast, IBKR idle USD cash <= $10,000 earns 0.00% ($0/yr).",
  },
  {
    id: "webull-cash-360apy",
    venue: "Webull (Event Contracts / Brokerage)",
    offerName: "Cash Management APY with Webull Premium (3.60% gross - $40/yr fee = 3.20% net)",
    offerType: "Interest / yield on idle brokerage cash",
    cadence: "RECURRING",
    category: "RECURRING_YIELD_OR_MONTHLY",
    countInHeadlineTotal: true,
    faceAmountUsd: 360.0, // 3.60% on $10,000
    annualFeeUsd: 40.0, // Webull Premium $40/yr
    haircutPct: 0,
    haircutReason: "Withdrawable cash interest paid monthly; $40/yr Webull Premium subscription deducted",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 365,
    requirementSummary: "Enroll in Cash Management + Webull Premium ($40/yr); Individual/Joint Cash brokerage accounts only (not futures/events)",
    payoutType: "Withdrawable cash paid monthly (daily accrual)",
    expiryDate: "not stated (variable rate)",
    eligibilityLimits: "US Individual/Joint Cash securities accounts only (excludes Webull Futures/Event Contracts balances)",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated",
    clauseUrl: "https://www.webull.com/offers-promotions/match_promotion",
    primaryUrl: "https://www.webull.com/offers-promotions/match_promotion",
    notes: "0.70% below 3.9% cash benchmark (-$70/yr per $10k). Does not pay on open event-contract collateral.",
  },
  {
    id: "robinhood-gold-375apy",
    venue: "Robinhood (Prediction Markets / Brokerage)",
    offerName: "Robinhood Gold High-Yield Cash (3.75% base - $60/yr fee = 3.15% net; 4.25% first 60d)",
    offerType: "Interest / yield on idle brokerage cash",
    cadence: "RECURRING",
    category: "RECURRING_YIELD_OR_MONTHLY",
    countInHeadlineTotal: true,
    faceAmountUsd: 375.0, // steady-state 3.75% on $10,000 (+ $8.22 Year-1 60-day boost to 4.25%)
    annualFeeUsd: 60.0, // $5/mo = $60/yr
    haircutPct: 0,
    haircutReason: "Withdrawable cash interest paid monthly; $60/yr Gold fee deducted (Year 1 w/ 60d 4.25% boost = $323.22 net)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 365,
    requirementSummary: "Robinhood Gold ($5/mo = $60/yr) + opt in to High-Yield Cash Program; uninvested brokerage cash & options collateral only",
    payoutType: "Withdrawable cash paid monthly (daily compounding)",
    expiryDate: "not stated (3.75% APY as of 2026-12-10)",
    eligibilityLimits: "Self-directed taxable brokerage/trust accounts; does not pay on Robinhood Derivatives event-contract collateral",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated",
    clauseUrl: "https://robinhood.com/us/en/support/articles/cash-program-interest-rate/",
    primaryUrl: "https://robinhood.com/us/en/gold/",
    notes: "0.75% below 3.9% cash benchmark (-$75/yr per $10k steady state; -$66.78 Year 1 with 60d 4.25% boost).",
  },
  {
    id: "novig-points-bronze",
    venue: "Novig (Ludlow Exchange LLC)",
    offerName: "Monthly Points Program — Bronze Tier ($10/mo Deposit Match via 300 pts)",
    offerType: "Volume / activity-tier reward",
    cadence: "RECURRING",
    category: "RECURRING_YIELD_OR_MONTHLY",
    countInHeadlineTotal: true,
    faceAmountUsd: 120.0, // $10/mo x 12 months (Dec 2026 confirmed; monthly CFTC filings)
    haircutPct: 0,
    haircutReason: "12 x $10 Deposit Match Trade Credits (0x extra playthrough per Sec. 7); unlock cost modeled via $100/mo live take orders ($1,200/yr) + $120 credit deployment",
    feeKey: "novig_live",
    qualifyingVolUsd: 1200, // $100/mo live take @ 3 pts/$1 = 300 pts/mo (or $0 via 2d free Fan IQ Daily Trivia up to 250 pts/day!)
    playthroughVolUsd: 120,
    capitalTiedUpUsd: 100,
    daysTiedUp: 365,
    requirementSummary: "Opt in; earn 300 pts/mo ($100/mo live take at 3 pts/$1, or free Fan IQ Daily Trivia up to 250 pts/day); claim within 7d & use within 7d ($0.01-$0.60)",
    payoutType: "One $10 Deposit Match credit/month (higher tiers Silver–Obsidian also split $500k monthly pool in Trade Credits)",
    expiryDate: "Monthly cycle (Dec 2026 verified; subject to monthly CFTC filing)",
    eligibilityLimits: "21+, opted-in non-MM direct members; 47 states + DC (excl. AZ, MI, NV)",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "participation is abusive or otherwise inconsistent with the purpose of the Program",
    clauseUrl: "https://support.novig.com/en/articles/15891749-novig-points-program-terms-and-conditions",
    primaryUrl: "https://support.novig.com/en/articles/14847729-december-points-program-rewards-prize-pool",
    notes: "Annualized at $10/mo. If unlocked via free Fan IQ Daily Trivia (250 pts/day) instead of $100/mo live take, trade unlock cost drops from $92.40/yr to $4.80/yr (+$115.20/yr net!). Silver+ pool shares are unquantified until month-end.",
  },
  {
    id: "prophetx-tiers-bronze",
    venue: "ProphetX",
    offerName: "ProphetX Tiers — Bronze Tier ($5/mo cash + 5% fee back at 1,000 pts/mo)",
    offerType: "Volume / activity-tier reward",
    cadence: "RECURRING",
    category: "RECURRING_FEE_REBATE",
    countInHeadlineTotal: false,
    exclusionNote: "Activity-dependent tier: negative net (-$26/yr) on RT churn ($3k/yr alternate-month maker vol @ 2.87% RT); +$36/yr if hedged at 0.4%",
    faceAmountUsd: 60.0, // $5/mo x 12 months
    haircutPct: 0,
    haircutReason: "Paid monthly on the 1st in withdrawable cash; uses better of last 2 months' tiers so $500 maker every other month ($3,000/yr) qualifies for 12 payouts",
    feeKey: "prophetx_maker",
    qualifyingVolUsd: 3000, // $500 maker every other month (6 x $500 = $3,000/yr) thanks to better-of-2-months rule
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 500,
    daysTiedUp: 365,
    requirementSummary: "Automatic enrollment; earn 1,000 pts/mo ($500 maker or $1,000 taker; better-of-last-2-months rule means $500 every other month = $3,000/yr suffices)",
    payoutType: "Withdrawable cash ($5/mo Bronze up to $500/mo Prophet + 5%–35% fees back)",
    expiryDate: "2027-11-30",
    eligibilityLimits: "All verified US accounts (excl. NV); parameters subject to monthly 48h advance CFTC notice",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated on docs.prophetx.co/docs/prophetx-tiers.md",
    clauseUrl: "https://docs.prophetx.co/docs/prophetx-tiers.md",
    primaryUrl: "https://docs.prophetx.co/docs/prophetx-tiers.md",
    notes: "Exact retail fee % not published on docs.prophetx.co (Zendesk 403); using API doc's 0.433% maker fee example + 1c spread gives -$26.00/yr RT, or +$36.00/yr hedged at 0.4%.",
  },
  {
    id: "ibkr-idle-cash-10k",
    venue: "Interactive Brokers (ForecastTrader / ForecastEx)",
    offerName: "Idle USD Cash Interest on $10,000 Balance (0.00% on first $10,000)",
    offerType: "Interest / yield on idle cash",
    cadence: "RECURRING",
    category: "RECURRING_YIELD_OR_MONTHLY",
    countInHeadlineTotal: true,
    faceAmountUsd: 0.0, // First $10,000 earns 0.00%; up to 3.38% only above $10,000 with NAV > $100k
    haircutPct: 0,
    haircutReason: "First $10,000 USD cash earns 0.00% per published tier table",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 10000,
    daysTiedUp: 365,
    requirementSummary: "IBKR pays 0% on first $10,000 USD cash; up to 3.38% applies only to balances > $10,000 with NAV > $100,000",
    payoutType: "Cash ($0/yr on $10,000)",
    expiryDate: "not stated (variable)",
    eligibilityLimits: "IBKR Pro accounts",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated",
    clauseUrl: "https://www.interactivebrokers.com/en/accounts/fees/pricing-interest-rates.php",
    primaryUrl: "https://www.interactivebrokers.com/en/accounts/fees/pricing-interest-rates.php",
  },

  // ================= RECURRING: FEE HOLIDAYS / ACTIVITY-SCALED REBATES ($0 PASSIVE ON $10k) =================
  {
    id: "pmus-api-70-rebate",
    venue: "Polymarket US",
    offerName: "70% API Taker Fee Rebate (effective coef 0.02085 vs 0.0695)",
    offerType: "Fee rebate (temporary)",
    cadence: "RECURRING",
    category: "RECURRING_FEE_REBATE",
    countInHeadlineTotal: false,
    exclusionNote: "Fee offset on API taker volume ($0 passive yield on idle $10k; saves $1.22/100 cts at p=0.50)",
    faceAmountUsd: 0.0,
    haircutPct: 0,
    haircutReason: "Fee reduction only (requires written API production approval)",
    feeKey: "polymarket_us_d1_7",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 21,
    requirementSummary: "API taker trades (straight & combos) from 2026-11-21 through 2026-12-31; requires approved API access",
    payoutType: "70% rebate on API taker fees",
    expiryDate: "2026-12-31",
    eligibilityLimits: "Approved Polymarket US API participants",
    forbidsHedgingOrAbuse: false,
    antiAbuseQuote: "not stated on fees.md (Rulebook wash/manipulation rules apply)",
    clauseUrl: "https://docs.polymarket.us/fees.md",
    primaryUrl: "https://docs.polymarket.us/fees.md",
  },
  {
    id: "gemini-maker-feefree-and-rebate",
    venue: "Gemini Predictions / Exchange",
    offerName: "Maker $0 Fee Holiday (to Dec 31) + 30% Maker Rebate (+0.52c/ct at p=0.50)",
    offerType: "Fee holiday + maker rebate",
    cadence: "RECURRING",
    category: "RECURRING_FEE_REBATE",
    countInHeadlineTotal: false,
    exclusionNote: "Activity-dependent maker rebate ($0 passive yield on idle $10k; +0.52c/ct net through Dec 31, +0.08c/ct after)",
    faceAmountUsd: 0.0,
    haircutPct: 0,
    haircutReason: "Requires filled resting maker orders (adverse selection risk; paid daily 5pm ET in USD)",
    feeKey: "gemini_predictions",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 21,
    requirementSummary: "Filled resting maker orders priced $0.20–$0.80 (automatic, no enrollment; $0 maker fee runs Sep 2–Dec 31, 2026)",
    payoutType: "Daily USD cash rebate (0.30 * 0.07 * C * p * (1-p), rounded down to cent)",
    expiryDate: "2026-12-31 (fee waiver); ongoing (30% rebate)",
    eligibilityLimits: "All Gemini Predictions users in good standing (non-affiliates)",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "Participants found engaging in excluded activity are disqualified from the waiver",
    clauseUrl: "https://developer.gemini.com/prediction-markets/maker-fee-free-trading-promo.md",
    primaryUrl: "https://developer.gemini.com/prediction-markets/maker-rebate-program.md",
  },
  {
    id: "gemini-taker-rewards",
    venue: "Gemini Predictions / Exchange",
    offerName: "Taker Rewards Program ($225/mo at $50k taker vol; negative EV vs $1,750 taker fees)",
    offerType: "Volume rebate (high-volume)",
    cadence: "RECURRING",
    category: "RECURRING_FEE_REBATE",
    countInHeadlineTotal: false,
    exclusionNote: "Strictly negative EV if traded for reward ($225 payout vs $1,750 taker fees at $50k vol, p=0.50)",
    faceAmountUsd: 0.0,
    haircutPct: 0,
    haircutReason: "Partial fee rebate only (pays $225/mo at $50k taker vol vs $1,750 fees at p=0.50 or $350 at p=0.90)",
    feeKey: "gemini_predictions",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 21,
    requirementSummary: "Taker volume >= $50,000/mo on $0.10–$0.90 contracts (15 active trading days for daily reward); Oct–Dec 2026",
    payoutType: "USD cash daily + monthly ($1.5M program cap)",
    expiryDate: "2026-12-31 (90-day Oct–Dec 2026 term)",
    eligibilityLimits: "Non-market-maker participants",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "exclude any trading activity it determines to be abusive, manipulative, non-competitive, coordinated",
    clauseUrl: "https://developer.gemini.com/prediction-markets/taker-rewards-program",
    primaryUrl: "https://developer.gemini.com/prediction-markets/taker-rewards-program",
  },
  {
    id: "novig-taker-maker-rebates",
    venue: "Novig (Ludlow Exchange LLC)",
    offerName: "Taker Rebate (5%–15% at $100k+ Eff Vol) & Maker Credit (10% live / 50% futures)",
    offerType: "Fee rebate (volume / maker)",
    cadence: "RECURRING",
    category: "RECURRING_FEE_REBATE",
    countInHeadlineTotal: false,
    exclusionNote: "Activity-dependent fee rebate/credit ($0 passive yield on idle $10k)",
    faceAmountUsd: 0.0,
    haircutPct: 0,
    haircutReason: "Fee rebate/credit on active fills only",
    feeKey: "novig_pregame",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 355,
    requirementSummary: "Automatic: 10% live / 50% futures maker credit at fill; 5%/10%/15% monthly taker rebate at $100k/$1M/$10M 30d effective volume",
    payoutType: "Cash (at fill for maker credits; monthly within 7d for taker rebates)",
    expiryDate: "2027-11-30",
    eligibilityLimits: "21+ direct members (non-IB/FCM, non-affiliates)",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "Effective Volume excludes wash trades, trades that otherwise violate the Rulebook",
    clauseUrl: "https://docs.novig.com/taker-rebate-program.md",
    primaryUrl: "https://docs.novig.com/maker-credit-program.md",
  },
  {
    id: "bitnomial-ntc-equity-perps-waiver",
    venue: "Bitnomial (via NinjaTrader / Tradovate / Kraken Derivatives US)",
    offerName: "Equity Perpetual Futures 90-Day $0 Fee Waiver (Comm + Exchange + Clearing)",
    offerType: "Fee holiday",
    cadence: "RECURRING",
    category: "RECURRING_FEE_REBATE",
    countInHeadlineTotal: false,
    exclusionNote: "Fee waiver on equity perpetuals trading ($0 passive yield on idle $10k; spreads & 8h funding still apply)",
    faceAmountUsd: 0.0,
    haircutPct: 0,
    haircutReason: "Fee waiver only (no cash payout)",
    feeKey: "brokerage_zero_trade",
    qualifyingVolUsd: 0,
    playthroughVolUsd: 0,
    capitalTiedUpUsd: 0,
    daysTiedUp: 86, // Dec 10, 2026 to Mar 6, 2027
    requirementSummary: "Live individual NTC futures account + Security Futures Risk Disclosure; trade Bitnomial equity perps automatically at $0 comm/exchange/clearing fees",
    payoutType: "$0 commission, exchange, clearing, market data, and NFA fees",
    expiryDate: "2027-03-06 (90 days from 2026-12-07 launch)",
    eligibilityLimits: "Live US individual NTC accounts (excludes Kraken Pro, sim/eval, prop, joint, IRA, corporate, pro data)",
    forbidsHedgingOrAbuse: true,
    antiAbuseQuote: "wash trading or trading done mainly to take advantage of the waiver",
    clauseUrl: "https://ninjatrader.com/perps-terms-and-conditions/",
    primaryUrl: "https://ninjatrader.com/perps-terms-and-conditions/",
  },
];

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

function computeOffer(raw: RawOffer, fetchMap: Map<string, FetchLogEntry>): ComputedOffer {
  const primaryRec = fetchMap.get(raw.primaryUrl);
  const clauseRec = fetchMap.get(raw.clauseUrl);
  if (!primaryRec) {
    throw new Error(`PRIMARY URL NOT VERIFIED HTTP 200 IN FETCH LOG: ${raw.id} -> ${raw.primaryUrl}`);
  }
  if (!clauseRec) {
    throw new Error(`CLAUSE URL NOT VERIFIED HTTP 200 IN FETCH LOG: ${raw.id} -> ${raw.clauseUrl}`);
  }

  const p = raw.evalPrice ?? REF_PRICE;
  const feePerCt = takerFeePerContract(raw.feeKey, p);
  const { spread, reason: spreadReason } = assumedSpread(raw.feeKey);
  const rtPerCt = 2 * feePerCt + spread;
  const rtRateOnOutlay = p > 0 ? rtPerCt / p : 0;

  const totalVol = raw.qualifyingVolUsd + raw.playthroughVolUsd;
  const contracts = p > 0 ? totalVol / p : 0;
  const costRt = round2(contracts * rtPerCt);

  const grossAfterHaircut = round2(raw.faceAmountUsd * (1 - raw.haircutPct / 100) - (raw.annualFeeUsd ?? 0));
  const netRt = round2(grossAfterHaircut - costRt);

  // Hedged-to-settlement cost: allowed only where terms do NOT forbid hedging/abuse AND totalVol > 0
  // Using 0.4% of $1.00 payout (= 0.004 * contracts) per novig-kalshi-pilot.md ($1.001-$1.004 measurement).
  let costHedged: number | null = null;
  let netHedged: number | null = null;
  let capHedged: number | null = null;
  if (!raw.forbidsHedgingOrAbuse) {
    if (totalVol === 0) {
      costHedged = 0;
      netHedged = netRt;
      capHedged = raw.capitalTiedUpUsd;
    } else {
      costHedged = round2(contracts * 1.0 * HEDGE_COST_RATE_ON_PAYOUT);
      netHedged = round2(grossAfterHaircut - costHedged);
      // Holding both sides across 2 venues ties up ~$1.00 per contract (~2x capital at p=0.50)
      capHedged = round2(Math.max(raw.capitalTiedUpUsd, raw.qualifyingVolUsd / p));
    }
  }

  const pctCap = raw.capitalTiedUpUsd > 0 ? round2((netRt / raw.capitalTiedUpUsd) * 100) : null;
  const annPct =
    raw.capitalTiedUpUsd > 0 && raw.daysTiedUp > 0
      ? round2((netRt / raw.capitalTiedUpUsd) * (365 / raw.daysTiedUp) * 100)
      : null;

  const spreadVsBench = annPct !== null ? round2(annPct - BENCHMARK_CASH_APY * 100) : null;
  const dollarsPerYearPer10k =
    raw.cadence === "RECURRING"
      ? raw.category === "RECURRING_YIELD_OR_MONTHLY"
        ? netRt
        : 0
      : null;

  return {
    ...raw,
    fetchedAtUtc: primaryRec.fetchedAtUtc,
    clauseFetchedAtUtc: clauseRec.fetchedAtUtc,
    effectivePrice: p,
    roundTripRateOnOutlay: round2(rtRateOnOutlay * 10000) / 100, // in %
    spreadAssumed: spread,
    spreadReason,
    grossAdjustedUsd: grossAfterHaircut,
    costToUnlockRtUsd: costRt,
    costToUnlockHedgedUsd: costHedged,
    netValueRtUsd: netRt,
    netValueHedgedUsd: netHedged,
    capitalTiedUpHedgedUsd: capHedged,
    pctOfCapitalRt: pctCap,
    annualizedPctRt: annPct,
    spreadVsBenchmarkPct: spreadVsBench,
    dollarsPerYearPer10k,
    netPerHour1HrUsd: netRt, // 1 hr per venue/offer
  };
}

function sum(items: ComputedOffer[], fn: (x: ComputedOffer) => number): number {
  return round2(items.reduce((acc, x) => acc + fn(x), 0));
}

function main(): void {
  const fetchMap = loadFetchMap();
  const computed = RAW_OFFERS.map((o) => computeOffer(o, fetchMap));

  // Sort ALL offers descending by netValueRtUsd (one-time and recurring clearly marked)
  const sortedAll = [...computed].sort((a, b) => b.netValueRtUsd - a.netValueRtUsd);

  const oneTimeNew = computed.filter((o) => o.category === "ONE-TIME_NEW_ACCOUNT");
  const oneTimeRef = computed.filter((o) => o.category === "ONE-TIME_REFERRER_1FRIEND");
  const oneTimeAllIncluded = [...oneTimeNew, ...oneTimeRef];
  const recurringIncluded = computed.filter((o) => o.category === "RECURRING_YIELD_OR_MONTHLY");

  const oneTimeNewNoHedgeBan = oneTimeNew.filter((o) => !o.forbidsHedgingOrAbuse);
  const oneTimeAllNoHedgeBan = oneTimeAllIncluded.filter((o) => !o.forbidsHedgingOrAbuse);
  const recurringNoHedgeBan = recurringIncluded.filter((o) => !o.forbidsHedgingOrAbuse);

  const distinctVenuesOneTimeNew = new Set(oneTimeNew.map((o) => o.venue)).size;
  const distinctVenuesOneTimeAll = new Set(oneTimeAllIncluded.map((o) => o.venue)).size;

  const totals = {
    asOfDate: "2026-12-10",
    benchmarkCashApyPct: BENCHMARK_CASH_APY * 100,
    benchmarkDollarsPer10k: BENCHMARK_PER_10K,
    hedgeCostAssumptionPctOfPayout: HEDGE_COST_RATE_ON_PAYOUT * 100,
    // One-time: New Account only (single retail person without recruiting friends)
    oneTimeNewAccount: {
      count: oneTimeNew.length,
      distinctVenues: distinctVenuesOneTimeNew,
      faceTotalUsd: sum(oneTimeNew, (o) => o.faceAmountUsd),
      grossAdjustedTotalUsd: sum(oneTimeNew, (o) => o.grossAdjustedUsd),
      unlockCostRtTotalUsd: sum(oneTimeNew, (o) => o.costToUnlockRtUsd),
      netTotalRtUsd: sum(oneTimeNew, (o) => o.netValueRtUsd),
      netPerHourUsd: round2(sum(oneTimeNew, (o) => o.netValueRtUsd) / distinctVenuesOneTimeNew),
      peakCapitalSumUsd: sum(oneTimeNew, (o) => o.capitalTiedUpUsd),
      excludingHedgingBanned: {
        count: oneTimeNewNoHedgeBan.length,
        netTotalRtUsd: sum(oneTimeNewNoHedgeBan, (o) => o.netValueRtUsd),
        netTotalHedgedUsd: sum(oneTimeNewNoHedgeBan, (o) => o.netValueHedgedUsd ?? 0),
      },
      predictionMarketOnly: {
        // Excluding brokerage-wide transfer/stock promos (Webull ACATS, IBKR Referee, Robinhood Stock, tastytrade Referee)
        ids: oneTimeNew.filter((o) => !["webull-acats-match-10k", "ibkr-referee-10k", "robinhood-signup-stock", "tastytrade-referee-100"].includes(o.id)).map((o) => o.id),
        netTotalRtUsd: sum(
          oneTimeNew.filter((o) => !["webull-acats-match-10k", "ibkr-referee-10k", "robinhood-signup-stock", "tastytrade-referee-100"].includes(o.id)),
          (o) => o.netValueRtUsd
        ),
      },
    },
    // One-time: Referrer side (1 friend per venue)
    oneTimeReferrer1Friend: {
      count: oneTimeRef.length,
      faceTotalUsd: sum(oneTimeRef, (o) => o.faceAmountUsd),
      netTotalRtUsd: sum(oneTimeRef, (o) => o.netValueRtUsd),
      excludingHedgingBanned: {
        count: oneTimeRef.filter((o) => !o.forbidsHedgingOrAbuse).length,
        netTotalRtUsd: sum(oneTimeRef.filter((o) => !o.forbidsHedgingOrAbuse), (o) => o.netValueRtUsd),
      },
    },
    // One-time: Combined New Account + 1 Friend Referrer
    oneTimeCombined: {
      count: oneTimeAllIncluded.length,
      distinctVenues: distinctVenuesOneTimeAll,
      netTotalRtUsd: sum(oneTimeAllIncluded, (o) => o.netValueRtUsd),
      netPerHourUsd: round2(sum(oneTimeAllIncluded, (o) => o.netValueRtUsd) / distinctVenuesOneTimeAll),
      excludingHedgingBanned: {
        count: oneTimeAllNoHedgeBan.length,
        netTotalRtUsd: sum(oneTimeAllNoHedgeBan, (o) => o.netValueRtUsd),
      },
    },
    // Recurring: Annualized per $10,000
    recurringPer10k: {
      count: recurringIncluded.length,
      sumOfAllRowsUsd: sum(recurringIncluded, (o) => o.dollarsPerYearPer10k ?? 0),
      sumExcludingHedgingBannedUsd: sum(recurringNoHedgeBan, (o) => o.dollarsPerYearPer10k ?? 0),
      // Single $10,000 capital constraint: best single passive/position yield + stackable low-capital monthly activity rewards
      bestSingleVenuePassiveOrPosition: (() => {
        const best = [...recurringIncluded].sort((a, b) => (b.dollarsPerYearPer10k ?? 0) - (a.dollarsPerYearPer10k ?? 0))[0];
        return { id: best.id, venue: best.venue, offerName: best.offerName, dollarsPerYearPer10k: best.dollarsPerYearPer10k, vsBenchmarkUsd: round2((best.dollarsPerYearPer10k ?? 0) - BENCHMARK_PER_10K) };
      })(),
      bestPredictionMarketOnlyYield: (() => {
        const pred = recurringIncluded.find((o) => o.id === "kalshi-pred-350apy")!;
        return { id: pred.id, venue: pred.venue, offerName: pred.offerName, dollarsPerYearPer10k: pred.dollarsPerYearPer10k, vsBenchmarkUsd: round2((pred.dollarsPerYearPer10k ?? 0) - BENCHMARK_PER_10K) };
      })(),
      realisticSingle10kStack: {
        // $10,000 in Kalshi Perps 7% ($700/yr) OR $9,400 in Kalshi Perps + $100 Novig Bronze + $500 ProphetX Bronze; exact sum of non-overlapping $10k deployment
        kalshiPerpsPlusTiersNote: "100% of $10,000 cannot sit at two venues simultaneously; best single-venue rate is Kalshi Perps 7.00% ($700/yr, +$310 vs 3.9% cash) or Kalshi Predictions 3.50% ($350/yr, -$40 vs 3.9% cash).",
      },
    },
    largestSingleVerifiedItem: {
      oneTimeNewAccount: (() => {
        const top = [...oneTimeNew].sort((a, b) => b.netValueRtUsd - a.netValueRtUsd)[0];
        return { id: top.id, venue: top.venue, offerName: top.offerName, netValueRtUsd: top.netValueRtUsd };
      })(),
      oneTimeCombined: (() => {
        const top = [...oneTimeAllIncluded].sort((a, b) => b.netValueRtUsd - a.netValueRtUsd)[0];
        return { id: top.id, venue: top.venue, offerName: top.offerName, netValueRtUsd: top.netValueRtUsd };
      })(),
      recurringPer10k: (() => {
        const top = [...recurringIncluded].sort((a, b) => (b.dollarsPerYearPer10k ?? 0) - (a.dollarsPerYearPer10k ?? 0))[0];
        return { id: top.id, venue: top.venue, offerName: top.offerName, dollarsPerYearPer10k: top.dollarsPerYearPer10k };
      })(),
    },
  };

  // Sanity assertions: totals strictly equal sum of rows
  const checkNew = round2(oneTimeNew.reduce((s, o) => s + o.netValueRtUsd, 0));
  const checkRef = round2(oneTimeRef.reduce((s, o) => s + o.netValueRtUsd, 0));
  const checkComb = round2(checkNew + checkRef);
  const checkRec = round2(recurringIncluded.reduce((s, o) => s + (o.dollarsPerYearPer10k ?? 0), 0));
  if (checkNew !== totals.oneTimeNewAccount.netTotalRtUsd) throw new Error("Mismatch oneTimeNew");
  if (checkComb !== totals.oneTimeCombined.netTotalRtUsd) throw new Error("Mismatch oneTimeCombined");
  if (checkRec !== totals.recurringPer10k.sumOfAllRowsUsd) throw new Error("Mismatch recurring");

  const output = { totals, offers: sortedAll };
  fs.writeFileSync(OUT_JSON, JSON.stringify(output, null, 2));

  // Generate markdown table
  const mdLines: string[] = [];
  mdLines.push("# Computed Promotions Table (Regenerated by `npx tsx scripts/promos-gemini/compute.ts`)");
  mdLines.push("");
  mdLines.push("| # | Venue | Offer | Cadence | Bucket | Face ($) | Adj Gross ($) | Unlock Cost RT ($) | Unlock Cost 0.4% Hedge ($) | Net RT ($) | Cap ($) | Days | % Cap | Ann. % vs 3.9% | $/hr (1h) | Hedge/Abuse Ban? | Expiry | Primary URL | Fetch UTC |");
  mdLines.push("|---:|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|---|");
  sortedAll.forEach((o, idx) => {
    const hedgeCostStr = o.costToUnlockHedgedUsd !== null ? `$${o.costToUnlockHedgedUsd.toFixed(2)}` : "Forbidden";
    const pctCapStr = o.pctOfCapitalRt !== null ? `${o.pctOfCapitalRt.toFixed(2)}%` : "∞ ($0 cap)";
    const annStr =
      o.annualizedPctRt !== null && o.spreadVsBenchmarkPct !== null
        ? `${o.annualizedPctRt.toFixed(2)}% (${o.spreadVsBenchmarkPct >= 0 ? "+" : ""}${o.spreadVsBenchmarkPct.toFixed(2)}pp)`
        : "—";
    const bucketShort =
      o.category === "ONE-TIME_NEW_ACCOUNT"
        ? "1x New Acct"
        : o.category === "ONE-TIME_REFERRER_1FRIEND"
          ? "1x Referrer (1)"
          : o.category === "ONE-TIME_ALT_OR_OFFSET"
            ? "Alt/Offset (excl)"
            : o.category === "RECURRING_YIELD_OR_MONTHLY"
              ? "Recurring ($10k/yr)"
              : "Fee Rebate (excl)";
    const banStr = o.forbidsHedgingOrAbuse ? `Yes: "${o.antiAbuseQuote}"` : `No (${o.antiAbuseQuote})`;
    mdLines.push(
      `| ${idx + 1} | ${o.venue} | ${o.offerName} | ${o.cadence} | ${bucketShort} | $${o.faceAmountUsd.toFixed(2)} | $${o.grossAdjustedUsd.toFixed(2)} | $${o.costToUnlockRtUsd.toFixed(2)} | ${hedgeCostStr} | **$${o.netValueRtUsd.toFixed(2)}** | $${o.capitalTiedUpUsd.toLocaleString()} | ${o.daysTiedUp} | ${pctCapStr} | ${annStr} | $${o.netPerHour1HrUsd.toFixed(2)} | ${banStr} | ${o.expiryDate} | [source](${o.primaryUrl}) | \`${o.fetchedAtUtc}\` |`
    );
  });
  fs.writeFileSync(OUT_MD, mdLines.join("\n"));

  console.log("=== COMPUTED TOTALS ===");
  console.log(JSON.stringify(totals, null, 2));
  console.log("\n=== TOP OFFERS BY NET VALUE (RT) ===");
  for (const o of sortedAll) {
    console.log(
      `${o.category.padEnd(26)} | ${o.venue.slice(0, 28).padEnd(28)} | Net=$${o.netValueRtUsd.toFixed(2).padStart(7)} | CostRT=$${o.costToUnlockRtUsd.toFixed(2).padStart(6)} | Hedge=${(o.costToUnlockHedgedUsd !== null ? "$" + o.costToUnlockHedgedUsd.toFixed(2) : "BAN").padStart(6)} | Ban=${o.forbidsHedgingOrAbuse} | ${o.offerName}`
    );
  }
}

main();
