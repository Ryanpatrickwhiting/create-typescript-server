/**
 * Kalshi vs Polymarket US crypto price contracts, matched strike by strike (public, read-only endpoints).
 *
 * Both venues list "price at or above K at time T" and "price within [L, U] at time T" contracts settled on the
 * simple average of the 60 CF Benchmarks real-time-index prices of the last minute before T:
 *   Kalshi (KXBTCD rules_primary, read 2026-12-03): "If the simple average of the sixty seconds of CF Benchmarks'
 *     Bitcoin Real-Time Index (BRTI) before 5 PM EST is above 56999.99 at 5 PM EST on Dec 3, 2026, then the market
 *     resolves to Yes."
 *   Polymarket US (market description, read 2026-12-03): "in the last minute before 5:00PM ET on Dec 3, 2026, 60 BRTI
 *     prices are collected. The official and final value is the simple average of these prices, rounded to the
 *     nearest 2 decimal places. The market settles to Yes if the settlement value is greater than or equal to $59,250."
 * A pair is matched only when symbol, T and the strike (or both range bounds) are equal.
 *
 * Residual difference: Polymarket US rounds the average to 2 decimals before comparing; Kalshi's text compares the
 * average with K minus one price step and does not say it rounds. An average inside (K - step, K - step/2) would pay
 * Kalshi YES and Polymarket US NO. For BTC that window is half a cent wide.
 */
import { fetchJson } from "../lib/http.js";
import * as kalshi from "../venues/kalshi.js";
import { POLYMARKET_US_BASE } from "../venues/polymarketUs.js";
import { kalshiFeeModel } from "../venues/fees.js";
import type { ContractPair, FeeModel } from "../types.js";

export interface CryptoLeg {
  id: string;
  group: string;
  label: string;
  /** Listed best bid / ask of the YES side at fetch time (undefined when absent). */
  bid?: number;
  ask?: number;
  /** Fixing time T, UTC ms. */
  t: number;
  kind: "above" | "range";
  /** above: YES when the settlement value is at or above lo. range: YES when it is within [lo, hi]. */
  lo: number;
  hi?: number;
  symbol: string;
}

/** Kalshi series per symbol. */
export const KALSHI_CRYPTO_SERIES: Record<string, { above: string; range: string }> = {
  btc: { above: "KXBTCD", range: "KXBTC" },
  eth: { above: "KXETHD", range: "KXETH" },
  sol: { above: "KXSOLD", range: "KXSOLE" },
  xrp: { above: "KXXRPD", range: "KXXRP" },
};

const n = (x: unknown) => (x === undefined || x === null || x === "" ? undefined : Number(x));

/** Smallest price step implied by a Kalshi strike as published: "56999.99" -> 0.01, "0.8399" -> 0.0001, "57000" -> 1. */
export function tickOf(raw: unknown): number {
  const d = (String(raw).split(".")[1] ?? "").length;
  return d === 0 ? 1 : 10 ** -d;
}

/** Strikes are compared at 1e-5 (XRP strikes carry 4-5 decimals; comparing in cents once matched 0.84 with 0.85). */
const units = (x: number) => Math.round(x * 1e5);
export const legKey = (l: CryptoLeg) => `${l.symbol}|${l.kind}|${l.t}|${units(l.lo)}|${l.hi === undefined ? "" : units(l.hi)}`;

/** A Kalshi market row (from /events?with_nested_markets=true) as a leg, or null if it is not a strike/range market. */
export function kalshiLeg(m: Record<string, unknown>, symbol: string, kind: "above" | "range", series: string, eventTitle: string): CryptoLeg | null {
  if (m.status !== "active" || m.close_time == null) return null;
  const base = {
    id: String(m.ticker), group: series, label: `${eventTitle} — ${m.yes_sub_title}`, bid: n(m.yes_bid_dollars) || undefined, ask: n(m.yes_ask_dollars) || undefined,
    t: Date.parse(String(m.close_time)), symbol,
  };
  // "greater": YES when the average is above floor_strike, i.e. at or above floor_strike plus one price step.
  if (kind === "above" && m.strike_type === "greater" && m.floor_strike != null) return { ...base, kind, lo: Number(m.floor_strike) + tickOf(m.floor_strike) };
  if (kind === "range" && m.strike_type === "between" && m.floor_strike != null && m.cap_strike != null)
    return { ...base, kind, lo: Number(m.floor_strike), hi: Number(m.cap_strike) };
  return null;
}

/** A Polymarket US market row (from /v1/events) as a leg, or null. */
export function polymarketUsLeg(m: Record<string, any>, eventSlug: string, eventTitle: string): CryptoLeg | null {
  const t = m.assetPriceTerms;
  if (!t || !m.active || m.closed || m.status !== "MARKET_STATUS_OPEN" || t.indexSymbol == null || !t.windowEnd) return null;
  const base = {
    id: String(m.slug), group: eventSlug, label: `${eventTitle} — ${m.title}`, bid: n(m.bestBidQuote?.value), ask: n(m.bestAskQuote?.value),
    t: Date.parse(t.windowEnd), symbol: String(t.asset?.symbol ?? "").toLowerCase(),
  };
  if (t.marketType === "ASSET_PRICE_MARKET_TYPE_ABOVE_BELOW" && t.strike?.value != null) return { ...base, kind: "above", lo: Number(t.strike.value) };
  if (t.marketType === "ASSET_PRICE_MARKET_TYPE_RANGE" && t.rangeLower?.value != null && t.rangeUpper?.value != null)
    return { ...base, kind: "range", lo: Number(t.rangeLower.value), hi: Number(t.rangeUpper.value) };
  return null;
}

export async function fetchPolymarketUsLegs(symbols: string[]): Promise<CryptoLeg[]> {
  const legs: CryptoLeg[] = [];
  for (let offset = 0; ; offset += 100) {
    const r = await fetchJson<{ events?: Record<string, any>[] }>(`${POLYMARKET_US_BASE}/v1/events?limit=100&offset=${offset}&active=true&closed=false&categories=crypto`);
    const page = r.events ?? [];
    for (const e of page)
      for (const m of e.markets ?? []) {
        const leg = polymarketUsLeg(m, String(e.slug), String(e.title));
        if (leg && symbols.includes(leg.symbol)) legs.push(leg);
      }
    if (page.length < 100) break;
  }
  return legs;
}

export async function fetchKalshiLegs(symbols: string[]): Promise<{ legs: CryptoLeg[]; fees: Map<string, FeeModel> }> {
  const legs: CryptoLeg[] = [];
  const fees = new Map<string, FeeModel>();
  for (const symbol of symbols) {
    const s = KALSHI_CRYPTO_SERIES[symbol];
    if (!s) continue;
    for (const [kind, series] of [["above", s.above], ["range", s.range]] as const) {
      fees.set(series, kalshiFeeModel(await kalshi.getSeries(series)));
      let cursor = "";
      do {
        const r = await fetchJson<{ events?: Record<string, any>[]; cursor?: string }>(
          `${kalshi.KALSHI_BASE}/events?series_ticker=${series}&status=open&with_nested_markets=true&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        for (const e of r.events ?? [])
          for (const m of e.markets ?? []) {
            const leg = kalshiLeg(m, symbol, kind, series, String(e.title));
            if (leg) legs.push(leg);
          }
        cursor = r.cursor ?? "";
      } while (cursor);
    }
  }
  return { legs, fees };
}

export interface CryptoMatch { k: CryptoLeg; p: CryptoLeg }

/** Pairs with equal symbol, kind, fixing time and strike(s). */
export function matchLegs(kalshiLegs: CryptoLeg[], pmusLegs: CryptoLeg[]): CryptoMatch[] {
  const index = new Map(kalshiLegs.map((l) => [legKey(l), l]));
  const out: CryptoMatch[] = [];
  for (const p of pmusLegs) {
    const k = index.get(legKey(p));
    if (k) out.push({ k, p });
  }
  return out;
}

/** The matched pair as an engine ContractPair (a = Kalshi, b = Polymarket US; same YES outcome). */
export function matchAsPair({ k, p }: CryptoMatch): ContractPair {
  return {
    id: `dyn-${p.id}`,
    topic: "crypto",
    a: { venue: "kalshi", marketId: k.id, groupId: k.group, label: k.label },
    b: { venue: "polymarket_us", marketId: p.id, groupId: p.group, label: p.label },
    settlesAt: p.t,
    resolution: "equivalent_with_caveats",
    rationale: "Same CF Benchmarks index, same 60-second averaging window, same strike.",
    resolutionDifferences: ["Polymarket US rounds the average to 2 decimals before comparing; Kalshi's text does not say it rounds (window of half a price step)."],
  };
}
