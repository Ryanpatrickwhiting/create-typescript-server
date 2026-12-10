"""Record published CLI issue times and the applicable market source wording."""
import json
import re

from wf_http import DATA, get


def cli_header(product_id):
    url = f"https://api.weather.gov/products/{product_id}"
    response = get(url)
    response.raise_for_status()
    product = response.json()
    header = " ".join(product["productText"].upper().split("TEMPERATURE", 1)[0].split())
    day = re.search(r"(?:WEATHER|CLIMATE) SUMMARY FOR ([A-Z]+ \d+,? \d{4})", header)
    cutoff = re.search(r"AS OF ([0-9:]+ [AP]M) LOCAL TIME", header)
    return {
        "url": url,
        "issue_time": product["issuanceTime"],
        "station_day": day.group(1) if day else None,
        "valid_as_of_local": cutoff.group(1) if cutoff else None,
    }


def market_wording(day, archived):
    ticker = "KXHIGHNY-" + day
    base = "https://api.elections.kalshi.com/trade-api/v2"
    if archived:
        response = get(base + "/historical/markets", {"event_ticker": ticker, "limit": 12})
        response.raise_for_status()
        markets = response.json()["markets"]
    else:
        response = get(f"{base}/events/{ticker}", {"with_nested_markets": "true"})
        response.raise_for_status()
        markets = response.json()["event"]["markets"]
    market = next(item for item in markets if item["event_ticker"] == ticker)
    return {key: market[key] for key in ("ticker", "rules_primary", "rules_secondary")} | {
        "url": response.url
    }


if __name__ == "__main__":
    # Archive IDs from the NYC CLI product list, for one partial and one completed day.
    result = {
        "bulletins": [
            cli_header("8f76abaf-5822-4cb3-a78f-87d294d75218"),
            cli_header("0eb77cca-01b2-496b-98d8-13da9a94ab3f"),
        ],
        "market_wording": [
            market_wording("26SEP01", True),
            market_wording("26OCT01", True),
            market_wording("26DEC09", False),
        ],
    }
    (DATA / "climate-evidence.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
