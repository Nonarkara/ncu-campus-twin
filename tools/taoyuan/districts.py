"""Extract Taoyuan's district relations from the same PBF as the walking graph."""
import argparse
import json
from pathlib import Path

import osmium
from shapely.geometry import shape

DISTRICTS = {
    "桃園區", "中壢區", "平鎮區", "八德區", "楊梅區", "蘆竹區", "大溪區",
    "龍潭區", "龜山區", "大園區", "觀音區", "新屋區", "復興區",
}


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("pbf", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    factory = osmium.geom.GeoJSONFactory()
    areas = osmium.FileProcessor(str(args.pbf), thread_pool=osmium.io.ThreadPool(1))
    areas.with_filter(osmium.filter.EntityFilter(osmium.osm.AREA))
    areas.with_locations("sparse_mem_array")
    areas.with_areas(osmium.filter.TagFilter(*[("name", name) for name in sorted(DISTRICTS)]))
    areas.with_filter(osmium.filter.TagFilter(*[("name", name) for name in sorted(DISTRICTS)]))
    features = {}
    for area in areas:
        tags = area.tags
        name = tags.get("name")
        if area.from_way() or name not in DISTRICTS or tags.get("boundary") != "administrative":
            continue
        geometry = json.loads(factory.create_multipolygon(area))
        polygon = shape(geometry)
        if not polygon.is_valid or polygon.is_empty:
            raise ValueError(f"Invalid district: {name}")
        if name in features:
            raise ValueError(f"Duplicate district: {name}")
        features[name] = {
            "type": "Feature",
            "properties": {"name": name, "name_en": tags.get("name:en"), "id": f"relation/{area.orig_id()}"},
            "geometry": geometry,
        }
    if set(features) != DISTRICTS:
        raise ValueError(f"Missing districts: {DISTRICTS - set(features)}")
    with args.output.open("x", encoding="utf-8") as stream:
        json.dump({"type": "FeatureCollection", "features": list(features.values())}, stream,
                  separators=(",", ":"), ensure_ascii=False)
    print("Districts", [(name, feature["properties"]["id"]) for name, feature in features.items()])


if __name__ == "__main__":
    main()
