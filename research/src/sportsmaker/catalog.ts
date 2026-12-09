import { K, U, PublicData, iso } from "./public.js";
interface Team {
  name?: string;
  abbreviation?: string;
  displayAbbreviation?: string;
  alias?: string;
  league?: string;
}

export interface USMarket {
  slug: string;
  marketType: string;
  sportsMarketType: string;
  sportsMarketTypeV2: string;
  status: string;
  description: string;
  contractTermsUrl: string;
  gameStartTime: string;
  question: string;
  active: boolean;
  closed: boolean;
  marketSides?: {
    long: boolean;
    description: string;
    team?: Team;
  }[];
  line?: number;
}
interface USEvent {
  id: string;
  slug: string;
  title: string;
  seriesSlug: string;
  startTime: string;
  teams?: Team[];
  markets?: USMarket[];
}

export interface USGame {
  slug: string;
  league: string;
  title: string;
  teams: Team[];
  start: string;
  markets: USMarket[];
}
interface Market {
  ticker: string;
  status: string;
  yes_sub_title: string;
  rules_primary: string;
  rules_secondary: string;
  floor_strike?: number;
  cap_strike?: number;
  close_time: string;
}
interface KEvent {
  event_ticker: string;
  title: string;
  series_ticker: string;
  category: string;
  markets: Market[];
  product_metadata?: {
    competition?: string;
    competition_scope?: string;
  };
}

export interface KGame {
  event: string;
  series: string;
  league: string;
  title: string;
  markets: Market[];
}

export interface Series {
  ticker: string;
  title: string;
  contract_terms_url: string;
  fee_type: string;
  fee_multiplier: number;
}

function compactMarket(m: USMarket): USMarket {
  return { slug: m.slug, marketType: m.marketType, sportsMarketType: m.sportsMarketType, sportsMarketTypeV2: m.sportsMarketTypeV2,
    status: m.status, description: m.description, contractTermsUrl: m.contractTermsUrl, gameStartTime: m.gameStartTime, question: m.question,
    active: m.active, closed: m.closed, line: m.line, marketSides: (m.marketSides ?? []).map(s => ({ long: s.long, description: s.description,
      team: s.team ? { name: s.team.name, abbreviation: s.team.abbreviation, league: s.team.league } : undefined })) };
}
// The list-of-events endpoint projects representative markets even when multiple marketTypes are requested.
// The market listing supplies the actual line ladder. Join only to the exact fixture slug and scheduled time.

export async function attachLines(h: PublicData, games: USGame[], since?: number) {
  const bySlug = new Map(games.map(g => [g.slug, g]));
  const known = new Set(games.flatMap(g => g.markets.map(m => m.slug))), pages = new Set<string>();
  const limit = 500;
  for (let offset = 0;; offset += limit) {
    const order = since === undefined ? "id" : "updated_at";
    const { body } = await h.json<{
      markets: (USMarket & {
        id: string;
        updatedAt: string;
      })[];
    }>(U + "/v1/markets?active=true&closed=false&categories=sports&marketTypes=spreads&marketTypes=totals&orderBy=" + order + "&orderDirection=desc&limit=" + limit + "&offset=" + offset);
    if (!Array.isArray(body.markets))
      throw Error("Missing US line markets");
    const key = body.markets.map(m => m.id).join(",");
    if (pages.has(key))
      throw Error("US line page repeated");
    pages.add(key);
    for (const m of body.markets) {
      if (known.has(m.slug) || !m.active || m.closed || m.status !== "MARKET_STATUS_OPEN" ||
        !/_(?:full_game|full_time|match)_(?:spread|total|handicap)$/.test(m.sportsMarketType))
        continue;
      const id = /^[^-]+-(.+?-\d{4}-\d\d-\d\d)-/.exec(m.slug)?.[1], g = id && bySlug.get(id);
      if (g && Date.parse(g.start) === Date.parse(m.gameStartTime)) {
        g.markets.push(compactMarket(m));
        known.add(m.slug);
      }
    }
    if (body.markets.length < limit || (since !== undefined && body.markets.every(m => Date.parse(m.updatedAt) < since)))
      break;
  }
}

export async function usGames(h: PublicData, since?: number) {
  const games = new Map<string, USGame>();
  const pages = new Set<string>();
  const limit = since === undefined ? 40 : 300;
  for (let offset = 0;; offset += limit) {
    const order = since === undefined ? "id" : "updated_at";
    const { body } = await h.json<{
      events: (USEvent & {
        updatedAt: string;
      })[];
    }>(U + "/v1/events?categories=sports&active=true&closed=false&orderBy=" + order + "&orderDirection=desc&marketTypes=moneyline&marketTypes=drawable_outcome&marketTypes=spreads&marketTypes=totals&limit=" + limit + "&offset=" + offset);
    if (!Array.isArray(body.events))
      throw Error("Missing US events");
    const key = body.events.map(e => e.id).join(",");
    if (pages.has(key))
      throw Error("US listing page repeated");
    pages.add(key);
    for (const e of body.events) {
      const teams = (e.teams ?? []).map(({ name, abbreviation, displayAbbreviation, alias, league }) => ({ name, abbreviation, displayAbbreviation, alias, league }));
      const markets = (e.markets ?? []).filter(m => m.active && !m.closed && m.status === "MARKET_STATUS_OPEN" &&
        (["moneyline", "drawable_outcome"].includes(m.marketType) && /winner|to_advance/.test(m.sportsMarketType) ||
          ["spreads", "totals"].includes(m.marketType) && /_(?:full_game|full_time|match)_(?:spread|total|handicap)$/.test(m.sportsMarketType))).map(compactMarket);
      if (markets.length)
        games.set(e.slug, { slug: e.slug, league: teams[0]?.league ?? e.seriesSlug, title: e.title, teams,
          start: markets[0].gameStartTime || e.startTime, markets });
    }
    if (body.events.length < limit || (since !== undefined && body.events.every(e => Date.parse(e.updatedAt) < since)))
      return [...games.values()];
  }
}

export async function kalshiGames(h: PublicData, since?: number) {
  const games = new Map<string, KGame>();
  const seen = new Set<string>();
  let cursor = "";
  do {
    const updated = since === undefined ? "" : "&min_updated_ts=" + Math.floor(since / 1000);
    const { body } = await h.json<{
      events: KEvent[];
      cursor: string;
    }>(K + "/events?status=open&with_nested_markets=true&limit=200" + updated + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    if (!Array.isArray(body.events) || typeof body.cursor !== "string")
      throw Error("Missing Kalshi events/cursor");
    for (const e of body.events) {
      if (e.category !== "Sports" || !(/GAME|MATCH|FIGHT|BOXING|SPREAD|TOTAL/.test(e.series_ticker) || /game|match|fight/i.test(e.product_metadata?.competition_scope ?? "")))
        continue;
      const markets = e.markets.filter(m => m.status === "active").map(({ ticker, status, yes_sub_title, rules_primary, rules_secondary, floor_strike, cap_strike, close_time }) => ({ ticker, status, yes_sub_title, rules_primary, rules_secondary, floor_strike, cap_strike, close_time }));
      if (markets.length)
        games.set(e.event_ticker, { event: e.event_ticker, series: e.series_ticker, league: e.product_metadata?.competition ?? "", title: e.title, markets });
    }
    cursor = body.cursor;
    if (cursor && seen.has(cursor))
      throw Error("Kalshi listing cursor repeated");
    seen.add(cursor);
  } while (cursor);
  return [...games.values()];
}

export async function seriesList(h: PublicData) {
  const { body } = await h.json<{
    series: Series[];
  }>(K + "/series?category=Sports");
  if (!Array.isArray(body.series))
    throw Error("Missing Kalshi sports series");
  return body.series.map(({ ticker, title, contract_terms_url, fee_type, fee_multiplier }) => ({ ticker, title, contract_terms_url, fee_type, fee_multiplier }));
}

export async function catalog(h: PublicData) {
  const startedAt = iso(Date.now());
  const us = await usGames(h);
  await attachLines(h, us);
  const kalshi = await kalshiGames(h);
  return { startedAt, finishedAt: iso(Date.now()), us, kalshi, series: await seriesList(h) };
}
type Catalog = Awaited<ReturnType<typeof catalog>>;
/** Only newly listed games may extend the fixed sample. Keep the opposite venue's earlier catalog for joins.
 * Overlap the previous query start, so a game published while paging is reconsidered on the next refresh.
 */

export async function newlyListed(h: PublicData, previous: Catalog): Promise<Catalog> {
  const startedAt = iso(Date.now()), since = Date.parse(previous.startedAt) - 60000;
  const us = new Map(previous.us.map(e => [e.slug, e]));
  for (const e of await usGames(h, since)) {
    const existing = us.get(e.slug);
    if (existing) {
      const markets = new Map(existing.markets.map(m => [m.slug, m]));
      for (const m of e.markets)
        markets.set(m.slug, m);
      e.markets = [...markets.values()];
    }
    us.set(e.slug, e);
  }
  const allUS = [...us.values()];
  await attachLines(h, allUS, since);
  const catalogSeries = await seriesList(h);
  const events = new Map(previous.kalshi.map(e => [e.event, e]));
  for (const event of await kalshiGames(h, since))
    events.set(event.event, event);
  return { startedAt, finishedAt: iso(Date.now()), us: allUS, kalshi: [...events.values()], series: catalogSeries };
}
