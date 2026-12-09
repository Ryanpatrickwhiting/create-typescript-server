import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe2_pickem_props", "started");
  const results: Record<string, unknown> = {};

  // 1. PrizePicks public endpoints
  const ppLeagues = await politeFetch("https://api.prizepicks.com/leagues");
  const ppProj = await politeFetch("https://api.prizepicks.com/projections?single_stat=true&per_page=50");
  const ppNba = await politeFetch("https://api.prizepicks.com/projections?league_id=7&per_page=50&single_stat=true");

  results.prizepicks = {
    leagues: {
      status: ppLeagues.status,
      ts: ppLeagues.timestampUtc,
      bytes: ppLeagues.text.length,
      preview: ppLeagues.text.slice(0, 800),
    },
    projections_all: {
      status: ppProj.status,
      ts: ppProj.timestampUtc,
      bytes: ppProj.text.length,
      preview: ppProj.text.slice(0, 1000),
    },
    projections_nba: {
      status: ppNba.status,
      ts: ppNba.timestampUtc,
      bytes: ppNba.text.length,
      count: Array.isArray((ppNba.json as any)?.data) ? (ppNba.json as any).data.length : null,
      preview: ppNba.text.slice(0, 1200),
    },
  };
  console.log(`PrizePicks: leagues=${ppLeagues.status}, all=${ppProj.status}, nba=${ppNba.status}`);

  // 2. Underdog Fantasy public endpoints
  const udV5 = await politeFetch("https://api.underdogfantasy.com/beta/v5/over_under_lines");
  const udV3 = await politeFetch("https://api.underdogfantasy.com/beta/v3/over_under_lines");
  const udLinesCount = Array.isArray((udV5.json as any)?.over_under_lines)
    ? (udV5.json as any).over_under_lines.length
    : null;
  let udSampleLines: unknown[] = [];
  if (udV5.ok && udV5.json && typeof udV5.json === "object") {
    const j = udV5.json as any;
    const appearances = new Map<string, any>();
    for (const a of j.appearances ?? []) appearances.set(a.id, a);
    const players = new Map<string, any>();
    for (const p of j.players ?? []) players.set(p.id, p);
    const games = new Map<string, any>();
    for (const g of j.games ?? []) games.set(g.id, g);

    for (const line of (j.over_under_lines ?? []).slice(0, 25)) {
      const app = appearances.get(line.over_under?.appearance_stat?.appearance_id);
      const pl = app ? players.get(app.player_id) : null;
      const gm = app ? games.get(app.match_id) : null;
      udSampleLines.push({
        id: line.id,
        status: line.status,
        stat_value: line.stat_value,
        stat: line.over_under?.appearance_stat?.stat,
        display_stat: line.over_under?.appearance_stat?.display_stat,
        player: pl ? `${pl.first_name} ${pl.last_name}` : null,
        sport: pl?.sport_id ?? null,
        game: gm?.title ?? null,
        scheduled_at: gm?.scheduled_at ?? null,
        options: (line.options ?? []).map((o: any) => ({
          choice: o.choice,
          payout_multiplier: o.payout_multiplier,
          american_price: o.american_price,
          decimal_price: o.decimal_price,
        })),
      });
    }
    // Save full parsed summary for NBA/NFL matching
    saveJson("probe2-underdog-raw-summary.json", {
      ts: udV5.timestampUtc,
      total_lines: udLinesCount,
      total_players: (j.players ?? []).length,
      total_games: (j.games ?? []).length,
      sports: [...new Set((j.players ?? []).map((p: any) => p.sport_id))],
      sample_lines: udSampleLines,
    });
  }

  results.underdog = {
    v5: {
      status: udV5.status,
      ts: udV5.timestampUtc,
      bytes: udV5.text.length,
      lines_count: udLinesCount,
      sample_lines: udSampleLines.slice(0, 10),
    },
    v3: {
      status: udV3.status,
      ts: udV3.timestampUtc,
      bytes: udV3.text.length,
    },
  };
  console.log(`Underdog: v5=${udV5.status} (${udLinesCount} lines, ${udV5.text.length}B), v3=${udV3.status}`);

  // 3. Sleeper public endpoints
  const sleeperState = await politeFetch("https://api.sleeper.app/v1/state/nba");
  const sleeperPicks = await politeFetch("https://sleeper.com/picks");
  const sleeperContest = await politeFetch("https://api.sleeper.com/picks/v1/contests");
  results.sleeper = {
    state_nba: { status: sleeperState.status, ts: sleeperState.timestampUtc, json: sleeperState.json },
    picks_page: { status: sleeperPicks.status, ts: sleeperPicks.timestampUtc, bytes: sleeperPicks.text.length, preview: sleeperPicks.text.slice(0, 600).replace(/\s+/g, " ") },
    picks_api: { status: sleeperContest.status, ts: sleeperContest.timestampUtc, preview: sleeperContest.text.slice(0, 400) },
  };
  console.log(`Sleeper: state=${sleeperState.status}, page=${sleeperPicks.status}, api=${sleeperContest.status}`);

  // 4. Kalshi player prop series check
  const kSeries = await politeFetch("https://api.elections.kalshi.com/trade-api/v2/series?category=Sports");
  let propSeries: any[] = [];
  if (kSeries.ok && kSeries.json && Array.isArray((kSeries.json as any).series)) {
    propSeries = (kSeries.json as any).series.filter((s: any) =>
      /PTS|REB|AST|TD|PASS|RUSH|REC|3PT|PROP|PLAYER|STRIKE|GOAL|SHOT|YARD|POINT/i.test(
        `${s.ticker} ${s.title}`
      )
    );
  }
  results.kalshi_prop_series = {
    status: kSeries.status,
    ts: kSeries.timestampUtc,
    total_sports_series: Array.isArray((kSeries.json as any)?.series) ? (kSeries.json as any).series.length : null,
    matched_prop_series_count: propSeries.length,
    sample_prop_series: propSeries.slice(0, 30).map((s: any) => ({
      ticker: s.ticker,
      title: s.title,
      fee_type: s.fee_type,
      fee_multiplier: s.fee_multiplier,
    })),
  };
  console.log(`Kalshi Sports series: ${results.kalshi_prop_series ? (results.kalshi_prop_series as any).total_sports_series : 0}, prop matches: ${propSeries.length}`);

  // Check active markets in a couple of Kalshi NBA/NFL player prop series
  const activeKalshiProps: any[] = [];
  for (const s of propSeries.slice(0, 8)) {
    const mRes = await politeFetch(
      `https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${encodeURIComponent(s.ticker)}&status=open&limit=20`
    );
    if (mRes.ok && mRes.json && Array.isArray((mRes.json as any).markets) && (mRes.json as any).markets.length > 0) {
      activeKalshiProps.push({
        series: s.ticker,
        title: s.title,
        count: (mRes.json as any).markets.length,
        ts: mRes.timestampUtc,
        sample: (mRes.json as any).markets.slice(0, 5).map((m: any) => ({
          ticker: m.ticker,
          title: m.title,
          yes_sub_title: m.yes_sub_title,
          yes_bid: m.yes_bid_dollars ?? m.yes_bid,
          yes_ask: m.yes_ask_dollars ?? m.yes_ask,
          volume_24h: m.volume_24h_fp ?? m.volume_24h,
          open_interest: m.open_interest_fp ?? m.open_interest,
        })),
      });
    }
  }
  results.kalshi_active_props = activeKalshiProps;
  console.log(`Kalshi active prop series found: ${activeKalshiProps.length}`);

  saveJson("probe2-pickem-props.json", results);
  logProgress("probe2_pickem_props", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe2_pickem_props", `error_${e.message}`);
  process.exit(1);
});
