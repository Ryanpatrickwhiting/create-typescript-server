import { EX, K, PublicData, iso } from "./public.js";
import type { TapePrint } from "./rules.js";
import type { Side } from "../makertaker/rules.js";

export function print(raw: string, id: string, price: string, qty: string, taker: Side | null): TapePrint {
  const time = Date.parse(raw), subMs = Number((raw.match(/\.(\d+)/)?.[1] ?? "").padEnd(9, "0").slice(3, 9));
  if (!id || !Number.isFinite(time) || !price.trim() || !(Number(price) >= 0 && Number(price) <= 1) || !(Number(qty) > 0) || !Number.isFinite(+qty))
    throw Error("Invalid public tape print");
  return { time, subMs, id, yesPrice: Number(price), size: Number(qty), taker };
}
interface KTrade {
  trade_id: string;
  ticker: string;
  yes_price_dollars: string;
  count_fp: string;
  taker_side: string;
  created_time: string;
  is_block_trade?: boolean;
}

export async function kalshiTape(h: PublicData, ticker: string, lo: number, hi: number) {
  const q = new URLSearchParams({ ticker, limit: "1000", min_ts: String(Math.floor(lo / 1000)), max_ts: String(Math.ceil(hi / 1000) + 1) });
  const ids = new Map<string, TapePrint>(), seen = new Set<string>();
  for (;;) {
    const { body } = await h.json<{
      trades: KTrade[];
      cursor: string;
    }>(K + "/markets/trades?" + q);
    if (!Array.isArray(body.trades) || typeof body.cursor !== "string")
      throw Error("Invalid Kalshi tape page");
    for (const t of body.trades) {
      if (t.ticker !== ticker || !["yes", "no"].includes(t.taker_side))
        throw Error("Invalid Kalshi ticker/taker side");
      if (t.is_block_trade)
        continue;
      const p = print(t.created_time, t.trade_id, t.yes_price_dollars, t.count_fp, t.taker_side === "yes" ? "YES" : "NO");
      if (p.time >= lo && p.time < hi)
        ids.set(p.id, p);
    }
    if (!body.cursor)
      break;
    if (seen.has(body.cursor))
      throw Error("Repeated trade cursor");
    seen.add(body.cursor);
    q.set("cursor", body.cursor);
  }
  return [...ids.values()].sort((a, b) => a.time - b.time || a.subMs - b.subMs);
}
const eastern = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });

export function tradeDate(ts: number) {
  const parts = Object.fromEntries(eastern.formatToParts(ts).map(p => [p.type, p.value]));
  const day = Date.UTC(+parts.year, +parts.month - 1, +parts.day + (+parts.hour >= 17 ? 1 : 0));
  return iso(day).slice(0, 10).replaceAll("-", "");
}

export function tapeDates(lo: number, hi: number) {
  const day = (ts: number) => { const d = tradeDate(ts); return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6)); };
  const dates: string[] = [];
  for (let t = day(lo); t <= day(hi - 1); t += 86400000)
    dates.push(iso(t).slice(0, 10).replaceAll("-", ""));
  return dates;
}

export async function usTape(h: PublicData, date: string, slugs: Set<string>, lo: number, hi: number) {
  const url = EX + "/files/time-and-sales/" + date + "-time-and-sales.csv";
  return h.get(url, async (r) => {
    if (!r.body)
      throw Error("Empty US tape");
    const reader = r.body.getReader(), dec = new TextDecoder();
    let tail = "", header = "", rows = 0, first = Infinity, last = -Infinity, directional = false;
    const prints: {
      slug: string;
      trade: TapePrint;
    }[] = [];
    function line(s: string) {
      s = s.trimEnd();
      if (!s)
        return;
      if (!header) {
        header = s;
        const base = "Transaction Time,Symbol,Last Price,Last Quantity";
        directional = s === base + ",Taker Side";
        if (!directional && s !== base)
          throw Error("Unknown US tape columns: " + s);
        return;
      }
      rows++;
      const [stamp, symbol, price, qty, ...rest] = s.split(",");
      const time = Date.parse(stamp);
      const direction = directional ? rest[0]?.toUpperCase() : null;
      if (rest.length !== Number(directional) || !qty || !symbol || !Number.isFinite(time) ||
        (directional && direction !== "YES" && direction !== "NO"))
        throw Error("Invalid or ambiguous US tape record");
      first = Math.min(first, time);
      last = Math.max(last, time);
      if (slugs.has(symbol) && time >= lo && time < hi)
        prints.push({ slug: symbol, trade: print(stamp, date + "#" + rows, price, qty, direction as Side | null) });
    }
    for (;;) {
      const { done, value } = await reader.read();
      if (done)
        break;
      const lines = (tail + dec.decode(value, { stream: true })).split("\n");
      tail = lines.pop()!;
      lines.forEach(line);
    }
    line(tail + dec.decode());
    if (!header)
      throw Error("Missing tape header");
    return { date, url, header, rows, first: rows ? first : null, last: rows ? last : null, takerSide: directional, prints };
  });
}
