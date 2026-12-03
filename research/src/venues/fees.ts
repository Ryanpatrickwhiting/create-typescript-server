/**
 * Trading-fee models for Kalshi and Polymarket (read-only research; amounts in USD).
 *
 * Research status (2026-12-01). kalshi.com, docs.kalshi.com, help.kalshi.com and docs.polymarket.com could NOT be
 * fetched directly from this container (DNS blocked); formulas below come from web-search extracts of those official
 * pages plus CFTC rule filings, cross-checked against fee fields returned live by the venues' APIs.
 *
 * KALSHI (fee schedule PDF, CFTC filings):
 *   taker fee  = roundUp_to_cent( 0.07   × C × P × (1−P) )                     [VERIFIED: fee schedule + CFTC filings]
 *   maker fee  = roundUp_to_cent( 0.0175 × C × P × (1−P) ) only on series listed with maker fees   [VERIFIED]
 *   e.g. 100 contracts @ $0.50: taker $1.75, maker $0.4375 → $0.44.
 *   Older schedules priced S&P 500 / Nasdaq-100 markets at 0.035 (100 @ $0.30 → $0.74).
 *   API mapping (GET /series/{t}): fee_type ∈ {"quadratic", "quadratic_with_maker_fees",
 *   "quadratic_with_combo_maker_fees"} (survey of all 17,268 series on 2026-12-01; no "flat" type exists today) and
 *   fee_multiplier ∈ {1, 0.5, 0}. We model fee = fee_multiplier × coefficient × C × P × (1−P):
 *     - fee_multiplier scales taker (and maker) fees — 0 = fee-free series (e.g. long-dated KXGREENLAND),
 *       0.5 = half-fee series (many MLB props). Multiplier semantics: third-party sources only [PARTLY UNVERIFIED].
 *     - "quadratic": no maker fee. "quadratic_with_maker_fees": maker coefficient 0.0175.
 *     - "quadratic_with_combo_maker_fees": maker fee = 50% of taker fee (one secondary source) [UNVERIFIED].
 *     - INX/NASDAQ100 series currently report fee_multiplier 1 via the API, i.e. the 0.035 index discount is not
 *       reflected there; we follow the API.
 *   Rounding: the published schedule says "round up to the next cent". Kalshi's fee-rounding doc
 *   (docs.kalshi.com/getting_started/fee_rounding) describes a per-ORDER accumulator across fills that rebates
 *   rounding overpayment, with direct-exchange accounts reportedly rounded to $0.0001. For research we compute the
 *   fee for one order of C contracts rounded up to the cent (conservative: ≤ $0.01 high per order).
 *
 * POLYMARKET (docs.polymarket.com/trading/fees, .../programs/fee-and-rebate-changes-november-2026):
 *   taker fee = C × feeRate × p × (1−p), makers pay 0; rounded to 5 decimals (min 0.00001 USDC).   [VERIFIED formula]
 *   Coefficients changed 2026-11-20 23:59 UTC ("formula stays the same"); economics/crypto/culture/weather mostly
 *   0.01, BTC 5/15-min up/down 0.05, sports 0.05, geopolitics 0. Live Gamma markets expose
 *   feeSchedule {rate, exponent, takerOnly, rebateRate}; the Fed markets show {rate:0.01, exponent:1,
 *   takerOnly:true, rebateRate:0.25} — consistent with the docs at exponent 1.
 *   The `exponent` field: an OLDER Polymarket formula was C × p × rate × (p(1−p))^exponent; the current docs show
 *   no exponent. We use C × rate × (p(1−p))^exponent, which equals the documented formula when exponent = 1 (all
 *   markets observed). Behaviour for exponent ≠ 1 is UNVERIFIED. Rounding mode (half-up vs up) at the 5th decimal
 *   is UNVERIFIED (we round half-up). Whether the fee is taken in shares (buys) or USDC (sells) is UNVERIFIED; we
 *   express it in USD. Taker/maker rebates (tiered, volume ≥ $200k/30d) are ignored (conservative).
 *   Markets with feesEnabled=false (e.g. all 2025 Fed markets) charge 0.
 *   Note: Polymarket US (CFTC-regulated app) has a separate fee schedule; polymarketFeeModel models Polymarket.com
 *   (DeFi/CLOB) only.
 *
 * POLYMARKET US (reports/access.md, from the exchange's published fee schedule, read 2026-12-02):
 *   taker fee = Θ × C × p × (1−p); makers pay 0.
 *   Θ = 0.0695 for every order placed through the API. App/web orders pay by trailing 30-day taker volume:
 *   0.11 (< $10k), 0.10, 0.09, 0.0695 ($250k+). From 2026-11-21 through 2026-12-31 API taker fees earn a 70%
 *   rebate (effective Θ ≈ 0.02085); whether it continues after that date is unknown, and a rebate is a later
 *   credit, not a lower charge at the fill. Rounding of the fee is UNVERIFIED, so no rounding is applied.
 *   The default scenario is therefore the full API coefficient with no rebate (the conservative choice).
 *
 * RE-CHECKED 2026-12-03 against the venues' own pages, fetched directly (docs.kalshi.com/getting_started/fee_rounding.md,
 * docs.polymarket.com/trading/fees.md and changelog/predictions.md), after an independent review
 * (reports/review-engine-fees.md):
 *   - Both venues charge EVERY FILL at its own price (Kalshi: trade fee per fill, rounded up to $0.000001, plus a
 *     per-order rounding accumulator; Polymarket: fee applied at match time). An order that walks several price
 *     levels therefore pays the sum of per-level fees, which is LOWER than the fee at its average price because
 *     p(1−p) is concave. FeeModel.feeOfFills / orderFee implement this; fee() remains the single-price fee.
 *   - Kalshi balances of DIRECT members (accounts opened on kalshi.com, including their API keys) are aligned to
 *     $0.0001, of non-direct (FCM-cleared) members to $0.01. We keep rounding the order's fee up to the cent, so
 *     a direct member's fee is overstated by up to $0.01 per order (conservative).
 *   - Kalshi events can override their series' fee (GET /events/fee_changes, public). The endpoint returned no
 *     overrides at all on 2026-12-03, so none apply to the catalog; this is not re-checked automatically.
 *   - Polymarket.com category coefficients before 2026-11-20 23:59 UTC were HIGHER for Economics (0.05) and Crypto
 *     (0.07) than today's 0.01 (fee page as archived 2026-11-03). Anything priced on trades before that time must
 *     use polymarketTakerRateAt, not the live feeSchedule. Phase 1 assumed the opposite; see the review report.
 *
 * DEPOSITS / WITHDRAWALS / SETTLEMENT (secondary sources unless noted; not modelled in FeeModel):
 *   Kalshi: ACH deposits/withdrawals free; debit-card deposits ~2% fee; some sources cite a $2 withdrawal fee for
 *     card/instant methods [UNVERIFIED]. New deposits may be held 3–30 days. Settlement observed via API: market
 *     KXFEDDECISION-25DEC-H26 expected_expiration 19:05Z, settlement_ts 19:08:51Z (settlement_timer_seconds = 297),
 *     i.e. cash is available minutes after determination.
 *   Polymarket: USDC on Polygon; Polymarket charges no deposit/withdrawal fee, only gas/bridge/on-ramp costs
 *     [UNVERIFIED]. Resolution via UMA optimistic oracle (proposal + ~2h challenge window; disputes can take days).
 *     Observed via Gamma: Oct-2025 Fed decision markets (FOMC statement 18:00Z) had closedTime 21:15–21:19Z, one
 *     bucket 2025-10-31 03:33Z. Winning shares must then be redeemed on-chain.
 */
import type { FeeModel, Level } from "../types.js";
import type { KalshiSeries } from "./kalshi.js";
import type { PolymarketMarket } from "./polymarket.js";

export const FEE_SOURCES: string[] = [
  "https://kalshi.com/docs/kalshi-fee-schedule.pdf (via search extract; direct fetch blocked)",
  "https://docs.kalshi.com/getting_started/fee_rounding (via search extract; direct fetch blocked)",
  "https://www.cftc.gov/filings/orgrules/rule091222kexdcm003.pdf (Kalshi 0.07 general fee formula filing)",
  "https://api.elections.kalshi.com/trade-api/v2/series (live: fee_type / fee_multiplier survey)",
  "https://docs.polymarket.com/trading/fees (via search extract; direct fetch blocked)",
  "https://docs.polymarket.com/programs/fee-and-rebate-changes-november-2026 (via search extract)",
  "https://gamma-api.polymarket.com/events?slug=fed-decision-in-december-20260729232808632 (live feeSchedule)",
  "https://dev.to/polytrage/kalshis-fee-structure-explained-55lg (secondary)",
  "https://defirate.com/prediction-markets/fees/ (secondary: 0.035 index coefficient)",
  "https://www.binance.com/en/square/post/307710476181441 (secondary: history of Polymarket exponent formula)",
];

export const KALSHI_TAKER_COEF = 0.07;
export const KALSHI_MAKER_COEF = 0.0175;

/**
 * Round up to the cent, guarding against float noise (e.g. 1.7500000000000002 → 1.75, not 1.76). The tolerance is
 * one billionth of a dollar, so a fee a fraction of a micro-dollar above a whole cent still rounds UP.
 */
export function ceilCents(x: number): number {
  return x > 0 ? Math.ceil(x * 100 - 1e-7) / 100 : 0;
}

/** Prices outside [0, 1] are not tradable prices; clamp so p(1−p) can never go negative. */
const unitPrice = (p: number) => Math.min(1, Math.max(0, p));

/**
 * Fee for one order given its fills. Uses the venue's per-fill rule when the model has one, otherwise the fee at the
 * order's average price (which overstates a p(1−p) fee when the fills are at different prices).
 */
export function orderFee(model: FeeModel, fills: readonly Level[], role: "taker" | "maker" = "taker"): number {
  const live = fills.filter((f) => f.size > 0);
  if (!live.length) return 0;
  if (model.feeOfFills) return model.feeOfFills(live, role);
  const n = live.reduce((s, f) => s + f.size, 0);
  return model.fee(live.reduce((s, f) => s + f.size * f.price, 0) / n, n, role);
}

/** Unrounded Kalshi fee for C contracts at price P. */
export function kalshiRawFee(price: number, contracts: number, role: "taker" | "maker", feeType = "quadratic_with_maker_fees", multiplier = 1): number {
  const p = unitPrice(price);
  const pq = p * (1 - p);
  const taker = multiplier * KALSHI_TAKER_COEF * contracts * pq;
  if (role === "taker") return taker;
  if (feeType === "quadratic_with_maker_fees") return multiplier * KALSHI_MAKER_COEF * contracts * pq;
  if (feeType === "quadratic_with_combo_maker_fees") return 0.5 * taker;
  return 0; // "quadratic" (and unknown types): no maker fee
}

/** Fee model for a Kalshi series. Accepts a KalshiSeries or the raw {fee_type, fee_multiplier}. */
export function kalshiFeeModel(series: Pick<KalshiSeries, "feeType" | "feeMultiplier"> & { ticker?: string }): FeeModel {
  const { feeType, feeMultiplier } = series;
  const known = ["quadratic", "quadratic_with_maker_fees", "quadratic_with_combo_maker_fees"].includes(feeType);
  return {
    venue: "kalshi",
    fee(price, contracts, role) {
      if (contracts <= 0) return 0;
      return ceilCents(kalshiRawFee(price, contracts, role, feeType, feeMultiplier));
    },
    feeOfFills(fills, role) {
      return ceilCents(fills.reduce((s, f) => s + (f.size > 0 ? kalshiRawFee(f.price, f.size, role, feeType, feeMultiplier) : 0), 0));
    },
    notes:
      `Kalshi ${series.ticker ?? ""} fee_type=${feeType} fee_multiplier=${feeMultiplier}: taker = ceil_cent(${feeMultiplier}×0.07×C×P×(1−P)); ` +
      (feeType === "quadratic_with_maker_fees"
        ? `maker = ceil_cent(${feeMultiplier}×0.0175×C×P×(1−P)). `
        : feeType === "quadratic_with_combo_maker_fees"
          ? "maker = 50% of taker (UNVERIFIED). "
          : "no maker fee. ") +
      "Rounded per order of C contracts (Kalshi's per-order accumulator can make realized fees up to $0.01 lower). " +
      (known ? "" : `UNKNOWN fee_type '${feeType}': modelled as quadratic. `) +
      "fee_multiplier semantics from secondary sources.",
  };
}

export type PolymarketUsFeeScenario = "api" | "api-rebate" | "app-tier1";

/** Taker coefficient Θ for each Polymarket US fee scenario. */
export const POLYMARKET_US_TAKER_COEF: Record<PolymarketUsFeeScenario, number> = {
  api: 0.0695,
  "api-rebate": 0.0695 * 0.3, // 70% API taker rebate, 2026-11-21 to 2026-12-31
  "app-tier1": 0.11, // app/web, under $10k trailing 30-day taker volume
};

/** Fee model for Polymarket US. Default scenario: full API taker coefficient, no rebate. Makers pay 0. */
export function polymarketUsFeeModel(scenario: PolymarketUsFeeScenario = "api"): FeeModel {
  const coef = POLYMARKET_US_TAKER_COEF[scenario];
  if (coef === undefined) throw new Error(`unknown Polymarket US fee scenario '${scenario}'`);
  return {
    venue: "polymarket_us",
    fee(price, contracts, role) {
      if (contracts <= 0 || role === "maker") return 0;
      return coef * contracts * unitPrice(price) * (1 - unitPrice(price));
    },
    feeOfFills(fills, role) {
      return fills.reduce((s, f) => s + this.fee(f.price, f.size, role), 0);
    },
    notes: `Polymarket US taker fee = ${coef} × C × p × (1−p) (scenario '${scenario}'); makers pay 0. Fee rounding UNVERIFIED (none applied).`,
  };
}

/** Polymarket fee rounding: 5 decimals (0.00001 USDC); half-up assumed (UNVERIFIED). */
const round5 = (x: number) => Math.round(Math.round(x * 1e9) / 1e4) / 1e5;

/** Fee model for a Polymarket market from its Gamma fields (feesEnabled, feeSchedule). */
export function polymarketFeeModel(market: Pick<PolymarketMarket, "feesEnabled" | "feeSchedule"> & { question?: string }): FeeModel {
  const fs = market.feeSchedule;
  if (!market.feesEnabled || !fs || !(fs.rate > 0)) {
    return { venue: "polymarket", fee: () => 0, notes: `Polymarket: fees disabled for this market (feesEnabled=${market.feesEnabled}).` };
  }
  const { rate, exponent, takerOnly } = fs;
  return {
    venue: "polymarket",
    fee(price, contracts, role) {
      if (contracts <= 0) return 0;
      if (role === "maker" && takerOnly) return 0;
      return round5(contracts * rate * Math.pow(unitPrice(price) * (1 - unitPrice(price)), exponent));
    },
    feeOfFills(fills, role) {
      return fills.reduce((s, f) => s + this.fee(f.price, f.size, role), 0);
    },
    notes:
      `Polymarket taker fee = C × ${rate} × (p(1−p))^${exponent}, rounded to 5 decimals; makers ${takerOnly ? "pay 0" : "charged same (takerOnly=false)"}. ` +
      `Documented formula is C × feeRate × p × (1−p) (exponent 1)${exponent === 1 ? "" : "; exponent≠1 handling is UNVERIFIED"}. ` +
      "Rebates ignored. Rounding mode and fee currency (shares vs USDC) UNVERIFIED.",
  };
}

/** Polymarket.com changed its category taker coefficients at this instant (changelog entry of 2026-11-20). */
export const POLYMARKET_FEE_CHANGE_TS = Date.UTC(2026, 10, 20, 23, 59);

/**
 * Taker coefficients BEFORE that change, by category, from docs.polymarket.com/trading/fees.md as archived on
 * 2026-11-03 (web.archive.org/web/20261103220623). The changelog lists no change to these categories between
 * Fee Structure V2 (2026-03-30) and 2026-11-20 other than Sports (0.03 → 0.05), so they are applied to that whole
 * period; for dates before the archived copy that is an inference, not something the archive shows.
 */
export const POLYMARKET_TAKER_RATE_BEFORE_CHANGE: Record<string, number> = {
  crypto: 0.07, sports: 0.05, finance: 0.04, politics: 0.04, economics: 0.05, culture: 0.05, weather: 0.05,
  other: 0.05, general: 0.05, mentions: 0.04, tech: 0.04, geopolitics: 0,
};

/**
 * Taker coefficient that applied to a Polymarket.com market at time ts. From the change onward this is the market's
 * live feeSchedule rate; before it, the archived category rate, keyed by the market's Gamma feeType
 * (e.g. "economics_fees"). Throws when the category is unknown rather than guessing. Assumes exponent 1 and that
 * the market's feesEnabled flag was the same then as now.
 */
export function polymarketTakerRateAt(market: Pick<PolymarketMarket, "feesEnabled" | "feeSchedule" | "feeType">, ts: number): number {
  const fs = market.feeSchedule;
  if (!market.feesEnabled || !fs || !(fs.rate > 0)) return 0;
  if (ts >= POLYMARKET_FEE_CHANGE_TS) return fs.rate;
  const category = (market.feeType ?? "").toLowerCase().replace(/_?fees?.*$/, "");
  const rate = POLYMARKET_TAKER_RATE_BEFORE_CHANGE[category];
  if (rate === undefined) throw new Error(`no pre-2026-11-20 Polymarket taker rate known for feeType '${market.feeType}'`);
  return rate;
}
