"""Select Taoyuan's 13 townships from the dated NLSC-derived GeoJSON."""
import json
import sys
from pathlib import Path

SOURCE = "https://geo.maderaojen.me/datasets/tw-townships/releases/v1/2026-07-04.1/data.geojson"

def main():
    source, output = map(Path, sys.argv[1:])
    collection = json.loads(source.read_text())
    districts = [f for f in collection["features"] if f["properties"]["COUNTYNAME"] == "桃園市"]
    codes = {f["properties"]["TOWNCODE"] for f in districts}
    if len(districts) != 13 or codes != {f"68000{i:02d}0" for i in range(1, 14)}:
        raise ValueError("Expected all 13 Taoyuan districts")
    for district in districts:
        props = district["properties"]
        props["name"] = props["TOWNNAME"]
        props["id"] = props["TOWNCODE"]
    data = {
        "type": "FeatureCollection",
        "source": {"url": SOURCE, "name": "NLSC Taiwan township boundaries", "asOf": "2025-03-18",
                   "license": "Taiwan Government Open Data License 1.0"},
        "features": districts,
    }
    with output.open("x", encoding="utf-8") as stream:
        json.dump(data, stream, ensure_ascii=False, separators=(",", ":"))
    print("Districts", [f["properties"]["name"] for f in districts])

if __name__ == "__main__":
    main()
