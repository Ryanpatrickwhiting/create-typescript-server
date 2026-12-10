"""Write nonoverlapping reading assignments from a named selection."""
from collections import Counter
import hashlib
import json
import sys
from collect import OUT


def owner(m):
    cat = m["category"]
    if m.get("mve_collection_ticker") or cat == "Multivariate":
        return "combinations"
    if cat in {"Politics", "Elections", "World"}:
        return "civic"
    if cat in {"Economics", "Financials", "Crypto", "Commodities", "Climate and Weather", "Unspecified"}:
        return "economy"
    if cat != "Sports":
        return "culture"
    # Assign a whole series to one reader. Reuse assignments when the activity floor changes.
    group = int.from_bytes(hashlib.sha256(m["series_ticker"].encode()).digest()[:4], "big") % 3
    return ("team", "props", "screen")[group]


if __name__ == "__main__":
    selection = sys.argv[1]
    rows = [json.loads(line) for line in (OUT / (selection + ".jsonl")).open(encoding="utf-8")]
    for who in sorted({owner(m) for m in rows}):
        group = [m for m in rows if owner(m) == who]
        with (OUT / (selection + "-" + who + ".jsonl")).open("w", encoding="utf-8") as f:
            for m in group:
                f.write(json.dumps(m, ensure_ascii=False) + "\n")
        print(who, len(group), len({m["series_ticker"] for m in group}))
