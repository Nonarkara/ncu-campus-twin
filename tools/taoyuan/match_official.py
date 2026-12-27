"""Match municipal point records to unique, connected OSM anchors."""
import json
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from build_walk import digest, metres


def normalise(text):
    return "".join(unicodedata.normalize("NFKC", text).split()).casefold()


def match(graph, official):
    index = defaultdict(list)
    for place in graph["destinations"]:
        if "node" in place:
            index[normalise(place["name"])].append(place)
    candidates = defaultdict(list)
    reasons = Counter()
    for item in official["items"]:
        places = index.get(normalise(item["name"]), [])
        nearby = [p for p in places if metres(*p["coord"], item["lon"], item["lat"]) <= 30]
        if len(nearby) != 1:
            reasons["ambiguous" if nearby else "noUniqueConnectedMatch"] += 1
            continue
        candidates[nearby[0]["id"]].append((item, nearby[0]))
    matched = Counter()
    for options in candidates.values():
        if len(options) != 1:
            reasons["duplicateOfficialCandidates"] += len(options)
            continue
        item, place = options[0]
        place.update(officialId=item["id"], officialName=item["name"], officialSource=item["source"],
                     officialCategory=item["category"], officialCoord=[item["lon"], item["lat"]])
        if item.get("nameEn"):
            place.setdefault("name_en", item["nameEn"])
        matched[item["category"]] += 1
    totals = Counter(item["category"] for item in official["items"])
    return {
        "candidates": sum(totals.values()), "matched": sum(matched.values()), "unmatched": sum(reasons.values()),
        "unmatchedReasons": dict(reasons), "matchedByCategory": dict(matched),
        "unmatchedByCategory": dict(totals - matched),
        "method": "Unique normalized name and distance <=30 m to a connected OSM node. Unmatched candidates excluded.",
    }


def main():
    input_path, official_path, output_path = map(Path, sys.argv[1:])
    graph = json.loads(input_path.read_text())
    official = json.loads(official_path.read_text())
    if graph["meta"]["districtsSha256"] != official["boundarySha256"]:
        raise ValueError("Boundary mismatch")
    stats = match(graph, official)
    stats.update(sourceSha256=digest(official_path), attribution=official["attribution"])
    graph["meta"]["officialMatching"] = stats
    with output_path.open("x", encoding="utf-8") as stream:
        json.dump(graph, stream, ensure_ascii=False, separators=(",", ":"))
    print(stats)


if __name__ == "__main__":
    main()
