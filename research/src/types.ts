/** Shared types. All timestamps are UTC epoch milliseconds. All prices are probabilities/dollars in [0,1] for binaries. */

/** "polymarket" is the international exchange (Polygon CLOB); "polymarket_us" is the separate CFTC-regulated US exchange. */
export type Venue = "kalshi" | "polymarket" | "polymarket_us" | "predictit";

/** One price level: price in dollars (0..1 for binaries) and size in contracts/shares. */
export interface Level {
  price: number;
  size: number;
}

/**
 * Order book for the YES side of a binary contract, normalized across venues.
 * yesBids: best (highest) first. yesAsks: best (lowest) first.
 * Kalshi publishes YES bids and NO bids; a NO bid at p is a YES ask at 1-p.
 */
export interface BinaryBook {
  venue: Venue;
  marketId: string; // Kalshi ticker, Polymarket YES token id, Polymarket US market slug, PredictIt contract id
  ts: number;
  yesBids: Level[];
  yesAsks: Level[];
}

/** A point in a time series. */
export interface Point {
  ts: number;
  value: number;
}

/** A bar with optional bid/ask closes (prediction markets) or OHLC (traditional). */
export interface Bar {
  ts: number; // bar END time, UTC ms (convention: value is known at ts)
  open?: number;
  high?: number;
  low?: number;
  close: number;
  bidClose?: number;
  askClose?: number;
  volume?: number;
}

/** Reference to a binary contract on a venue. */
export interface ContractRef {
  venue: Venue;
  /** Kalshi market ticker | Polymarket YES clob token id | Polymarket US market slug | PredictIt contract id */
  marketId: string;
  /** Kalshi series ticker (needed for candlesticks) | Polymarket condition id | Polymarket US event slug | PredictIt market id */
  groupId?: string;
  label: string;
  /** If true, the YES of this contract corresponds to the NO of the paired contract. */
  inverted?: boolean;
}

/** Result of comparing resolution rules for a matched pair. */
export type ResolutionMatch = "identical" | "equivalent_with_caveats" | "materially_different";

/** A cross-venue match of binary contracts that should resolve on the same outcome. */
export interface ContractPair {
  id: string;
  topic: "fed" | "cpi" | "jobs" | "crypto" | "equity_index" | "politics" | "other";
  a: ContractRef;
  b: ContractRef;
  /** Settlement / expected payout time, UTC ms. Used for annualizing returns. */
  settlesAt: number;
  resolution: ResolutionMatch;
  /** Why these are a match and every known way they could resolve differently. */
  rationale: string;
  resolutionDifferences: string[];
  /** Implication between the venues' native YES outcomes and the reason for excluding its counterexample. */
  dominance?: { implies: "a_implies_b" | "b_implies_a"; excludedState: string };
  /**
   * Directions that are NOT arbitrage because a plausible resolution difference makes BOTH legs lose
   * (e.g. barrier markets where Polymarket triggers on a single Binance 1-minute wick but Kalshi uses the
   * spike-resistant BRTI index: holding Kalshi YES + Polymarket NO loses both legs on a Binance-only wick).
   * findArb skips these unless ArbOptions.includeUnsafe is set.
   */
  unsafeDirections?: ("yesA_noB" | "noA_yesB")[];
}

/** Fee model: fee in dollars for filling `contracts` at `price` as taker or maker. */
export interface FeeModel {
  venue: Venue;
  fee(price: number, contracts: number, role: "taker" | "maker"): number;
  /**
   * Fee for ONE order filled at several prices. Venues charge every fill at its own price, so this is the sum over
   * fills (rounded once per order where the venue rounds), not the fee at the order's average price.
   */
  feeOfFills?(fills: readonly Level[], role: "taker" | "maker"): number;
  /** Human-readable source/assumptions. */
  notes: string;
}
