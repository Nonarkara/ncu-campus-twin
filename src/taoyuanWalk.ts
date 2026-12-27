export type Point = [number, number];
export type WalkDestination = {
  id: string;
  coord: Point;
  name: string;
  name_en?: string;
  kind: string;
  node?: number;
  entrance?: number;
  entranceId?: string;
  centroid?: boolean;
};
export type WalkGraph = {
  nodes: Point[];
  edges: [number, number, number][];
  destinations: WalkDestination[];
};
export type Snap = { point: Point; gap: number };
export type WalkSegment = { from: Point; to: Point; band: 0 | 1 | 2 };
export type Reachable = WalkDestination & { distance: number; minutes: number; snap: Snap };
export type WalkResult = {
  origin: Snap | null;
  destination: Snap | null;
  route: Point[];
  distance: number | null;
  reachable: Reachable[];
  counts: Record<string, number>;
  segments: WalkSegment[];
  status: 'ok' | 'origin-gap' | 'destination-gap' | 'unreachable';
};

const speed = 1.25;
const maxGap = 30;
const cellSize = 100;
const metres = 6371008.8 * Math.PI / 180;
const east = metres * Math.cos(25 * Math.PI / 180);
const gridKey = (x: number, y: number) => x * 1000000 + y;
const valid = (p: Point) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]) &&
  Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const interpolate = (p: Point, q: Point, t: number): Point =>
  [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

type Location = Snap & { edge: number; offset: number; node: number };
type Index = {
  links: number[][];
  cells: Map<number, number[]>;
  places: Map<WalkDestination, Location | null>;
};
const cache = new WeakMap<WalkGraph, Index>();

// Each edge is an original mapped segment. Spatial proximity never joins two
// edges. Build the search index once for each immutable graph edition.
function indexGraph(graph: WalkGraph): Index {
  const cached = cache.get(graph);
  if (cached) return cached;
  const links: number[][] = Array.from({ length: graph.nodes.length }, () => []);
  const cells = new Map<number, number[]>();
  graph.edges.forEach(([a, b, length], id) => {
    const p = graph.nodes[a], q = graph.nodes[b];
    if (!valid(p) || !valid(q) || a === b || !Number.isFinite(length) || length <= 0 ||
        (p[0] === q[0] && p[1] === q[1])) return;
    const x1 = Math.floor(p[0] * east / cellSize), x2 = Math.floor(q[0] * east / cellSize);
    const y1 = Math.floor(p[1] * metres / cellSize), y2 = Math.floor(q[1] * metres / cellSize);
    // Reject implausible geometry before expanding an untrusted bounding box.
    if (Math.abs(x1 - x2) > 100 || Math.abs(y1 - y2) > 100) return;
    links[a].push(id);
    links[b].push(id);
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
        const key = gridKey(x, y);
        const bucket = cells.get(key);
        if (bucket) bucket.push(id);
        else cells.set(key, [id]);
      }
    }
  });
  const index = { links, cells, places: new Map<WalkDestination, Location | null>() };
  cache.set(graph, index);
  return index;
}

function findLocation(graph: WalkGraph, index: Index, value: Point | WalkDestination): Location | null {
  const point = Array.isArray(value) ? value : value.coord;
  if (!Array.isArray(value)) {
    const node = value.entrance ?? value.node;
    if (node !== undefined) {
      if (!Number.isInteger(node) || !index.links[node]?.length) return null;
      return { node, point: graph.nodes[node], gap: 0, edge: -1, offset: 0 };
    }
    if (value.centroid) return null;
  }
  if (!valid(point)) return null;
  const x = Math.floor(point[0] * east / cellSize), y = Math.floor(point[1] * metres / cellSize);
  const scale = metres * Math.cos(point[1] * Math.PI / 180);
  let best: Location | null = null;
  for (let i = x - 1; i <= x + 1; i++) {
    for (let j = y - 1; j <= y + 1; j++) {
      for (const edge of index.cells.get(gridKey(i, j)) ?? []) {
        const [a, b, length] = graph.edges[edge];
        const p = graph.nodes[a], q = graph.nodes[b];
        const dx = (q[0] - p[0]) * scale, dy = (q[1] - p[1]) * metres;
        const px = (point[0] - p[0]) * scale, py = (point[1] - p[1]) * metres;
        const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy)));
        const gap = Math.hypot(px - t * dx, py - t * dy);
        if (gap > maxGap || (best && gap >= best.gap)) continue;
        const node = t === 0 ? a : t === 1 ? b : -1;
        best = { point: node < 0 ? interpolate(p, q, t) : graph.nodes[node], node, gap, edge, offset: t * length };
      }
    }
  }
  return best;
}

type Entry = { node: number; cost: number };
class MinHeap {
  private items: Entry[] = [];
  push(item: Entry) {
    const items = this.items;
    let at = items.length;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (items[parent].cost <= item.cost) break;
      items[at] = items[parent];
      at = parent;
    }
    items[at] = item;
  }
  pop(): Entry | undefined {
    const items = this.items;
    const top = items[0], last = items.pop();
    if (!last || !items.length) return top;
    let at = 0;
    while (2 * at + 1 < items.length) {
      let child = 2 * at + 1;
      if (child + 1 < items.length && items[child + 1].cost < items[child].cost) child++;
      if (items[child].cost >= last.cost) break;
      items[at] = items[child];
      at = child;
    }
    items[at] = last;
    return top;
  }
}

function endpoints(graph: WalkGraph, snap: Location): [number, number][] {
  if (snap.node >= 0) return [[snap.node, 0]];
  const [a, b, length] = graph.edges[snap.edge];
  return [[a, snap.offset], [b, length - snap.offset]];
}

function search(graph: WalkGraph, index: Index, origin: Location, limit: number) {
  const costs = new Float64Array(graph.nodes.length).fill(Infinity);
  const prior = new Int32Array(graph.nodes.length).fill(-1);
  const queue = new MinHeap();
  const visited = new Set<number>();
  const relax = (node: number, cost: number, from: number) => {
    if (cost > limit || cost >= costs[node]) return;
    costs[node] = cost;
    prior[node] = from;
    queue.push({ node, cost });
  };
  for (const [node, length] of endpoints(graph, origin)) relax(node, origin.gap + length, -1);
  for (let entry = queue.pop(); entry; entry = queue.pop()) {
    if (entry.cost !== costs[entry.node]) continue;
    for (const id of index.links[entry.node]) {
      visited.add(id);
      const [a, b, length] = graph.edges[id];
      relax(a === entry.node ? b : a, entry.cost + length, entry.node);
    }
  }
  if (origin.node < 0) visited.add(origin.edge);
  return { costs, prior, visited };
}

function approach(graph: WalkGraph, costs: Float64Array, origin: Location, target: Location) {
  let via = -1;
  let distance = origin.node < 0 && origin.edge === target.edge
    ? origin.gap + Math.abs(target.offset - origin.offset) : Infinity;
  for (const [node, length] of endpoints(graph, target)) {
    const next = costs[node] + length;
    if (next < distance) {
      distance = next;
      via = node;
    }
  }
  return { distance: distance + target.gap, via };
}

function clip(graph: WalkGraph, origin: Location, costs: Float64Array, visited: Set<number>, limit: number) {
  const segments: WalkSegment[] = [];
  const thresholds = [15 * 60 * speed, 30 * 60 * speed, 60 * 60 * speed];
  for (const id of visited) {
    const [a, b, length] = graph.edges[id];
    const p = graph.nodes[a], q = graph.nodes[b];
    const part = (left: number, right: number, start: number, end: number) => {
      const span = right - left;
      if (span <= 0 || Math.min(start, end) >= limit) return;
      // The nearer end wins until the two path costs meet. A dead end
      // can be reached only partway and must not show its full length.
      const split = Math.min(span, Math.max(0, (end - start + span) / 2));
      const draw = (offset: number, sign: number, cost: number, extent: number) => {
        if (cost >= limit || extent <= 0) return;
        const at = (d: number) => interpolate(p, q, (offset + sign * d) / length);
        let lo = 0;
        for (const band of [0, 1, 2] as const) {
          const hi = Math.min(extent, limit - cost, thresholds[band] - cost);
          if (hi > lo) {
            segments.push({ from: at(lo), to: at(hi), band });
            lo = hi;
          }
        }
      };
      draw(left, 1, start, split);
      draw(right, -1, end, span - split);
    };
    if (origin.edge === id && origin.node < 0) {
      part(0, origin.offset, costs[a], origin.gap);
      part(origin.offset, length, origin.gap, costs[b]);
    } else part(0, length, costs[a], costs[b]);
  }
  return segments;
}

const publicSnap = ({ point, gap }: Location): Snap => ({ point, gap });

export function solveWalk(graph: WalkGraph, start: Point | WalkDestination, minutes: 15 | 30 | 60,
  destination?: Point | WalkDestination): WalkResult {
  if (![15, 30, 60].includes(minutes)) throw new RangeError('Expected 15, 30 or 60 minutes');
  const limit = minutes * 60 * speed;
  const index = indexGraph(graph);
  const origin = findLocation(graph, index, start);
  const result: WalkResult = {
    origin: origin && publicSnap(origin), destination: null, distance: null, route: [],
    reachable: [], counts: Object.create(null), segments: [], status: 'origin-gap',
  };
  if (!origin) return result;
  result.status = 'ok';
  const { costs, prior, visited } = search(graph, index, origin, limit);
  result.segments = clip(graph, origin, costs, visited, limit);
  const seen = new Set<string>();
  for (const place of graph.destinations) {
    if (seen.has(place.id)) continue;
    if (!index.places.has(place)) index.places.set(place, findLocation(graph, index, place));
    const target = index.places.get(place);
    if (!target) continue;
    const { distance } = approach(graph, costs, origin, target);
    if (distance > limit) continue;
    seen.add(place.id);
    result.reachable.push({ ...place, distance, minutes: distance / (speed * 60), snap: publicSnap(target) });
    result.counts[place.kind] = (result.counts[place.kind] ?? 0) + 1;
  }
  result.reachable.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  if (!destination) return result;
  const target = findLocation(graph, index, destination);
  if (!target) {
    result.status = 'destination-gap';
    return result;
  }
  result.destination = publicSnap(target);
  const { distance, via } = approach(graph, costs, origin, target);
  if (distance > limit) {
    result.status = 'unreachable';
    return result;
  }
  result.distance = distance;
  const points: Point[] = [target.point];
  for (let node = via; node >= 0; node = prior[node]) points.push(graph.nodes[node]);
  points.push(origin.point);
  result.route = points.reverse().filter((p, i) => !i || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  return result;
}
