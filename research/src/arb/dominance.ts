import type { PairGroup } from "../pairs/catalog.js";
import type { BinaryBook, ContractPair, ContractRef, FeeModel, Venue } from "../types.js";
import { buyLadder, LadderWalker, pairInverted, round6, sidesFor, type ArbOptions, type Direction } from "./engine.js";
import { orderFee } from "../venues/fees.js";

type Side = "YES" | "NO";
type Payout = 0 | 1;
export interface Quote {
  book: BinaryBook;
  fee: FeeModel;
}
interface Source extends Quote {
  ref: ContractRef;
  side: Side;
}
export interface PayoffState {
  name: string;
  /** One entry per logical leg, in purchase order. */
  payoffs: Payout[];
  /** Absent for a possible state. Excluded rows are still priced at the chosen fill. */
  excludedReason?: string;
  /** A coverage gap opens as soon as any of these venues supplies part of the basket. */
  possibleIfVenueUsed?: Venue[];
}
export interface Structure {
  legs: { label: string; sources: Source[] }[];
  states: PayoffState[];
  settlesAt: number;
}

export function settlementStates(structure: Structure, usedVenues: ReadonlySet<Venue>) {
  return structure.states.map(({ name, payoffs, excludedReason, possibleIfVenueUsed }) => {
    if (payoffs.length !== structure.legs.length) throw new Error(`Payoff row has wrong number of legs: ${name}`);
    if (possibleIfVenueUsed && !possibleIfVenueUsed.some((venue) => usedVenues.has(venue))) {
      excludedReason ??= "The fill uses only venues with exhaustive bucket sets.";
    }
    return { name, payoffPerUnit: payoffs.reduce<number>((sum, pays) => sum + pays, 0), excludedReason };
  });
}

type Outcomes = ReturnType<typeof settlementStates>;
export function guaranteedPayoff(outcomes: Outcomes): number {
  const possible = outcomes.filter((row) => row.excludedReason === undefined);
  if (!possible.length) throw new Error("A structure needs at least one possible state");
  return Math.min(...possible.map((row) => row.payoffPerUnit));
}

function pairMatrix(pair: ContractPair, a: Quote, b: Quote, sideA: Side, sideB: Side, implication?: ContractPair["dominance"]): Structure {
  const states: PayoffState[] = [];
  for (const resultA of ["YES", "NO"] as const) {
    for (const resultB of ["YES", "NO"] as const) {
      const consistent = pairInverted(pair) ? resultA !== resultB : resultA === resultB;
      if (!implication && !consistent) continue;
      const impossible = implication && (implication.implies === "a_implies_b"
        ? resultA === "YES" && resultB === "NO"
        : resultB === "YES" && resultA === "NO");
      states.push({
        name: `${pair.a.venue} ${resultA} / ${pair.b.venue} ${resultB}`,
        payoffs: [resultA === sideA ? 1 : 0, resultB === sideB ? 1 : 0],
        excludedReason: impossible ? implication.excludedState : undefined,
      });
    }
  }
  return {
    settlesAt: pair.settlesAt, states,
    legs: [
      { label: pair.a.label, sources: [{ ref: pair.a, side: sideA, ...a }] },
      { label: pair.b.label, sources: [{ ref: pair.b, side: sideB, ...b }] },
    ],
  };
}

export function pairStructure(pair: ContractPair, direction: Direction, a: Quote, b: Quote): Structure {
  const sides = sidesFor(direction, pairInverted(pair));
  return pairMatrix(pair, a, b, sides.a, sides.b);
}

export function dominanceStructure(pair: ContractPair, a: Quote, b: Quote): Structure {
  if (!pair.dominance) throw new Error(`No declared implication for ${pair.id}`);
  const forward = pair.dominance.implies === "a_implies_b";
  return pairMatrix(pair, a, b, forward ? "NO" : "YES", forward ? "YES" : "NO", pair.dominance);
}

export const NO_LISTED_BUCKET = "no listed bucket resolves YES";
export interface BucketQuotes {
  pair: ContractPair;
  a: Quote;
  b: Quote;
}
/**
 * Buy YES on every bucket of a group, routing each leg to the cheaper venue as the walk proceeds.
 * With `onlyExhaustive`, legs may only use venues whose full bucket set is exhaustive for the group
 * (`group.exhaustive[venue] === true`), so a cheaper quote on a non-exhaustive venue cannot remove the guarantee.
 * Returns null in that mode when some bucket has no exhaustive venue.
 */
export function bucketSetStructure(group: PairGroup, buckets: BucketQuotes[]): Structure;
export function bucketSetStructure(group: PairGroup, buckets: BucketQuotes[], opts: { onlyExhaustive: true }): Structure | null;
export function bucketSetStructure(group: PairGroup, buckets: BucketQuotes[], opts: { onlyExhaustive?: boolean } = {}): Structure | null {
  if (!group.mutuallyExclusive || !group.pairIds.length) throw new Error(`Expected mutually exclusive buckets in ${group.name}`);
  const byId = new Map(buckets.map((bucket) => [bucket.pair.id, bucket]));
  const members = group.pairIds.map((id) => {
    const bucket = byId.get(id);
    if (!bucket) throw new Error(`Missing bucket ${id} from ${group.name}`);
    return bucket;
  });
  const legs = members.map(({ pair, a, b }) => {
    let sources: Source[] = [{ ...a, ref: pair.a, side: "YES" }, { ...b, ref: pair.b, side: pairInverted(pair) ? "NO" : "YES" }];
    if (opts.onlyExhaustive) sources = sources.filter((s) => group.exhaustive[s.ref.venue] === true);
    // Stable tie break: prefer a venue that covers off-grid outcomes at the same price.
    sources.sort((x, y) => Number(group.exhaustive[y.ref.venue] === true) - Number(group.exhaustive[x.ref.venue] === true));
    return { label: pair.id, sources };
  });
  if (legs.some((leg) => !leg.sources.length)) return null;
  const states: PayoffState[] = legs.map((leg, i) => ({
    name: leg.label, payoffs: legs.map((_, j) => i === j ? 1 : 0),
  }));
  const venues = new Set(legs.flatMap((leg) => leg.sources.map((s) => s.ref.venue)));
  const nonExhaustive = [...venues].filter((venue) => group.exhaustive[venue] !== true);
  if (!group.allBucketsIncluded || nonExhaustive.length) {
    states.push({
      name: NO_LISTED_BUCKET, payoffs: legs.map(() => 0),
      possibleIfVenueUsed: group.allBucketsIncluded ? nonExhaustive : undefined,
    });
  }
  return { legs, states, settlesAt: Math.max(...members.map(({ pair }) => pair.settlesAt)) };
}

/** Sensitivity analysis for incomplete coverage. Keep the zero row and its loss in the result. */
export function assumeListedWinner(structure: Structure): Structure {
  return { ...structure, states: structure.states.map((state) => state.name === NO_LISTED_BUCKET
    ? { ...state, excludedReason: "Conditional on a listed bucket resolving YES." } : state) };
}

interface OrderFill {
  ref: ContractRef;
  side: Side;
  contracts: number;
  premium: number;
  fees: number;
  vwap: number;
  levelsUsed: number;
}
export interface StructureFill {
  contracts: number;
  premium: number;
  fees: number;
  guaranteedPayoff: number;
  netProfit: number;
  netReturn: number;
  annualizedReturn: number | null;
  daysToSettlement: number;
  legs: { label: string; vwap: number; levelsUsed: number; orders: OrderFill[] }[];
  states: (Outcomes[number] & { payoff: number; netProfit: number })[];
}

interface Order {
  source: Source;
  walk: LadderWalker;
}
function cheapest(orders: Order[]): Order | undefined {
  let price = Infinity;
  let best: Order | undefined;
  for (const order of orders) {
    const next = order.walk.nextPrice();
    if (next !== undefined && next < price) {
      price = next;
      best = order;
    }
  }
  return best;
}

export function evaluateStructure(structure: Structure, opts: Pick<ArbOptions, "maxContracts" | "step" | "now"> = {}): StructureFill | null {
  const { maxContracts = Infinity, step = Infinity } = opts;
  const orders = structure.legs.map((leg) => leg.sources.map((source) => ({
    source, walk: new LadderWalker(buyLadder(source.book, source.side)),
  })));
  if (!orders.length) return null;
  const now = opts.now ?? Math.max(...orders.flat().map(({ source }) => source.book.ts));
  const daysToSettlement = (structure.settlesAt - now) / 86_400_000;
  const usedVenues = new Set<Venue>();
  let outcomes: Outcomes = [];
  let floor = 0;
  let contracts = 0;
  let best: StructureFill | null = null;
  while (contracts < maxContracts) {
    const next: Order[] = [];
    let qty = Math.min(step, maxContracts - contracts);
    const previousVenueCount = usedVenues.size;
    for (const leg of orders) {
      const order = cheapest(leg);
      if (!order) return best;
      next.push(order);
      qty = Math.min(qty, order.walk.remainingAtLevel());
      usedVenues.add(order.source.ref.venue);
    }
    if (usedVenues.size !== previousVenueCount) {
      outcomes = settlementStates(structure, usedVenues);
      floor = guaranteedPayoff(outcomes);
    }
    // Subtract in leg order, including the engine's initial six-decimal edge check.
    const edge = next.reduce((remaining, order) => remaining - order.walk.nextPrice()!, floor);
    if (qty <= 1e-9 || edge <= 0 || (contracts === 0 && round6(edge) <= 0)) break;
    for (const order of next) order.walk.take(qty);
    contracts += qty;

    const premiums = orders.map((leg) => leg.reduce((sum, { walk }) => sum + walk.cost, 0));
    const orderFees = orders.map((leg) => leg.map(({ source, walk }) =>
      walk.filled > 0 ? orderFee(source.fee, walk.fills()) : 0));
    const fees = orderFees.flat().reduce((sum, fee) => sum + fee, 0);
    const profitAt = (payoff: number) => premiums.reduce((rest, cost) => rest - cost, payoff) - fees;
    const netProfit = profitAt(floor * contracts);
    if (!(netProfit > (best?.netProfit ?? 0))) continue;
    const premium = premiums.reduce((sum, cost) => sum + cost, 0);
    const netReturn = netProfit / (premium + fees);
    best = {
      contracts, premium, fees, guaranteedPayoff: floor, netProfit, netReturn, daysToSettlement,
      annualizedReturn: daysToSettlement > 1 / 24 ? netReturn * 365 / daysToSettlement : null,
      legs: orders.map((leg, i) => ({
        label: structure.legs[i].label, vwap: premiums[i] / contracts,
        levelsUsed: leg.reduce((count, { walk }) => count + walk.levelsUsed(), 0),
        orders: leg.flatMap(({ source, walk }, j) => walk.filled > 0 ? [{
          ref: source.ref, side: source.side, contracts: walk.filled, premium: walk.cost,
          fees: orderFees[i][j], vwap: walk.cost / walk.filled, levelsUsed: walk.levelsUsed(),
        }] : []),
      })),
      states: outcomes.map((row) => {
        const payoff = row.payoffPerUnit * contracts;
        return { ...row, payoff, netProfit: profitAt(payoff) };
      }),
    };
  }
  return best;
}
