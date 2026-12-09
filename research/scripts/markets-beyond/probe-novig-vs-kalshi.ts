import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

function kalshiTakerFee(price: number, contracts: number, mult = 1): number {
  return Math.ceil(mult * 0.07 * contracts * price * (1 - price) * 100) / 100;
}

function novigTakerFee(price: number, contracts: number, coeff: number): number {
  // Verify exact formula from fees.md; standard quadratic coeff * p * (1 - p) * qty
  return coeff * contracts * price * (1 - price);
}

async function main() {
  logProgress("probe_novig_vs_kalshi", "started");

  // 1. Read Novig fees, public-data overview, event lifecycle
  const feesDoc = await politeFetch("https://docs.novig.com/api/concepts/fees.md");
  const feesDoc2 = await politeFetch("https://docs.novig.com/fees.md");
  const pubDataDoc = await politeFetch("https://docs.novig.com/public-data/overview.md");
  const pubTradesDoc = await politeFetch("https://docs.novig.com/public-data/trades.md");
  const lifecycleDoc = await politeFetch("https://docs.novig.com/api/concepts/event-lifecycle.md");
  const leaguesRes = await politeFetch("https://api.novig.com/v3/public/types/leagues");
  const marketTypesRes = await politeFetch("https://api.novig.com/v3/public/types/markets");

  console.log("Novig docs:", {
    fees: feesDoc.status,
    fees2: feesDoc2.status,
    pubData: pubDataDoc.status,
    pubTrades: pubTradesDoc.status,
    lifecycle: lifecycleDoc.status,
  });

  // 2. Fetch Novig open events across major leagues (NBA, NHL, NFL, NCAAB)
  const novigEventsAll: any[] = [];
  for (const league of ["NBA", "NHL", "NFL", "NCAAB"]) {
    const r = await politeFetch(
      `https://api.novig.com/v3/public/catalog/events?league=${league}&limit=50`
    );
    const items = Array.isArray((r.json as any)?.items) ? (r.json as any).items : [];
    console.log(`Novig ${league} events: status=${r.status}, count=${items.length}`);
    for (const it of items) novigEventsAll.push(it);
  }

  // Filter for OPEN_PREGAME or OPEN_LIVE events starting soon
  const nowMs = Date.now();
  const soonEvents = novigEventsAll
    .filter((e) => (e.status === "OPEN_PREGAME" || e.status === "OPEN_LIVE") && e.startsTs)
    .sort((a, b) => a.startsTs - b.startsTs);

  console.log(`Novig open upcoming/live events: ${soonEvents.length}`);
  for (const e of soonEvents.slice(0, 15)) {
    console.log(`  [${e.league}] ${e.description} (${e.status}) starts=${new Date(e.startsTs).toISOString()}`);
  }

  // 3. Fetch Kalshi open game markets for NBA, NHL, NFL
  const kalshiSeries = ["KXNBAGAME", "KXNHLGAME", "KXNFLGAME"];
  const kalshiMarketsBySeries: Record<string, any[]> = {};
  for (const s of kalshiSeries) {
    const r = await politeFetch(
      `https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${s}&status=open&limit=100`
    );
    const mkts = Array.isArray((r.json as any)?.markets) ? (r.json as any).markets : [];
    kalshiMarketsBySeries[s] = mkts;
    console.log(`Kalshi ${s}: status=${r.status}, count=${mkts.length}`);
  }

  // Helper to normalize team names for matching
  function norm(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  // 4. For up to 12 soonest NBA/NHL/NFL Novig events, fetch Novig MONEY market and match Kalshi
  const targetEvents = soonEvents
    .filter((e) => ["NBA", "NHL", "NFL"].includes(e.league))
    .slice(0, 12);

  const comparisons: any[] = [];
  for (const ev of targetEvents) {
    // Get Novig markets for this event
    const mRes = await politeFetch(
      `https://api.novig.com/v3/public/catalog/markets?eventId=${encodeURIComponent(ev.eventId)}&limit=50`
    );
    const mkts = Array.isArray((mRes.json as any)?.items) ? (mRes.json as any).items : [];
    const moneyMkt = mkts.find((m: any) => m.marketType === "MONEY" || m.marketType === "MONEYLINE" || /money/i.test(m.marketType ?? ""));
    if (!moneyMkt) {
      console.log(`  No MONEY market for ${ev.description} (types: ${[...new Set(mkts.map((x: any) => x.marketType))].slice(0, 8).join(",")})`);
      continue;
    }

    // Match Kalshi market for the same game
    const kSeries = ev.league === "NBA" ? "KXNBAGAME" : ev.league === "NHL" ? "KXNHLGAME" : "KXNFLGAME";
    const kCandidates = kalshiMarketsBySeries[kSeries] ?? [];
    // Split Novig description "Away @ Home"
    const parts = (ev.description ?? "").split("@").map((s: string) => s.trim());
    if (parts.length !== 2) continue;
    const [awayFull, homeFull] = parts;
    const awayLast = norm(awayFull).split(" ").pop() ?? "";
    const homeLast = norm(homeFull).split(" ").pop() ?? "";
    const awayFirst = norm(awayFull).split(" ")[0] ?? "";
    const homeFirst = norm(homeFull).split(" ")[0] ?? "";

    // Find matching Kalshi event markets (2 binary markets per game: one for away, one for home)
    const matchedKalshi = kCandidates.filter((km: any) => {
      const t = norm(`${km.title ?? ""} ${km.subtitle ?? ""} ${km.yes_sub_title ?? ""}`);
      const hasAway = t.includes(awayLast) || t.includes(awayFirst);
      const hasHome = t.includes(homeLast) || t.includes(homeFirst);
      // Also check close/expected_expiration within 48h of Novig startsTs
      const kExp = km.expected_expiration_time ? Date.parse(km.expected_expiration_time) : 0;
      const timeOk = !kExp || Math.abs(kExp - ev.startsTs) < 48 * 3600 * 1000;
      return hasAway && hasHome && timeOk;
    });

    if (matchedKalshi.length === 0) {
      console.log(`  No Kalshi match for [${ev.league}] ${ev.description}`);
      continue;
    }

    // Fetch Novig book + Kalshi orderbooks simultaneously (different hosts!)
    const km0 = matchedKalshi[0];
    const km1 = matchedKalshi[1] ?? null;

    const [novigBook, kalshiBook0] = await Promise.all([
      politeFetch(`https://api.novig.com/v3/public/catalog/markets/${moneyMkt.marketId}/book`),
      politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${km0.ticker}/orderbook`),
    ]);
    let kalshiBook1 = null;
    if (km1) {
      kalshiBook1 = await politeFetch(
        `https://api.elections.kalshi.com/trade-api/v2/markets/${km1.ticker}/orderbook`
      );
    }
    const novigTrades = await politeFetch(
      `https://api.novig.com/v3/public/catalog/markets/${moneyMkt.marketId}/trades?limit=10`
    );

    const skewMs = Math.abs(Date.parse(novigBook.timestampUtc) - Date.parse(kalshiBook0.timestampUtc));

    comparisons.push({
      league: ev.league,
      event: ev.description,
      status: ev.status,
      startsUtc: new Date(ev.startsTs).toISOString(),
      skewMs,
      novig: {
        marketId: moneyMkt.marketId,
        marketType: moneyMkt.marketType,
        voids: moneyMkt.voids,
        fee: moneyMkt.fee,
        volume: moneyMkt.volume,
        openInterest: moneyMkt.openInterest,
        outcomes: moneyMkt.outcomes,
        bookStatus: novigBook.status,
        bookTs: novigBook.timestampUtc,
        book: novigBook.json,
        tradesStatus: novigTrades.status,
        tradesSample: Array.isArray((novigTrades.json as any)?.items)
          ? (novigTrades.json as any).items.slice(0, 5)
          : novigTrades.json,
      },
      kalshi: [
        {
          ticker: km0.ticker,
          title: km0.title,
          yes_sub_title: km0.yes_sub_title,
          yes_bid: km0.yes_bid_dollars ?? km0.yes_bid,
          yes_ask: km0.yes_ask_dollars ?? km0.yes_ask,
          volume_24h: km0.volume_24h_fp ?? km0.volume_24h,
          bookStatus: kalshiBook0.status,
          bookTs: kalshiBook0.timestampUtc,
          book: kalshiBook0.json,
        },
        ...(km1 && kalshiBook1
          ? [
              {
                ticker: km1.ticker,
                title: km1.title,
                yes_sub_title: km1.yes_sub_title,
                yes_bid: km1.yes_bid_dollars ?? km1.yes_bid,
                yes_ask: km1.yes_ask_dollars ?? km1.yes_ask,
                volume_24h: km1.volume_24h_fp ?? km1.volume_24h,
                bookStatus: kalshiBook1.status,
                bookTs: kalshiBook1.timestampUtc,
                book: kalshiBook1.json,
              },
            ]
          : []),
      ],
    });
    console.log(`  MATCHED [${ev.league}] ${ev.description} (skew=${skewMs}ms, N_vol=${moneyMkt.volume}, K_tickers=${matchedKalshi.map((x: any) => x.ticker).join(",")})`);
  }

  saveJson("probe-novig-vs-kalshi.json", {
    fees_md: feesDoc.text,
    fees2_md: feesDoc2.text,
    public_data_overview_md: pubDataDoc.text,
    public_data_trades_md: pubTradesDoc.text,
    event_lifecycle_md: lifecycleDoc.text,
    leagues: leaguesRes.json,
    market_types: marketTypesRes.json,
    comparisons,
  });
  logProgress("probe_novig_vs_kalshi", `ok_matched_${comparisons.length}_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_novig_vs_kalshi", `error_${e.message}`);
  process.exit(1);
});
