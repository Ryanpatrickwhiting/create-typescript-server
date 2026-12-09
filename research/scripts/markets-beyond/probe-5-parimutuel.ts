import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe5_parimutuel", "started");
  const results: Record<string, unknown> = {};

  const urls = [
    { key: "equibase_entries", url: "https://www.equibase.com/static/entry/index.html" },
    { key: "equibase_todays_racing", url: "https://www.equibase.com/static/chart/summary/index.html" },
    { key: "nyra_racing", url: "https://www.nyra.com/aqueduct/racing/" },
    { key: "nyra_takeout", url: "https://www.nyra.com/aqueduct/wagering/wager-types" },
    { key: "twinspires_home", url: "https://www.twinspires.com/" },
    { key: "twinspires_api_tracks", url: "https://www.twinspires.com/php/fw/tracks" },
    { key: "fanduel_racing", url: "https://racing.fanduel.com/" },
    { key: "xpressbet_rebates", url: "https://www.xpressbet.com/" },
    { key: "eliteturfclub", url: "https://www.eliteturfclub.com/" },
    { key: "nyra_bets_states", url: "https://www.nyrabets.com/" },
  ];

  for (const item of urls) {
    const res = await politeFetch(item.url);
    results[item.key] = {
      url: item.url,
      finalUrl: res.finalUrl,
      status: res.status,
      ts: res.timestampUtc,
      bytes: res.text.length,
      contentType: res.contentType,
      textPreview: res.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1000),
      error: res.error ?? null,
    };
    console.log(`[${res.status}] ${item.key} (${res.text.length}B) ${res.error ?? ""}`);
  }

  saveJson("probe5-parimutuel.json", results);
  logProgress("probe5_parimutuel", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe5_parimutuel", `error_${e.message}`);
  process.exit(1);
});
