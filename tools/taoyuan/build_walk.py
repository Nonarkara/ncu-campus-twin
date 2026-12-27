"""Build a local pedestrian graph from a dated OSM PBF and 13 WGS84 districts."""
import argparse
import hashlib
import json
import math
from array import array
from collections import Counter
from pathlib import Path

import numpy as np
import osmium
import shapely
from shapely.affinity import scale
from shapely.geometry import shape

WALK = {"footway", "path", "pedestrian", "steps", "living_street", "residential", "unclassified", "service", "track"}
ROADS = {"primary", "secondary", "tertiary", "primary_link", "secondary_link", "tertiary_link"}
ALLOWED = {"yes", "designated", "permissive"}
DENIED = {"private", "no", "customers", "destination", "permit", "delivery", "agricultural", "forestry", "military"}
PASSABLE = {"bollard", "cycle_barrier", "entrance", "kerb", "cattle_grid", "sump_buster"}
POI = {
    "amenity": {"bicycle_rental", "school", "university", "college", "library", "hospital", "clinic", "pharmacy", "marketplace", "bus_station", "townhall", "community_centre", "police", "post_office", "place_of_worship"},
    "tourism": {"information", "museum", "attraction", "gallery", "viewpoint", "hotel"},
    "leisure": {"park", "garden", "sports_centre", "stadium", "playground"},
    "shop": {"supermarket", "mall", "department_store", "convenience"},
    "highway": {"bus_stop"},
    "office": {"government"},
    "public_transport": {"platform", "station"},
    "railway": {"station", "halt", "subway_entrance", "tram_stop", "platform"},
    "entrance": {"yes", "main", "entrance"},
}
SCALE = 10_000_000
METRES = 111_195
EAST = METRES * math.cos(math.radians(25))
BUFFER = 4500


def allowed(tags):
    foot = tags.get("foot")
    if foot in DENIED or (foot not in ALLOWED and tags.get("access") in DENIED):
        return False
    if tags.get("locked") == "yes" or tags.get("crossing") == "no":
        return False
    if tags.get("foot:conditional") or tags.get("access:conditional"):
        return False
    if tags.get("oneway:foot") not in (None, "no", "0", "false"):
        return False
    if tags.get("barrier") and tags.get("barrier") not in PASSABLE and foot not in ALLOWED:
        return False
    return True


def walkable(tags):
    highway = tags.get("highway")
    if not allowed(tags) or tags.get("motorroad") == "yes" or tags.get("area") == "yes":
        return False
    if highway == "platform" or tags.get("public_transport") == "platform" or tags.get("railway") == "platform":
        return tags.get("foot") in ALLOWED and tags.get("railway") in {None, "platform"}
    if highway in WALK:
        return tags.get("sidewalk") != "separate" or highway in {"path", "steps", "footway", "pedestrian"}
    if highway in ROADS:
        return tags.get("sidewalk") in {"both", "left", "right", "yes"} or tags.get("foot") in ALLOWED
    return highway in {"cycleway", "bridleway"} and tags.get("foot") in ALLOWED


def named(tags):
    name = tags.get("name:zh-Hant") or tags.get("name:zh") or tags.get("name")
    if not name:
        return None
    for key, values in POI.items():
        if tags.get(key) in values:
            result = {"name": name, "kind": "entrance" if key == "entrance" else tags.get(key)}
            if tags.get("name:en"):
                result["name_en"] = tags.get("name:en")
            return result
    return None


def extent(path):
    data = json.loads(path.read_text())
    features = data["features"]
    if len(features) != 13:
        raise ValueError("Expected 13 districts")
    districts = [shape(f["geometry"]) for f in features]
    for area in districts:
        if not area.is_valid or area.is_empty or area.geom_type not in {"Polygon", "MultiPolygon"}:
            raise ValueError("Invalid district geometry")
    city = shapely.union_all(districts)
    west, south, east, north = city.bounds
    if not (120.8 < west < 121.1 and 24.4 < south < 24.8 and 121.3 < east < 121.6 and 25.0 < north < 25.3):
        raise ValueError(f"Unexpected Taoyuan bounds {city.bounds}")
    metres = scale(city, EAST, METRES, origin=(0, 0))
    buffer = scale(metres.buffer(BUFFER), 1 / EAST, 1 / METRES, origin=(0, 0))
    shapely.prepare(buffer)
    return districts, buffer


def metres(x, y, x2, y2):
    return math.hypot((x2 - x) * METRES * math.cos(math.radians((y2 + y) / 2)), (y2 - y) * METRES)


class Graph:
    def __init__(self, boundary, official_names=None, districts=None):
        self.boundary = boundary
        self.official_names = official_names or set()
        self.districts = districts or []
        for area in self.districts:
            shapely.prepare(area)
        self.bounds = boundary.bounds
        self.ids = {}
        self.coords = array("i")
        self.edges = array("I")
        self.blocked = set()
        self.entrances = set()
        self.places = []
        self.stats = Counter()

    def inside(self, x, y):
        w, s, e, n = self.bounds
        return w <= x <= e and s <= y <= n and shapely.contains_xy(self.boundary, x, y)

    def point(self, item):
        x, y = item.location.lon, item.location.lat
        if not self.inside(x, y):
            return
        tags = item.tags
        if not allowed(tags):
            self.blocked.add(item.id)
            return
        if tags.get("entrance") in {"yes", "main", "entrance"}:
            self.entrances.add(item.id)
        place = self.place(tags)
        if place:
            self.places.append((item.id, {"id": f"node/{item.id}", "coord": [x, y], **place}))

    def place(self, tags):
        if tags.get("public_transport") == "stop_position":
            return None
        place = named(tags)
        if place is not None:
            return place
        if not self.official_names:
            return None
        from match_official import normalise
        name = tags.get("name:zh-Hant") or tags.get("name:zh") or tags.get("name")
        if name and normalise(name) in self.official_names:
            return {"name": name, "kind": "named_place"}
        return None

    def index(self, ref, x, y):
        idx = self.ids.get(ref)
        if idx is None:
            idx = len(self.ids)
            self.ids[ref] = idx
            self.coords.extend((round(x * SCALE), round(y * SCALE)))
        return idx

    def way(self, item):
        tags = item.tags
        path = walkable(tags)
        place = self.place(tags) if allowed(tags) else None
        if path and len(item.nodes) and item.nodes[0].ref == item.nodes[-1].ref and (tags.get("public_transport") == "platform" or tags.get("railway") == "platform"):
            path = False
        if not path and not place:
            return
        prev = None
        entrances = []
        for node in item.nodes:
            if not node.location.valid() or node.ref in self.blocked:
                prev = None
                continue
            x, y = node.location.lon, node.location.lat
            if not self.inside(x, y):
                prev = None
                continue
            if place and node.ref in self.entrances:
                entrances.append((node.ref, x, y))
            if path and prev:
                ref, x0, y0 = prev
                cm = round(metres(x0, y0, x, y) * 100)
                if cm and ref != node.ref:
                    a = self.index(ref, x0, y0)
                    b = self.index(node.ref, x, y)
                    self.edges.extend((a, b, cm))
                    self.stats[tags.get("highway")] += 1
            prev = (node.ref, x, y)
        if place and entrances:
            self.places.append((entrances, {"id": f"way/{item.id}", **place}))

    def destinations(self):
        for ref, place in self.places:
            if isinstance(ref, list):
                connected = next((entry for entry in ref if entry[0] in self.ids), None)
                if connected is None:
                    continue
                ref, x, y = connected
                place.update(coord=[x, y])
            if ref in self.ids:
                place["node"] = self.ids[ref]
                if ref in self.entrances:
                    place.update(entrance=self.ids[ref], entranceId=f"node/{ref}")
            if self.districts:
                codes = [f"68000{i+1:02d}0" for i, area in enumerate(self.districts)
                         if shapely.contains_xy(area, *place["coord"])]
                if not codes:
                    continue
                place["districtCode"] = codes[0] if len(codes) == 1 else "unknown"
                if len(codes) > 1:
                    place["districtAmbiguous"] = codes
            yield place


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write_array(stream, rows):
    stream.write("[")
    for i, row in enumerate(rows):
        if i:
            stream.write(",")
        stream.write(row)
    stream.write("]")


def export(graph, path, metadata, destinations):
    nodes = graph.coords
    edges = graph.edges
    with path.open("x", encoding="utf-8", buffering=1024 * 1024) as stream:
        stream.write('{"meta":')
        json.dump(metadata, stream, ensure_ascii=False, separators=(",", ":"))
        stream.write(',"nodes":')
        write_array(stream, (f"[{nodes[i]/SCALE},{nodes[i+1]/SCALE}]" for i in range(0, len(nodes), 2)))
        stream.write(',"edges":')
        write_array(stream, (f"[{edges[i]},{edges[i+1]},{edges[i+2]/100}]" for i in range(0, len(edges), 3)))
        stream.write(',"destinations":')
        json.dump(destinations, stream, ensure_ascii=False, separators=(",", ":"))
        stream.write("}")


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("pbf", type=Path)
    cli.add_argument("districts", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--official", type=Path)
    args = cli.parse_args()
    districts, buffer = extent(args.districts)
    if args.official:
        from match_official import normalise
        official = json.loads(args.official.read_text())
        official_names = {normalise(item["name"]) for item in official["items"]}
    else:
        official_names = set()
    graph = Graph(buffer, official_names, districts)
    with osmium.io.Reader(str(args.pbf)) as reader:
        stamp = reader.header().get("osmosis_replication_timestamp")
    keys = (*POI, "access", "foot", "barrier", "entrance", "locked", "crossing", "foot:conditional", "access:conditional")
    if official_names:
        keys += ("name", "name:zh", "name:zh-Hant")
    processor = osmium.FileProcessor(str(args.pbf), osmium.osm.NODE | osmium.osm.WAY, thread_pool=osmium.io.ThreadPool(1))
    processor.with_locations("sparse_mem_array").with_filter(osmium.filter.KeyFilter(*keys))
    for item in processor:
        if item.is_node():
            graph.point(item)
        else:
            graph.way(item)
    del processor
    print("Graph", len(graph.ids), "nodes", len(graph.edges) // 3, "edges", flush=True)
    coords = np.frombuffer(graph.coords, dtype=np.int32).reshape(-1, 2)
    if not len(coords):
        raise ValueError("Empty graph")
    lon, lat = coords[:, 0] / SCALE, coords[:, 1] / SCALE
    by_district = [int(shapely.contains_xy(area, lon, lat).sum()) for area in districts]
    if not all(by_district):
        raise ValueError(f"District coverage incomplete: {by_district}")
    source = {
        "source": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "url": "https://download.geofabrik.de/asia/taiwan.html",
        "asOf": stamp,
        "sha256": digest(args.pbf),
        "districtsSha256": digest(args.districts),
        "bufferM": BUFFER,
        "bounds": list(buffer.bounds),
        "districtNodeCounts": by_district,
        "destinationCoverage": "Named anchors within district boundaries only. Buffer roads retained.",
        "highwaySegments": dict(graph.stats),
        "method": "Shared OSM node IDs only. Undirected links, local metric lengths in metres. No inferred entrance or step-free access.",
    }
    destinations = list(graph.destinations())
    if args.official:
        from match_official import match
        if source["districtsSha256"] != official["boundarySha256"]:
            raise ValueError("Boundary mismatch")
        stats = match({"destinations": destinations}, official)
        stats.update(sourceSha256=digest(args.official), attribution=official["attribution"])
        source["officialMatching"] = stats
    export(graph, args.output, source, destinations)
    print("Coverage", by_district, "destinations", len(destinations), flush=True)


if __name__ == "__main__":
    main()
