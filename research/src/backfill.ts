/**
 * Backfill historical bars for a research slice into the local DB.
 *   npx tsx src/backfill.ts --slice fed-dec [--days 60]
 * Series ids: kalshi:<ticker>, polymarket:<yesTokenId>, yahoo:<symbol>, fred:<id>, coinbase:<product>.
 */
import { pathToFileURL } from "node:url";
import { upsertBars } from "./lib/db.js";
import * as kalshi from "./venues/kalshi.js";
import * as poly from "./venues/polymarket.js";
import { getYahooBars, yahooEarliestStart, type YahooInterval } from "./sources/yahoo.js";
import { getFredSeries } from "./sources/fred.js";
import { getCoinbaseCandles, type CoinbaseGranularity } from "./sources/coinbase.js";

export interface SliceSpec {
  kalshiEvents: { series: string; event: string }[];
  polymarketSlugs: string[];
  yahoo: { symbol: string; interval: YahooInterval }[];
  fred: string[];
  coinbase: { product: string; granularity: CoinbaseGranularity }[];
}

export const SLICES: Record<string, SliceSpec> = {
  "fed-jan": {
    kalshiEvents: [{ series: "KXFEDDECISION", event: "KXFEDDECISION-27JAN" }],
    polymarketSlugs: ["fed-decision-in-january-20260729233815502"],
    yahoo: [],
    fred: [],
    coinbase: [],
  },
  "fed-dec": {
    kalshiEvents: [{ series: "KXFEDDECISION", event: "KXFEDDECISION-26DEC" }],
    polymarketSlugs: ["fed-decision-in-december-20260729232808632"],
    yahoo: [
      { symbol: "ZT=F", interval: "5m" },
      { symbol: "ZT=F", interval: "1m" },
      { symbol: "ES=F", interval: "5m" },
      { symbol: "ZQ=F", interval: "5m" },
    ],
    fred: ["DGS2"],
    coinbase: [],
  },
};

function arg(name: string, dflt?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
}

async function step(label: string, fn: () => Promise<number>): Promise<void> {
  const t0 = Date.now();
  try {
    const n = await fn();
    console.log(`${label}: ${n} bars (${Date.now() - t0}ms)`);
  } catch (e) {
    console.log(`${label}: FAILED ${(e as Error).message}`);
  }
}

export async function backfillSlice(spec: SliceSpec, days: number): Promise<void> {
  const end = Date.now();
  const start = end - days * 86_400_000;

  for (const { series, event } of spec.kalshiEvents) {
    for (const m of await kalshi.getEventMarkets(event)) {
      const sid = `kalshi:${m.ticker}`;
      await step(`${sid} 1m`, async () => upsertBars(sid, 60, await kalshi.getCandles(series, m.ticker, start, end, 1)));
      await step(`${sid} 60m`, async () => upsertBars(sid, 3600, await kalshi.getCandles(series, m.ticker, end - 400 * 86_400_000, end, 60)));
    }
  }
  for (const slug of spec.polymarketSlugs) {
    const ev = await poly.getEventBySlug(slug);
    if (!ev) throw new Error(`polymarket event not found: ${slug}`);
    for (const m of ev.markets) {
      if (!m.yesTokenId) continue;
      const sid = `polymarket:${m.yesTokenId}`;
      await step(`polymarket ${m.groupItemTitle ?? m.question} 1m`, async () => upsertBars(sid, 60, await poly.getPriceHistory(m.yesTokenId!, start, end, 1)));
      await step(`polymarket ${m.groupItemTitle ?? m.question} 60m`, async () =>
        upsertBars(sid, 3600, await poly.getPriceHistory(m.yesTokenId!, end - 400 * 86_400_000, end, 60)),
      );
    }
  }
  for (const { symbol, interval } of spec.yahoo) {
    const earliest = yahooEarliestStart(interval, end) ?? start;
    const s = Math.max(start, earliest);
    const secs = { "1m": 60, "2m": 120, "5m": 300, "15m": 900, "60m": 3600, "1d": 86400 }[interval];
    await step(`yahoo:${symbol} ${interval}`, async () => upsertBars(`yahoo:${symbol}`, secs, await getYahooBars(symbol, interval, s, end)));
  }
  for (const id of spec.fred) {
    await step(`fred:${id}`, async () => upsertBars(`fred:${id}`, 86400, await getFredSeries(id)));
  }
  for (const { product, granularity } of spec.coinbase) {
    await step(`coinbase:${product} ${granularity}s`, async () =>
      upsertBars(`coinbase:${product}`, granularity, await getCoinbaseCandles(product, granularity, start, end)),
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const name = arg("slice", "fed-dec")!;
  const full = SLICES[name];
  if (!full) throw new Error(`unknown slice ${name}; known: ${Object.keys(SLICES).join(", ")}`);
  // --only kalshi,polymarket,yahoo,fred,coinbase restricts which sources are fetched.
  const only = arg("only")?.split(",");
  const pick = <K extends keyof SliceSpec>(k: K, src: string): SliceSpec[K] => (!only || only.includes(src) ? full[k] : ([] as unknown as SliceSpec[K]));
  const spec: SliceSpec = {
    kalshiEvents: pick("kalshiEvents", "kalshi"),
    polymarketSlugs: pick("polymarketSlugs", "polymarket"),
    yahoo: pick("yahoo", "yahoo"),
    fred: pick("fred", "fred"),
    coinbase: pick("coinbase", "coinbase"),
  };
  await backfillSlice(spec, Number(arg("days", "60")));
}
