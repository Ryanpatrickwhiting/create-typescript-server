/**
 * Fetch what the gas lead-lag study needs (read-only, public endpoints, one request at a time):
 *   - every settled weekly Kalshi gas event (series KXAAAGASW, settles on AAA's national average for regular each Monday),
 *     its settlement value, and hourly bid/ask candles of the strikes nearest the previous Monday's value;
 *   - daily settlement bars of the front-month RBOB gasoline future (Yahoo RB=F).
 *
 *   npx tsx scripts/leadlag-gas/fetch.ts [--out ../../research-ideas-data/leadlag-gas] [--strikes 12] [--gap 450]
 *
 * Resumable: one JSON file per event; rerun to continue.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getCandles, getEventMarkets, listSettledEvents } from "../../src/venues/kalshi.js";
import { getYahooBars } from "../../src/sources/yahoo.js";

const { values } = parseArgs({ options: { out: { type: "string", default: "../../research-ideas-data/leadlag-gas" }, strikes: { type: "string", default: "12" }, gap: { type: "string", default: "450" }, series: { type: "string", default: "KXAAAGASW" } } });
const out = path.resolve(values.out);
const dir = path.join(out, values.series);
mkdirSync(dir, { recursive: true });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gap = Number(values.gap);
const nStrikes = Number(values.strikes);

const events = (await listSettledEvents(values.series)).sort((a, b) => (a.strikeDate ?? 0) - (b.strikeDate ?? 0));
console.log(`${values.series}: ${events.length} settled events`);
let prevValue: number | undefined;
let fetched = 0;
for (const [i, ev] of events.entries()) {
  const file = path.join(dir, `${ev.eventTicker}.json`);
  if (existsSync(file)) {
    const have = JSON.parse(readFileSync(file, "utf8")) as { value?: number; allStrikes: number[]; markets: unknown[] };
    prevValue = have.value ?? prevValue;
    // Refetch when an earlier run kept fewer strikes than this one asks for (a ladder cut off on one side cannot
    // show where it crosses 50% after a large move, which loses exactly the weeks that matter).
    if (have.markets.length >= Math.min(nStrikes, have.allStrikes.length)) continue;
  }
  await pause(gap);
  const markets = (await getEventMarkets(ev.eventTicker)).filter((m) => m.raw.strike_type === "greater" && Number.isFinite(Number(m.raw.floor_strike)));
  if (!markets.length) {
    console.log(`${ev.eventTicker}: no threshold markets`);
    continue;
  }
  const value = Number(markets.find((m) => m.raw.expiration_value !== undefined && m.raw.expiration_value !== "")?.raw.expiration_value);
  const open = Math.min(...markets.map((m) => m.openTime ?? Infinity));
  const close = Math.max(...markets.map((m) => m.closeTime ?? 0));
  // Centre on the previous event's value (known before this event opened); the first event uses its own strikes' middle.
  const strikes = markets.map((m) => Number(m.raw.floor_strike)).sort((a, b) => a - b);
  const centre = prevValue ?? strikes[strikes.length >> 1];
  const chosen = markets.slice().sort((a, b) => Math.abs(Number(a.raw.floor_strike) - centre) - Math.abs(Number(b.raw.floor_strike) - centre)).slice(0, nStrikes);
  const rows = [];
  for (const m of chosen) {
    await pause(gap);
    const series = m.ticker.split("-")[0];
    let bars: Awaited<ReturnType<typeof getCandles>> = [];
    try {
      bars = await getCandles(series, m.ticker, open, close, 60);
    } catch (e) {
      console.log(`  ${m.ticker}: candles failed: ${(e as Error).message.slice(0, 100)}`);
    }
    rows.push({ ticker: m.ticker, strike: Number(m.raw.floor_strike), result: m.result, volume: m.volume, candles: bars.map((b) => [b.ts, b.bidClose ?? null, b.askClose ?? null, b.volume ?? 0]) });
    fetched++;
  }
  writeFileSync(file, JSON.stringify({ event: ev.eventTicker, value: Number.isFinite(value) ? value : null, open, close, centre, allStrikes: strikes, markets: rows }));
  if (Number.isFinite(value)) prevValue = value;
  if (i % 10 === 0) console.log(`${new Date().toISOString()} ${i + 1}/${events.length} ${ev.eventTicker} value ${value} strikes ${chosen.length} (${fetched} candle requests so far)`);
}

const rbFile = path.join(out, "RB=F-1d.json");
const bars = await getYahooBars("RB=F", "1d", Date.UTC(2023, 7, 1), Date.now());
writeFileSync(rbFile, JSON.stringify(bars));
console.log(`RB=F daily bars ${bars.length}: ${new Date(bars[0].ts).toISOString()} .. ${new Date(bars.at(-1)!.ts).toISOString()} last close ${bars.at(-1)!.close}`);
console.log("DONE");
