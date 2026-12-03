/**
 * Alert on fee-adjusted fills against public order books. Run from research/ with npm run watch.
 * Covers Kalshi vs international Polymarket and Kalshi vs Polymarket US pairs (ALL_PAIRS). Polymarket US legs use
 * the fee scenario in PMUS_FEE_SCENARIO (default: full API taker fee, no rebate). Alert only; it never trades.
 */
import { spawn } from "node:child_process";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ALL_PAIRS } from "../pairs/all.js";
import type { BinaryBook, ContractPair, ContractRef, FeeModel } from "../types.js";
import * as kalshi from "../venues/kalshi.js";
import * as polymarket from "../venues/polymarket.js";
import * as polymarketUs from "../venues/polymarketUs.js";
import { findArb, type ArbFill } from "./engine.js";
import { feeModelFor } from "./scan.js";

type WatchVenue = "kalshi" | "polymarket" | "polymarket_us";
type WatchRef = ContractRef & { venue: WatchVenue };
type WatchPair = ContractPair & { a: WatchRef; b: WatchRef };
type Candidate = ArbFill & { annualizedReturn: number };
type LastAlert = { time: number; netProfit: number };

export function eligiblePair(pair: ContractPair): pair is WatchPair {
  const supported = (ref: ContractRef) => ref.venue === "kalshi" || ref.venue === "polymarket" || ref.venue === "polymarket_us";
  return supported(pair.a) && supported(pair.b) && pair.resolution !== "materially_different";
}

export function meetsThresholds(fill: ArbFill, minProfit: number, minAnnualized: number): fill is Candidate {
  return fill.netProfit >= minProfit && fill.annualizedReturn !== null && fill.annualizedReturn >= minAnnualized;
}

export function canAlert(previous: LastAlert | undefined, netProfit: number, now: number, cooldownMs: number): boolean {
  return !previous || now - previous.time >= cooldownMs || netProfit >= 1.5 * previous.netProfit;
}

export function buildAlertRecord(pair: ContractPair, fill: Candidate, time: number) {
  function leg(ref: ContractRef, side: "YES" | "NO", vwap: number) {
    const { venue, marketId, label } = ref;
    return { venue, marketId, side, label, description: `Buy ${side} on ${venue} for "${label}" (${marketId})`, vwap };
  }
  return {
    time: new Date(time).toISOString(),
    pairId: pair.id,
    topic: pair.topic,
    direction: fill.direction,
    legA: leg(pair.a, fill.legA.side, fill.vwapA),
    legB: leg(pair.b, fill.legB.side, fill.vwapB),
    contracts: fill.contracts,
    capital: fill.cost + fill.fees,
    fees: fill.fees,
    netProfit: fill.netProfit,
    netReturn: fill.netReturn,
    annualizedReturn: fill.annualizedReturn,
    daysToSettlement: fill.daysToSettlement,
    settlesAt: new Date(pair.settlesAt).toISOString(),
    resolution: pair.resolution,
    resolutionDifferences: [...pair.resolutionDifferences],
  };
}

type AlertRecord = ReturnType<typeof buildAlertRecord>;
const percent = (ratio: number) => `${(100 * ratio).toFixed(2)}%`;
const dollars = (amount: number) => `$${amount.toFixed(2)}`;

function headline(r: AlertRecord): string {
  return `${r.pairId} | net ${dollars(r.netProfit)} | annualized ${percent(r.annualizedReturn)} | capital ${dollars(r.capital)}`;
}

function printAlert(r: AlertRecord) {
  console.log([
    `${r.time}  ${headline(r)}`,
    `  ${r.topic} / ${r.direction} / ${r.contracts} contracts`,
    `  A: ${r.legA.description} at VWAP $${r.legA.vwap.toFixed(4)}`,
    `  B: ${r.legB.description} at VWAP $${r.legB.vwap.toFixed(4)}`,
    `  Fees ${dollars(r.fees)} | net return ${percent(r.netReturn)} | settlement ${r.settlesAt} (${r.daysToSettlement.toFixed(2)} days)`,
    `  Resolution: ${r.resolution}`,
    ...r.resolutionDifferences.map((caveat) => `    - ${caveat}`),
  ].join("\n"));
}

function notify(summary: string) {
  if (process.platform !== "win32") return;
  // Pass the summary as data, keeping the PowerShell command independent of the catalog text.
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $icon = New-Object System.Windows.Forms.NotifyIcon
    try {
      $icon.Icon = [System.Drawing.SystemIcons]::Information
      $icon.Visible = $true
      $icon.ShowBalloonTip(4000, 'Market alert', $env:WATCH_ALERT_TEXT, [System.Windows.Forms.ToolTipIcon]::Info)
      Start-Sleep -Seconds 5
    } finally { $icon.Dispose() }`;
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, WATCH_ALERT_TEXT: summary }, windowsHide: true, stdio: "ignore", timeout: 10_000,
  });
  child.on("error", () => {}); // Desktop delivery is best effort.
}

function options() {
  const { values } = parseArgs({ options: {
    interval: { type: "string", default: "30" },
    "max-skew": { type: "string", default: "5000" },
    "min-profit": { type: "string", default: "20" },
    "min-annualized": { type: "string", default: "0.15" },
    cooldown: { type: "string", default: "15" },
    log: { type: "string", default: "data/alerts.log" },
    "no-notify": { type: "boolean" },
    once: { type: "boolean" },
  } });
  function numeric(flag: keyof typeof values) {
    const raw = values[flag];
    const n = Number(raw);
    if (typeof raw !== "string" || !raw.trim() || !Number.isFinite(n)) throw new Error(`--${flag} requires a finite number`);
    return n;
  }
  const intervalMs = numeric("interval") * 1000;
  const cooldownMs = numeric("cooldown") * 60_000;
  const maxSkewMs = numeric("max-skew");
  if (intervalMs < 1 || intervalMs > 2_147_483_647) throw new Error("--interval exceeds the supported timer range (1 to 2147483647 ms)");
  if (cooldownMs < 0 || !Number.isFinite(cooldownMs)) throw new Error("--cooldown must be a nonnegative duration");
  if (maxSkewMs < 0) throw new Error("--max-skew must be nonnegative");
  if (!values.log.trim()) throw new Error("--log requires a file path");
  return {
    intervalMs, cooldownMs, maxSkewMs, minProfit: numeric("min-profit"), minAnnualized: numeric("min-annualized"),
    log: values.log, notify: !values["no-notify"], once: values.once,
  };
}

const marketKey = (ref: ContractRef) => `${ref.venue}:${ref.marketId}`;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

async function batch(venue: WatchVenue, ids: string[], errors: string[]) {
  const books = new Map<string, BinaryBook>();
  try {
    let rows: BinaryBook[];
    if (venue === "polymarket_us") {
      // No batch endpoint: one request per market, so these books trail the others by up to a few seconds.
      const r = await polymarketUs.getBooks(ids);
      rows = r.books;
      for (const e of r.errors) errors.push(`${venue}:${e.slug} ${e.message}`);
    } else {
      rows = venue === "kalshi" ? await kalshi.getBooks(ids) : await polymarket.getBooks(ids);
    }
    for (const book of rows) books.set(book.marketId, book);
    if (venue !== "polymarket_us") for (const id of ids) if (!books.has(id)) errors.push(`${venue}:${id} missing from book batch`);
  } catch (error) {
    errors.push(`${venue} book batch: ${message(error)}`);
  }
  return books;
}

async function main() {
  const opts = options();
  const pairs = ALL_PAIRS.filter(eligiblePair);
  const refs = new Map<string, WatchRef>();
  for (const pair of pairs) for (const ref of [pair.a, pair.b]) refs.set(marketKey(ref), ref);
  const ids: Record<WatchVenue, string[]> = { kalshi: [], polymarket: [], polymarket_us: [] };
  for (const ref of refs.values()) ids[ref.venue].push(ref.marketId);
  const lastAlerts = new Map<string, LastAlert>();
  do {
    const start = Date.now();
    const errors: string[] = [];
    // Warm the scanner's fee cache (and retry failed lookups) before taking time-sensitive book snapshots.
    const fees = new Map<string, FeeModel>();
    await Promise.all([...refs].map(async ([key, ref]) => {
      try {
        fees.set(key, await feeModelFor(ref));
      } catch (error) {
        errors.push(`${key} fee model: ${message(error)}`);
      }
    }));
    const [kBooks, pBooks, uBooks] = await Promise.all([
      batch("kalshi", ids.kalshi, errors), batch("polymarket", ids.polymarket, errors), batch("polymarket_us", ids.polymarket_us, errors),
    ]);
    const books = { kalshi: kBooks, polymarket: pBooks, polymarket_us: uBooks };
    let evaluated = 0, candidates = 0, sent = 0;
    for (const pair of pairs) {
      const a = books[pair.a.venue].get(pair.a.marketId), b = books[pair.b.venue].get(pair.b.marketId);
      const fa = fees.get(marketKey(pair.a)), fb = fees.get(marketKey(pair.b));
      if (!a || !b || !fa || !fb) continue;
      try {
        const fills = findArb(pair, a, b, fa, fb, { maxSkewMs: opts.maxSkewMs });
        evaluated++;
        for (const fill of fills) {
          if (!meetsThresholds(fill, opts.minProfit, opts.minAnnualized)) continue;
          candidates++;
          const key = `${pair.id}:${fill.direction}`;
          const now = Date.now();
          if (!canAlert(lastAlerts.get(key), fill.netProfit, now, opts.cooldownMs)) continue;
          const record = buildAlertRecord(pair, fill, now);
          await mkdir(dirname(opts.log), { recursive: true });
          await appendFile(opts.log, JSON.stringify(record) + "\n", "utf8");
          lastAlerts.set(key, { time: now, netProfit: fill.netProfit });
          sent++;
          printAlert(record);
          if (opts.notify) notify(headline(record));
        }
      } catch (error) {
        errors.push(`${pair.id}: ${message(error)}`);
      }
    }
    for (const error of errors) console.error(`  ! ${error}`);
    console.log(`${new Date().toISOString()} evaluated=${evaluated}/${pairs.length} kalshi=${kBooks.size}/${ids.kalshi.length} ` +
      `polymarket=${pBooks.size}/${ids.polymarket.length} polymarket_us=${uBooks.size}/${ids.polymarket_us.length} candidates=${candidates} alerts=${sent} errors=${errors.length}`);
    if (opts.once) return;
    await sleep(Math.max(0, start + opts.intervalMs - Date.now()));
  } while (true);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(message(error));
    process.exitCode = 1;
  });
}
