import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

function kalshiFee(p: number, n: number, mult = 1): number {
  return Math.ceil(mult * 0.07 * n * p * (1 - p) * 100) / 100;
}

function novigFee(p: number, n: number, coeff: number): number {
  // Exact to $0.00001 per docs.novig.com/fees.md
  return Math.round(coeff * n * p * (1 - p) * 100000) / 100000;
}

async function main() {
  logProgress("probe_novig_v2", "started");

  // 1. Read list-markets.md to verify exact filter param names + check data.novig.com index.json
  const listMktsDoc = await politeFetch("https://docs.novig.com/api-reference/catalog/list-markets.md");
  const getBookDoc = await politeFetch("https://docs.novig.com/api-reference/catalog/get-the-order-book.md");
  const cdnIndex = await politeFetch("https://data.novig.com/reporting/trade-data/index.json");

  console.log("Novig docs:", listMktsDoc.status, getBookDoc.status, "CDN index:", cdnIndex.status);
  let latestDate: string | null = null;
  let cdnPreview: string | null = null;
  if (cdnIndex.ok && cdnIndex.json) {
    const dates = (cdnIndex.json as any).dates ?? [];
    latestDate = dates[dates.length - 1] ?? null;
    console.log(`Novig CDN dates count=${dates.length}, latest=${latestDate}`);
    if (latestDate) {
      const mktCsv = await politeFetch(
        `https://data.novig.com/reporting/trade-data/${latestDate}/markets.csv`
      );
      cdnPreview = mktCsv.text.slice(0, 1500);
      console.log(`Novig CDN ${latestDate}/markets.csv: status=${mktCsv.status}, bytes=${mktCsv.text.length}`);
    }
  }

  // 2. Fetch Novig MONEY markets directly using marketType=MONEY (and check query param from list-markets.md)
  const moneyMktsRes = await politeFetch(
    "https://api.novig.com/v3/public/catalog/markets?marketType=MONEY&limit=100"
  );
  const moneyMkts = Array.isArray((moneyMktsRes.json as any)?.items)
    ? (moneyMktsRes.json as any).items
    : [];
  console.log(`Novig marketType=MONEY: status=${moneyMktsRes.status}, count=${moneyMkts.length}`);
  if (moneyMkts.length > 0) {
    console.log("  Sample marketType values:", [...new Set(moneyMkts.map((m: any) => m.marketType))].slice(0, 10));
  }

  // Also test filtering by league + marketType, or event detail endpoint /v3/public/catalog/events/{id}
  const nbaEventsRes = await politeFetch("https://api.novig.com/v3/public/catalog/events?league=NBA&limit=25");
  const nhlEventsRes = await politeFetch("https://api.novig.com/v3/public/catalog/events?league=NHL&limit=25");
  const nflEventsRes = await politeFetch("https://api.novig.com/v3/public/catalog/events?league=NFL&limit=25");

  const allEvents = [
    ...((nbaEventsRes.json as any)?.items ?? []),
    ...((nhlEventsRes.json as any)?.items ?? []),
    ...((nflEventsRes.json as any)?.items ?? []),
  ];
  const eventMap = new Map<string, any>();
  for (const e of allEvents) eventMap.set(e.eventId, e);

  // Check if /v3/public/catalog/events/{id} returns markets!
  let singleEventSample: unknown = null;
  const upcomingGames = allEvents
    .filter((e) => (e.status === "OPEN_PREGAME" || e.status === "OPEN_INGAME") && (e.description ?? "").includes("@"))
    .sort((a, b) => a.startsTs - b.startsTs);

  if (upcomingGames.length > 0) {
    const ev0 = await politeFetch(`https://api.novig.com/v3/public/catalog/events/${upcomingGames[0].eventId}`);
    singleEventSample = { status: ev0.status, keys: ev0.json ? Object.keys(ev0.json as any) : [], preview: ev0.text.slice(0, 1000) };
    console.log(`Single event ${upcomingGames[0].description}: keys=${JSON.stringify((singleEventSample as any).keys)}`);
  }

  // Fetch Kalshi open game markets for NBA, NHL, NFL
  const kalshiByLeague: Record<string, any[]> = {};
  for (const [lg, ser] of [["NBA", "KXNBAGAME"], ["NHL", "KXNHLGAME"], ["NFL", "KXNFLGAME"]] as const) {
    const r = await politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${ser}&status=open&limit=100`);
    kalshiByLeague[lg] = Array.isArray((r.json as any)?.markets) ? (r.json as any).markets : [];
  }

  // Try matching MONEY markets from moneyMkts (filtered to actual MONEY markets) OR from event detail
  const actualMoney = moneyMkts.filter((m: any) => m.marketType === "MONEY");
  console.log(`Actual MONEY markets in response: ${actualMoney.length}`);

  // Also test snake_case query param if camelCase was ignored
  let moneyBySnake: any[] = [];
  if (actualMoney.length === 0) {
    const r2 = await politeFetch("https://api.novig.com/v3/public/catalog/markets?market_type=MONEY&limit=100");
    moneyBySnake = Array.isArray((r2.json as any)?.items) ? (r2.json as any).items : [];
    console.log(`Novig market_type=MONEY: count=${moneyBySnake.length}, types=${[...new Set(moneyBySnake.map((x: any) => x.marketType))].slice(0, 8)}`);
  }

  const candidateMoney = actualMoney.length > 0 ? actualMoney : moneyBySnake.filter((m: any) => m.marketType === "MONEY");

  // Also extract query param names from list-markets.md
  const paramMatches = [...listMktsDoc.text.matchAll(/`([a-zA-Z0-9_]+)`/g)].map((m) => m[1]);
  console.log("list-markets.md code tokens:", [...new Set(paramMatches)].slice(0, 30).join(", "));

  saveJson("probe-novig-v2-diag.json", {
    list_markets_md: listMktsDoc.text,
    get_book_md: getBookDoc.text,
    cdn_index: cdnIndex.json,
    cdn_latest_markets_preview: cdnPreview,
    single_event_sample: singleEventSample,
    candidate_money_count: candidateMoney.length,
    candidate_money_sample: candidateMoney.slice(0, 10),
    upcoming_games_sample: upcomingGames.slice(0, 15),
  });
  logProgress("probe_novig_v2_diag", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_novig_v2_diag", `error_${e.message}`);
  process.exit(1);
});
